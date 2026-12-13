-- Phase 5C tests: backup export, restore of deleted rows, backup log and error record. One transaction, ROLLED BACK.
begin;
create temp table results (name text, ok boolean);
grant all on results to public;
create function pg_temp.check(n text, c boolean) returns void language sql as $$ insert into pg_temp.results values (n, coalesce(c, false)) $$;
create function pg_temp.rj(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return coalesce(r, 'null');
exception when others then return sqlstate || ':' || sqlerrm; end $$;
create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema pg_temp to public;
insert into auth.users (id, instance_id, aud, role, email)
select ('a6000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b' || n || '@backup.test' from generate_series(1, 3) n;
update public.profiles set role = 'admin', active = true where id = 'a6000000-0000-0000-0000-000000000001';
update public.profiles set role = 'staff', active = true where id = 'a6000000-0000-0000-0000-000000000002';
update public.profiles set role = 'driver', active = true where id = 'a6000000-0000-0000-0000-000000000003';
insert into public.customers (id, name, phone) values ('c6000000-0000-0000-0000-000000000001', 'BK "Quote" $$ Cust', '60100006001');
insert into public.products (id, name, price) values ('b6000000-0000-0000-0000-000000000001', 'BK Cake', 10);
insert into public.orders (id, order_no, customer_id, order_type, status, total, created_by) overriding system value
  values ('d6000000-0000-0000-0000-000000000001', -601, 'c6000000-0000-0000-0000-000000000001', 'delivery', 'new', 20, 'a6000000-0000-0000-0000-000000000002');
insert into public.order_items (id, order_id, product_id, product_name, unit_price, quantity)
  values ('e6000000-0000-0000-0000-000000000001', 'd6000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-000000000001', 'BK Cake', 10, 2);
insert into public.order_stops (id, order_id, seq, address, driver_id, status)
  values ('f6000000-0000-0000-0000-000000000001', 'd6000000-0000-0000-0000-000000000001', 1, '1 Road', 'a6000000-0000-0000-0000-000000000003', 'assigned');
insert into public.stop_items (stop_id, order_item_id, quantity) values ('f6000000-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001', 2);
insert into public.payments (order_id, amount, received_by) values ('d6000000-0000-0000-0000-000000000001', 5, 'a6000000-0000-0000-0000-000000000002');
insert into public.order_events (order_id, actor_id, event_type, details) values ('d6000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', 'created', '{"a":1}');
insert into public.order_messages (order_id, trigger, status, body, sent_by) values ('d6000000-0000-0000-0000-000000000001', 'confirmed', 'sent', 'Hi', 'a6000000-0000-0000-0000-000000000002');

create temp table _restore (doc jsonb);
grant all on _restore to public;
select pg_temp.as_user('a6000000-0000-0000-0000-000000000002');
select pg_temp.check('export: staff refused', pg_temp.rj('select public.export_all()::text') like '42501:%');
select pg_temp.check('log: staff cannot record a backup', pg_temp.rj($$insert into public.backup_log default values returning id::text$$) like '42501:%');
reset role;
select pg_temp.as_user('a6000000-0000-0000-0000-000000000001');
insert into _restore select public.export_all() -> 'tables';
select pg_temp.check('export: all eleven tables', (select count(*) from _restore, jsonb_object_keys(doc)) = 11);
select pg_temp.check('export: every order is in it', (select jsonb_array_length(doc -> 'orders') from _restore) = (select count(*) from public.orders));
select pg_temp.check('export: every stop item is in it', (select jsonb_array_length(doc -> 'stop_items') from _restore) = (select count(*) from public.stop_items));
select pg_temp.check('log: admin records a backup', pg_temp.rj($$insert into public.backup_log default values returning (created_by = 'a6000000-0000-0000-0000-000000000001')::text$$) = 'true');
reset role;

-- lose the fixture order and customer, and the driver's account
delete from public.orders where id = 'd6000000-0000-0000-0000-000000000001';
delete from public.customers where id = 'c6000000-0000-0000-0000-000000000001';
delete from auth.users where id = 'a6000000-0000-0000-0000-000000000003';
select pg_temp.check('rehearsal: the rows are gone', not exists (select 1 from public.order_items where order_id = 'd6000000-0000-0000-0000-000000000001'));
do $$
declare
  t text;
  cols text;
  vals text;
  added int;
begin
  foreach t in array array['profiles', 'customers', 'products', 'orders', 'order_items', 'order_stops', 'stop_items',
                           'payments', 'order_events', 'order_messages', 'business_settings'] loop
    select string_agg(format('%I', column_name), ', ' order by ordinal_position),
           string_agg(case
             when column_name in ('created_by', 'received_by', 'actor_id', 'sent_by', 'driver_id', 'updated_by')
               then format('(select p.id from public.profiles p where p.id = r.%I)', column_name)
             else format('r.%I', column_name) end, ', ' order by ordinal_position)
      into cols, vals
      from information_schema.columns
     where table_schema = 'public' and table_name = t and is_generated = 'NEVER';

    execute format(
      'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, coalesce($1, ''[]'')) r %s on conflict do nothing',
      t, cols, vals, t,
      case when t = 'profiles' then 'where exists (select 1 from auth.users u where u.id = r.id)' else '' end)
      using (select doc -> t from _restore);
    get diagnostics added = row_count;
    raise notice '%: % restored', t, added;
  end loop;

  update public.business_settings s set name = b.name, address = b.address, phone = b.phone, footer_note = b.footer_note, logo_path = b.logo_path
    from (select (jsonb_populate_recordset(null::public.business_settings, doc -> 'business_settings')).* from _restore) b
   where s.name = '';

  perform setval(pg_get_serial_sequence('public.orders', 'order_no'), greatest(coalesce(max(order_no), 0), nextval(pg_get_serial_sequence('public.orders', 'order_no')))) from public.orders;
end $$;

create function pg_temp.same(t text, key text, id text) returns boolean language plpgsql as $$
declare a jsonb; b jsonb;
begin
  execute format('select to_jsonb(x) from public.%I x where x.%I::text = $1', t, key) into a using id;
  select e into b from _restore, jsonb_array_elements(doc -> t) e where e ->> key = id;
  return a is not null and a = b;
end $$;
select pg_temp.check('restored: customer', pg_temp.same('customers', 'id', 'c6000000-0000-0000-0000-000000000001'));
select pg_temp.check('restored: order, same number', pg_temp.same('orders', 'id', 'd6000000-0000-0000-0000-000000000001'));
select pg_temp.check('restored: item with its line total', pg_temp.same('order_items', 'id', 'e6000000-0000-0000-0000-000000000001'));
select pg_temp.check('restored: stop item', pg_temp.same('stop_items', 'stop_id', 'f6000000-0000-0000-0000-000000000001'));
select pg_temp.check('restored: payment', (select count(*) from public.payments where order_id = 'd6000000-0000-0000-0000-000000000001' and amount = 5) = 1);
select pg_temp.check('restored: history', (select count(*) from public.order_events where order_id = 'd6000000-0000-0000-0000-000000000001' and details = '{"a":1}') = 1);
select pg_temp.check('restored: message', (select count(*) from public.order_messages where order_id = 'd6000000-0000-0000-0000-000000000001') = 1);
select pg_temp.check('restored: stop of a missing driver keeps the stop, driver blank',
  exists (select 1 from public.order_stops where id = 'f6000000-0000-0000-0000-000000000001' and driver_id is null));
select pg_temp.check('restored: missing sign-in account is not recreated', not exists (select 1 from public.profiles where id = 'a6000000-0000-0000-0000-000000000003'));

select pg_temp.as_user('a6000000-0000-0000-0000-000000000002');
select public.log_client_error('Boom ' || n, 'at x', '/orders', 'ua') from generate_series(1, 25) n;
select pg_temp.check('errors: staff cannot read them', (select count(*) from public.client_errors) = 0);
select pg_temp.check('errors: staff cannot write the table directly', pg_temp.rj($$insert into public.client_errors (message) values ('x') returning id::text$$) like '42501:%');
reset role;
select pg_temp.as_user('a6000000-0000-0000-0000-000000000001');
select pg_temp.check('errors: admin sees them, capped at 20 an hour', (select count(*) from public.client_errors where user_id = 'a6000000-0000-0000-0000-000000000002') = 20);
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures from pg_temp.results;
rollback;
