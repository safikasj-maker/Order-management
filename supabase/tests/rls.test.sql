-- Access tests: every role x table x operation that matters, every public function, plus inactive and anonymous callers.
-- Everything runs in one transaction that is ROLLED BACK, so no data is left behind.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/rls.test.sql      (or paste into the Supabase SQL editor)
-- Result: the final SELECT lists every check; any row with ok = false is a failure.
-- Counts only its own fixture rows, so it can run alongside real data.

begin;

create temp table results (name text, ok boolean);
grant all on results to public;

create function pg_temp.check(n text, c boolean) returns void language sql as
$$ insert into pg_temp.results values (n, coalesce(c, false)) $$;

-- rows visible for a query (-1 = permission denied)
create function pg_temp.cnt(q text) returns int language plpgsql as $$
declare r int;
begin
  execute 'select count(*) from (' || q || ') x' into r;
  return r;
exception when insufficient_privilege then return -1;
end $$;

-- rows affected by a statement (-1 = permission denied / RLS violation on insert)
create function pg_temp.dml(q text) returns int language plpgsql as $$
declare r int;
begin
  execute q;
  get diagnostics r = row_count;
  return r;
exception when insufficient_privilege then return -1;
end $$;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema pg_temp to public;

-- ───────────── fixtures (as postgres) ─────────────
insert into auth.users (id, instance_id, aud, role, email) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@rls.test'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@rls.test'),
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver1@rls.test'),
  ('a0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver2@rls.test'),
  ('a0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver3@rls.test'),
  ('a0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inactive@rls.test');

-- trigger created profiles as inactive drivers; set the real roles
update public.profiles set role = 'admin',  active = true where id = 'a0000000-0000-0000-0000-000000000001';
update public.profiles set role = 'staff',  active = true where id = 'a0000000-0000-0000-0000-000000000002';
update public.profiles set role = 'driver', active = true where id in
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005');
update public.profiles set role = 'staff',  active = false where id = 'a0000000-0000-0000-0000-000000000006';

insert into public.customers (id, name, phone) values ('c0000000-0000-0000-0000-000000000001', 'Cust', '60100009001');
insert into public.products  (id, name, price) values ('b0000000-0000-0000-0000-000000000001', 'RLS Cake', 10);
insert into public.orders (id, order_no, customer_id, order_type, total, created_by) overriding system value
  values ('d0000000-0000-0000-0000-000000000001', -1001, 'c0000000-0000-0000-0000-000000000001', 'delivery', 20, 'a0000000-0000-0000-0000-000000000002');
insert into public.order_items (id, order_id, product_id, product_name, unit_price, quantity)
  values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Cake', 10, 2);
insert into public.order_stops (id, order_id, seq, address, driver_id, status) values
  ('f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 1, '1 Road', 'a0000000-0000-0000-0000-000000000003', 'assigned'),
  ('f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 2, '2 Road', 'a0000000-0000-0000-0000-000000000004', 'assigned');
insert into public.stop_items (stop_id, order_item_id, quantity) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 1),
  ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 1);
insert into public.payments (order_id, amount) values ('d0000000-0000-0000-0000-000000000001', 5);
insert into public.order_events (order_id, actor_id, event_type)
  values ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'created');
insert into public.order_messages (order_id, trigger, status, body) values ('d0000000-0000-0000-0000-000000000001', 'confirmed', 'sent', 'Hi');

-- ───────────── anonymous ─────────────
select pg_temp.as_anon();
select pg_temp.check('anon: no orders',      pg_temp.cnt('select 1 from public.orders') <= 0);
select pg_temp.check('anon: no profiles',    pg_temp.cnt('select 1 from public.profiles') <= 0);
select pg_temp.check('anon: no customers',   pg_temp.cnt('select 1 from public.customers') <= 0);
select pg_temp.check('anon: cannot insert',  pg_temp.dml($$insert into public.products (name, price) values ('x', 1)$$) = -1);
reset role;

-- ───────────── admin ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001');
select pg_temp.check('admin: sees all 6 profiles', pg_temp.cnt('select 1 from public.profiles') >= 6);
select pg_temp.check('admin: sees order',      pg_temp.cnt($$select 1 from public.orders where id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('admin: sees items',      pg_temp.cnt($$select 1 from public.order_items where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('admin: sees both stops', pg_temp.cnt($$select 1 from public.order_stops where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 2);
select pg_temp.check('admin: sees payments',   pg_temp.cnt($$select 1 from public.payments where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('admin: sees events',     pg_temp.cnt($$select 1 from public.order_events where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('admin: sees products',   pg_temp.cnt('select 1 from public.products') >= 1);
select pg_temp.check('admin: can add product', pg_temp.dml($$insert into public.products (name, price) values ('RLS Pie', 5)$$) = 1);
select pg_temp.check('admin: can edit product',pg_temp.dml($$update public.products set price = 11 where name = 'RLS Cake'$$) = 1);
select pg_temp.check('admin: can change a role', pg_temp.dml($$update public.profiles set role = 'driver' where id = 'a0000000-0000-0000-0000-000000000006'$$) = 1);
select pg_temp.check('admin: events are append-only (no update)', pg_temp.dml($$update public.order_events set reason = 'x'$$) = -1);
select pg_temp.check('admin: events are append-only (no delete)', pg_temp.dml($$delete from public.order_events$$) = -1);
reset role;

-- ───────────── staff ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000002');
select pg_temp.check('staff: sees order',      pg_temp.cnt($$select 1 from public.orders where id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('staff: sees customers',  pg_temp.cnt($$select 1 from public.customers where id = 'c0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('staff: sees stops',      pg_temp.cnt($$select 1 from public.order_stops where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 2);
select pg_temp.check('staff: sees payments',   pg_temp.cnt($$select 1 from public.payments where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('staff: sees products',   pg_temp.cnt('select 1 from public.products') >= 1);
select pg_temp.check('staff: sees profiles (for dispatch)', pg_temp.cnt('select 1 from public.profiles') >= 6);
select pg_temp.check('staff: can add customer', pg_temp.dml($$insert into public.customers (name, phone) values ('N', '60100009002')$$) = 1);
select pg_temp.check('staff: cannot edit orders directly (must use update_order)',   pg_temp.dml($$update public.orders set notes = 'n'$$) = -1);
select pg_temp.check('staff: cannot update stops directly (must use assign_stop)',pg_temp.dml($$update public.order_stops set driver_id = 'a0000000-0000-0000-0000-000000000004' where id = 'f0000000-0000-0000-0000-000000000002'$$) = -1);
select pg_temp.check('staff: cannot insert payments directly (must use record_payment)', pg_temp.dml($$insert into public.payments (order_id, amount, received_by) values ('d0000000-0000-0000-0000-000000000001', 5, 'a0000000-0000-0000-0000-000000000002')$$) = -1);
select pg_temp.check('staff: cannot write events directly', pg_temp.dml($$insert into public.order_events (order_id, actor_id, event_type) values ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'edited')$$) = -1);
select pg_temp.check('staff: cannot log event as someone else', pg_temp.dml($$insert into public.order_events (order_id, actor_id, event_type) values ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'edited')$$) = -1);
select pg_temp.check('staff: cannot add product',  pg_temp.dml($$insert into public.products (name, price) values ('x', 1)$$) = -1);
select pg_temp.check('staff: cannot edit product', pg_temp.dml($$update public.products set price = 99$$) = 0);
select pg_temp.check('staff: cannot change any role (incl. own)', pg_temp.dml($$update public.profiles set role = 'admin' where id = 'a0000000-0000-0000-0000-000000000002'$$) = 0);
select pg_temp.check('staff: cannot delete orders',  pg_temp.dml($$delete from public.orders$$) = -1);
select pg_temp.check('staff: cannot delete payments',pg_temp.dml($$delete from public.payments$$) = -1);
reset role;

-- ───────────── driver 1 (stop 1) ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000003');
select pg_temp.check('driver: sees only own stop',  pg_temp.cnt('select 1 from public.order_stops') = 1);
select pg_temp.check('driver: sees own stop items', pg_temp.cnt('select 1 from public.stop_items') = 1);
select pg_temp.check('driver: sees order of own stop', pg_temp.cnt($$select 1 from public.orders where id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('driver: sees items of own order', pg_temp.cnt($$select 1 from public.order_items where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('driver: no customers', pg_temp.cnt('select 1 from public.customers') = 0);
select pg_temp.check('driver: no products',  pg_temp.cnt('select 1 from public.products') = 0);
select pg_temp.check('driver: no payments',  pg_temp.cnt('select 1 from public.payments') = 0);
select pg_temp.check('driver: no events',    pg_temp.cnt('select 1 from public.order_events') = 0);
select pg_temp.check('driver: sees only own profile', pg_temp.cnt('select 1 from public.profiles') = 1);
select pg_temp.check('driver: cannot update stops directly (must use change_stop_status)', pg_temp.dml($$update public.order_stops set status = 'out_for_delivery' where id = 'f0000000-0000-0000-0000-000000000001'$$) = -1);
select pg_temp.check('driver: cannot update another driver''s stop', pg_temp.dml($$update public.order_stops set status = 'delivered' where id = 'f0000000-0000-0000-0000-000000000002'$$) = -1);
select pg_temp.check('driver: cannot change stop address', pg_temp.dml($$update public.order_stops set address = 'elsewhere' where id = 'f0000000-0000-0000-0000-000000000001'$$) = -1);
select pg_temp.check('driver: cannot reassign own stop',   pg_temp.dml($$update public.order_stops set driver_id = 'a0000000-0000-0000-0000-000000000004' where id = 'f0000000-0000-0000-0000-000000000001'$$) = -1);
select pg_temp.check('driver: cannot create orders',  pg_temp.dml($$insert into public.orders (customer_id, order_type) values ('c0000000-0000-0000-0000-000000000001', 'pickup')$$) = -1);
select pg_temp.check('driver: cannot edit orders',    pg_temp.dml($$update public.orders set notes = 'x'$$) = -1);
select pg_temp.check('driver: cannot change own role',pg_temp.dml($$update public.profiles set role = 'admin' where id = 'a0000000-0000-0000-0000-000000000003'$$) = 0);
reset role;

-- ───────────── driver 2 and driver 3 ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000004');
select pg_temp.check('driver2: sees only own stop', pg_temp.cnt('select 1 from public.order_stops') = 1);
reset role;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000005');
select pg_temp.check('driver3 (no stops): sees no orders', pg_temp.cnt('select 1 from public.orders') = 0);
select pg_temp.check('driver3 (no stops): sees no order items', pg_temp.cnt('select 1 from public.order_items') = 0);
reset role;

-- ───────────── deactivated user (was staff) ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000006');
select pg_temp.check('inactive: no orders',    pg_temp.cnt('select 1 from public.orders') = 0);
select pg_temp.check('inactive: no customers', pg_temp.cnt('select 1 from public.customers') = 0);
select pg_temp.check('inactive: no products',  pg_temp.cnt('select 1 from public.products') = 0);
select pg_temp.check('inactive: can read only own profile (to show "deactivated")', pg_temp.cnt('select 1 from public.profiles') = 1);
select pg_temp.check('inactive: cannot insert customer', pg_temp.dml($$insert into public.customers (name, phone) values ('Z', '60100009009')$$) = -1);
reset role;

-- ───────────── settings and messages ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001');
select pg_temp.check('admin: reads business settings', pg_temp.cnt('select 1 from public.business_settings') = 1);
select pg_temp.check('admin: sees messages', pg_temp.cnt($$select 1 from public.order_messages where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('admin: can edit business settings', pg_temp.dml($$update public.business_settings set footer_note = 'rls'$$) = 1);
select pg_temp.check('admin: cannot add or remove the settings row', pg_temp.dml($$delete from public.business_settings$$) = -1);
reset role;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000002');
select pg_temp.check('staff: reads business settings', pg_temp.cnt('select 1 from public.business_settings') = 1);
select pg_temp.check('staff: sees messages', pg_temp.cnt($$select 1 from public.order_messages where order_id = 'd0000000-0000-0000-0000-000000000001'$$) = 1);
select pg_temp.check('staff: cannot edit business settings', pg_temp.dml($$update public.business_settings set footer_note = 'x'$$) = 0);
select pg_temp.check('staff: cannot write messages directly', pg_temp.dml($$delete from public.order_messages$$) = -1);
reset role;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000003');
select pg_temp.check('driver: no business settings', pg_temp.cnt('select 1 from public.business_settings') = 0);
select pg_temp.check('driver: no messages', pg_temp.cnt('select 1 from public.order_messages') = 0);
reset role;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000006');
select pg_temp.check('inactive: no stops', pg_temp.cnt('select 1 from public.order_stops') = 0);
select pg_temp.check('inactive: no stop items', pg_temp.cnt('select 1 from public.stop_items') = 0);
select pg_temp.check('inactive: no order items', pg_temp.cnt('select 1 from public.order_items') = 0);
select pg_temp.check('inactive: no payments', pg_temp.cnt('select 1 from public.payments') = 0);
select pg_temp.check('inactive: no events', pg_temp.cnt('select 1 from public.order_events') = 0);
select pg_temp.check('inactive: no business settings', pg_temp.cnt('select 1 from public.business_settings') = 0);
select pg_temp.check('inactive: no messages', pg_temp.cnt('select 1 from public.order_messages') = 0);
reset role;
select pg_temp.as_anon();
select pg_temp.check('anon: no business settings', pg_temp.cnt('select 1 from public.business_settings') <= 0);
select pg_temp.check('anon: no messages', pg_temp.cnt('select 1 from public.order_messages') <= 0);
reset role;

-- ───────────── functions: who is refused ─────────────
-- Every function the browser can call, with harmless arguments. A refused caller must get "permission denied" (42501).
create temp table calls (fn text, sql text, staff_ok boolean, driver_ok boolean);
grant all on calls to public;
insert into calls values
  ('create_order', $$select public.create_order('{}'::jsonb)$$, true, false),
  ('update_order', $$select public.update_order('d0000000-0000-0000-0000-0000000000ff', '{}'::jsonb)$$, true, false),
  ('change_order_status', $$select public.change_order_status('d0000000-0000-0000-0000-000000000001', 'confirmed', null)$$, true, false),
  ('cancel_order', $$select public.cancel_order('d0000000-0000-0000-0000-000000000001', 'rls')$$, true, false),
  ('record_payment', $$select public.record_payment('d0000000-0000-0000-0000-000000000001', 1, 'cash')$$, true, false),
  ('assign_stop', $$select public.assign_stop('f0000000-0000-0000-0000-0000000000ff', 'a0000000-0000-0000-0000-000000000003', false)$$, true, false),
  ('unassign_stop', $$select public.unassign_stop('f0000000-0000-0000-0000-0000000000ff')$$, true, false),
  ('change_stop_status', $$select public.change_stop_status('f0000000-0000-0000-0000-0000000000ff', 'delivered', null)$$, true, true),
  ('log_order_message', $$select public.log_order_message('d0000000-0000-0000-0000-000000000001', 'confirmed', 'skipped', null)$$, true, false),
  ('merge_customers', $$select public.merge_customers('c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-0000000000ff')$$, false, false),
  ('report_sales', $$select * from public.report_sales(current_date, current_date, 'day')$$, false, false),
  ('report_best_sellers', $$select * from public.report_best_sellers(current_date, current_date)$$, false, false),
  ('report_customers', $$select * from public.report_customers(current_date, current_date)$$, false, false),
  ('report_unpaid', $$select * from public.report_unpaid(null, null)$$, false, false),
  ('report_dashboard', $select public.report_dashboard()$, false, false),
  ('export_all', $select public.export_all()$, false, false),
  ('log_client_error', $select public.log_client_error('rls')$, true, true);

create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when insufficient_privilege then return true;
  when others then return false;
end $$;
grant execute on function pg_temp.refused(text) to public;

select pg_temp.check('functions: the list above covers every public function',
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prorettype <> 'event_trigger'::regtype and p.proname not in (select fn from calls)) = 0);

select pg_temp.as_user('a0000000-0000-0000-0000-000000000006');
select pg_temp.check('inactive: refused ' || fn, pg_temp.refused(sql)) from calls;
reset role;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000003');
select pg_temp.check('driver: refused ' || fn, pg_temp.refused(sql)) from calls where not driver_ok;
reset role;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000002');
select pg_temp.check('staff: refused ' || fn, pg_temp.refused(sql)) from calls where not staff_ok;
reset role;
select pg_temp.as_anon();
select pg_temp.check('anon: refused ' || fn, pg_temp.refused(sql)) from calls;
reset role;

-- ───────────── rules that apply to every table and function ─────────────
select pg_temp.check('every public table has row-level security',
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity));
select pg_temp.check('signed-out users hold no table privileges',
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) priv
              where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege('anon', c.oid, priv)));
select pg_temp.check('signed-in users cannot truncate anything',
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, 'TRUNCATE')));
select pg_temp.check('signed-out users cannot execute any public function',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')));

-- ───────────── report ─────────────
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures
from results;

rollback;
