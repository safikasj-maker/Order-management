-- RLS tests: every role x table x operation that matters, plus inactive and anonymous callers.
-- Everything runs in one transaction that is ROLLED BACK, so no data is left behind.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/rls.test.sql      (or paste into the Supabase SQL editor)
-- Result: the final SELECT lists every check; any row with ok = false is a failure.
-- Assumes a dev database with no other orders/customers (counts are exact for those tables); it inserts then rolls back.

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

insert into public.customers (id, name, phone) values ('c0000000-0000-0000-0000-000000000001', 'Cust', '60120000001');
insert into public.products  (id, name, price) values ('b0000000-0000-0000-0000-000000000001', 'Cake', 10);
insert into public.orders (id, customer_id, order_type, total, created_by)
  values ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'delivery', 20, 'a0000000-0000-0000-0000-000000000002');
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
select pg_temp.check('admin: sees order',      pg_temp.cnt('select 1 from public.orders') = 1);
select pg_temp.check('admin: sees items',      pg_temp.cnt('select 1 from public.order_items') = 1);
select pg_temp.check('admin: sees both stops', pg_temp.cnt('select 1 from public.order_stops') = 2);
select pg_temp.check('admin: sees payments',   pg_temp.cnt('select 1 from public.payments') = 1);
select pg_temp.check('admin: sees events',     pg_temp.cnt('select 1 from public.order_events') = 1);
select pg_temp.check('admin: sees products',   pg_temp.cnt('select 1 from public.products') >= 1);
select pg_temp.check('admin: can add product', pg_temp.dml($$insert into public.products (name, price) values ('Pie', 5)$$) = 1);
select pg_temp.check('admin: can edit product',pg_temp.dml($$update public.products set price = 11 where name = 'Cake'$$) = 1);
select pg_temp.check('admin: can change a role', pg_temp.dml($$update public.profiles set role = 'driver' where id = 'a0000000-0000-0000-0000-000000000006'$$) = 1);
select pg_temp.check('admin: events are append-only (no update)', pg_temp.dml($$update public.order_events set reason = 'x'$$) = 0);
select pg_temp.check('admin: events are append-only (no delete)', pg_temp.dml($$delete from public.order_events$$) = 0);
reset role;

-- ───────────── staff ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000002');
select pg_temp.check('staff: sees order',      pg_temp.cnt('select 1 from public.orders') = 1);
select pg_temp.check('staff: sees customers',  pg_temp.cnt('select 1 from public.customers') = 1);
select pg_temp.check('staff: sees stops',      pg_temp.cnt('select 1 from public.order_stops') = 2);
select pg_temp.check('staff: sees payments',   pg_temp.cnt('select 1 from public.payments') = 1);
select pg_temp.check('staff: sees products',   pg_temp.cnt('select 1 from public.products') >= 1);
select pg_temp.check('staff: sees profiles (for dispatch)', pg_temp.cnt('select 1 from public.profiles') >= 6);
select pg_temp.check('staff: can add customer', pg_temp.dml($$insert into public.customers (name, phone) values ('N', '60120000002')$$) = 1);
select pg_temp.check('staff: cannot edit orders directly (must use update_order)',   pg_temp.dml($$update public.orders set notes = 'n'$$) = 0);
select pg_temp.check('staff: cannot update stops directly (must use assign_stop)',pg_temp.dml($$update public.order_stops set driver_id = 'a0000000-0000-0000-0000-000000000004' where id = 'f0000000-0000-0000-0000-000000000002'$$) = 0);
select pg_temp.check('staff: cannot insert payments directly (must use record_payment)', pg_temp.dml($$insert into public.payments (order_id, amount, received_by) values ('d0000000-0000-0000-0000-000000000001', 5, 'a0000000-0000-0000-0000-000000000002')$$) = -1);
select pg_temp.check('staff: cannot write events directly', pg_temp.dml($$insert into public.order_events (order_id, actor_id, event_type) values ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'edited')$$) = -1);
select pg_temp.check('staff: cannot log event as someone else', pg_temp.dml($$insert into public.order_events (order_id, actor_id, event_type) values ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'edited')$$) = -1);
select pg_temp.check('staff: cannot add product',  pg_temp.dml($$insert into public.products (name, price) values ('x', 1)$$) = -1);
select pg_temp.check('staff: cannot edit product', pg_temp.dml($$update public.products set price = 99$$) = 0);
select pg_temp.check('staff: cannot change any role (incl. own)', pg_temp.dml($$update public.profiles set role = 'admin' where id = 'a0000000-0000-0000-0000-000000000002'$$) = 0);
select pg_temp.check('staff: cannot delete orders',  pg_temp.dml($$delete from public.orders$$) = 0);
select pg_temp.check('staff: cannot delete payments',pg_temp.dml($$delete from public.payments$$) = 0);
reset role;

-- ───────────── driver 1 (stop 1) ─────────────
select pg_temp.as_user('a0000000-0000-0000-0000-000000000003');
select pg_temp.check('driver: sees only own stop',  pg_temp.cnt('select 1 from public.order_stops') = 1);
select pg_temp.check('driver: sees own stop items', pg_temp.cnt('select 1 from public.stop_items') = 1);
select pg_temp.check('driver: sees order of own stop', pg_temp.cnt('select 1 from public.orders') = 1);
select pg_temp.check('driver: sees items of own order', pg_temp.cnt('select 1 from public.order_items') = 1);
select pg_temp.check('driver: no customers', pg_temp.cnt('select 1 from public.customers') = 0);
select pg_temp.check('driver: no products',  pg_temp.cnt('select 1 from public.products') = 0);
select pg_temp.check('driver: no payments',  pg_temp.cnt('select 1 from public.payments') = 0);
select pg_temp.check('driver: no events',    pg_temp.cnt('select 1 from public.order_events') = 0);
select pg_temp.check('driver: sees only own profile', pg_temp.cnt('select 1 from public.profiles') = 1);
select pg_temp.check('driver: cannot update stops directly (must use change_stop_status)', pg_temp.dml($$update public.order_stops set status = 'out_for_delivery' where id = 'f0000000-0000-0000-0000-000000000001'$$) = 0);
select pg_temp.check('driver: cannot update another driver''s stop', pg_temp.dml($$update public.order_stops set status = 'delivered' where id = 'f0000000-0000-0000-0000-000000000002'$$) = 0);
select pg_temp.check('driver: cannot change stop address', pg_temp.dml($$update public.order_stops set address = 'elsewhere' where id = 'f0000000-0000-0000-0000-000000000001'$$) = 0);
select pg_temp.check('driver: cannot reassign own stop',   pg_temp.dml($$update public.order_stops set driver_id = 'a0000000-0000-0000-0000-000000000004' where id = 'f0000000-0000-0000-0000-000000000001'$$) = 0);
select pg_temp.check('driver: cannot create orders',  pg_temp.dml($$insert into public.orders (customer_id, order_type) values ('c0000000-0000-0000-0000-000000000001', 'pickup')$$) = -1);
select pg_temp.check('driver: cannot edit orders',    pg_temp.dml($$update public.orders set notes = 'x'$$) = 0);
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
select pg_temp.check('inactive: cannot insert customer', pg_temp.dml($$insert into public.customers (name, phone) values ('Z', '60120000009')$$) = -1);
reset role;

-- ───────────── report ─────────────
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures
from results;

rollback;
