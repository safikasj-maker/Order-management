-- Phase 4B tests: message log. One transaction, ROLLED BACK.
begin;
create temp table results (name text, ok boolean);
grant all on results to public;
create function pg_temp.check(n text, c boolean) returns void language sql as $$ insert into pg_temp.results values (n, coalesce(c, false)) $$;
create function pg_temp.rj(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return coalesce(r, 'null');
exception when others then return sqlstate || ':' || sqlerrm; end $$;
create function pg_temp.dml(q text) returns int language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; return n;
exception when others then return -1; end $$;
create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema pg_temp to public;

insert into auth.users (id, instance_id, aud, role, email)
select ('a5000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u' || n || '@om.test'
from generate_series(1, 4) n;
update public.profiles set role = 'admin', active = true where id = 'a5000000-0000-0000-0000-000000000001';
update public.profiles set role = 'staff', active = true where id = 'a5000000-0000-0000-0000-000000000002';
update public.profiles set role = 'driver', active = true where id = 'a5000000-0000-0000-0000-000000000003';
update public.profiles set role = 'staff', active = false where id = 'a5000000-0000-0000-0000-000000000004';
insert into public.customers (id, name, phone) values ('c5000000-0000-0000-0000-000000000001', 'OM Cust', '60170000501');
insert into public.orders (id, order_no, customer_id, order_type, status, total) overriding system value values
  ('d5000000-0000-0000-0000-000000000001', -1, 'c5000000-0000-0000-0000-000000000001', 'pickup', 'new', 10),
  ('d5000000-0000-0000-0000-000000000002', -2, 'c5000000-0000-0000-0000-000000000001', 'pickup', 'cancelled', 10);

-- ───── logging ─────
select pg_temp.as_user('a5000000-0000-0000-0000-000000000002');
create temp table fx as select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'confirmed', 'sent', '  Hi, order #1 is confirmed  ') as m1;
grant all on fx to public;
select pg_temp.check('log: staff records a sent message', (select count(*) from public.order_messages where id = (select m1 from fx)) = 1);
select pg_temp.check('log: text is trimmed and the sender is recorded',
  (select body = 'Hi, order #1 is confirmed' and sent_by = 'a5000000-0000-0000-0000-000000000002' and channel = 'whatsapp_link' from public.order_messages where id = (select m1 from fx)));
select pg_temp.check('log: the order history gets an event', (select count(*) from public.order_events where order_id = 'd5000000-0000-0000-0000-000000000001' and event_type = 'message_sent' and details ->> 'trigger' = 'confirmed') = 1);
create temp table fx2 as select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'ready', 'skipped', 'ignored text') as m2;
grant all on fx2 to public;
select pg_temp.check('log: a skipped message stores no text even if text is sent', (select body is null and status = 'skipped' from public.order_messages where id = (select m2 from fx2)));
select pg_temp.check('log: skipping writes a skipped event', (select count(*) from public.order_events where order_id = 'd5000000-0000-0000-0000-000000000001' and event_type = 'message_skipped') = 1);
select pg_temp.check('log: a cancelled order can still be messaged', pg_temp.rj($$select (public.log_order_message('d5000000-0000-0000-0000-000000000002', 'cancelled', 'sent', 'Your order was cancelled') is not null)::text$$) = 'true');
select pg_temp.check('log: sending again is allowed', pg_temp.rj($$select (public.log_order_message('d5000000-0000-0000-0000-000000000001', 'confirmed', 'sent', 'Again') is not null)::text$$) = 'true');

select pg_temp.check('refuse: sent with no text', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', null)::text$$) = 'P0001:The message text is missing');
select pg_temp.check('refuse: sent with blank text', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', '   ')::text$$) = 'P0001:The message text is missing');
select pg_temp.check('refuse: text over 2000 characters', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', repeat('x', 2001))::text$$) = 'P0001:The message is too long');
select pg_temp.check('refuse: unknown message type', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'promo', 'sent', 'Buy now')::text$$) = 'P0001:Unknown message type');
select pg_temp.check('refuse: unknown status', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'delivered', 'x')::text$$) = 'P0001:Choose sent or skipped');
select pg_temp.check('refuse: unknown order', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-0000000000ff', 'edited', 'sent', 'x')::text$$) = 'P0001:Order not found');
select pg_temp.check('refuse: nothing was written by the refused calls', (select count(*) from public.order_messages where order_id = 'd5000000-0000-0000-0000-000000000001') = 3);

-- ───── reading and direct writes ─────
select pg_temp.check('read: staff sees the orders messages', (select count(*) from public.order_messages where order_id = 'd5000000-0000-0000-0000-000000000001') = 3);
select pg_temp.check('direct insert refused', pg_temp.dml($$insert into public.order_messages (order_id, trigger, status, body) values ('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', 'sneaky')$$) = -1);
select pg_temp.check('direct update refused', pg_temp.dml($$update public.order_messages set body = 'changed'$$) = -1);
select pg_temp.check('direct delete refused', pg_temp.dml($$delete from public.order_messages$$) = -1);
reset role;

select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');
create temp table fx3 as select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'out_for_delivery', 'sent', 'On the way') as m3;
grant all on fx3 to public;
select pg_temp.check('admin can log and read', (select count(*) from public.order_messages where id = (select m3 from fx3)) = 1);
select pg_temp.check('admin direct insert also refused', pg_temp.dml($$insert into public.order_messages (order_id, trigger, status, body) values ('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', 'sneaky')$$) = -1);
reset role;

-- ───── who may not ─────
select pg_temp.as_user('a5000000-0000-0000-0000-000000000003');
select pg_temp.check('driver: cannot log', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', 'x')::text$$) like '42501:%');
select pg_temp.check('driver: sees no messages', (select count(*) from public.order_messages) = 0);
reset role;
select pg_temp.as_user('a5000000-0000-0000-0000-000000000004');
select pg_temp.check('deactivated staff: cannot log', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', 'x')::text$$) like '42501:%');
select pg_temp.check('deactivated staff: sees no messages', (select count(*) from public.order_messages) = 0);
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('signed out: cannot log', pg_temp.rj($$select public.log_order_message('d5000000-0000-0000-0000-000000000001', 'edited', 'sent', 'x')::text$$) like '42501:%');
select pg_temp.check('signed out: cannot read', pg_temp.rj($$select count(*)::text from public.order_messages$$) like '42501:%');
reset role;

-- ───── table rules hold even for the owner ─────
select pg_temp.check('table: sent without text is refused', pg_temp.dml($$insert into public.order_messages (order_id, trigger, status) values ('d5000000-0000-0000-0000-000000000001', 'edited', 'sent')$$) = -1);
select pg_temp.check('table: skipped with text is refused', pg_temp.dml($$insert into public.order_messages (order_id, trigger, status, body) values ('d5000000-0000-0000-0000-000000000001', 'edited', 'skipped', 'text')$$) = -1);

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures from pg_temp.results;
rollback;
