-- Phase 1A database tests: phone normalisation on customers, product-name uniqueness, admin lock-out guards,
-- customer merge. Runs in one transaction that is ROLLED BACK. The last SELECT reports passed/failed.
-- Run in the Supabase SQL editor (or psql). Assumes a dev database.

begin;

create temp table results (name text, ok boolean);
grant all on results to public;

create function pg_temp.check(n text, c boolean) returns void language sql as
$$ insert into pg_temp.results values (n, coalesce(c, false)) $$;

-- run a statement, return 'ok' or 'SQLSTATE:message'
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok';
exception when others then return sqlstate || ':' || sqlerrm; end $$;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema pg_temp to public;

-- fixtures
insert into auth.users (id, instance_id, aud, role, email) values
  ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin1@t.test'),
  ('a1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin2@t.test'),
  ('a1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@t.test'),
  ('a1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver@t.test');
update public.profiles set role = 'admin', active = true where id in ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002');
update public.profiles set role = 'staff', active = true where id = 'a1000000-0000-0000-0000-000000000003';
update public.profiles set role = 'driver', active = true where id = 'a1000000-0000-0000-0000-000000000004';

select pg_temp.check('profile email is filled from auth.users',
  (select email from public.profiles where id = 'a1000000-0000-0000-0000-000000000003') = 'staff@t.test');

-- staff: customer phone handling
select pg_temp.as_user('a1000000-0000-0000-0000-000000000003');
select pg_temp.check('staff: can add customer typed as 012-345 6789',
  pg_temp.err($$insert into public.customers (id, name, phone) values ('c1000000-0000-0000-0000-000000000001', 'Alice', '012-345 6789')$$) = 'ok');
select pg_temp.check('staff: phone stored canonical (60123456789)',
  (select phone from public.customers where id = 'c1000000-0000-0000-0000-000000000001') = '60123456789');
select pg_temp.check('staff: invalid phone rejected with a safe message',
  pg_temp.err($$insert into public.customers (name, phone) values ('Bad', 'abc')$$) = 'P0001:Enter a valid phone number');
select pg_temp.check('staff: same number in another format is a duplicate',
  pg_temp.err($$insert into public.customers (name, phone) values ('Dup', '+60 12 3456789')$$) like '23505:%');
select pg_temp.check('staff: editing a phone works',
  pg_temp.err($update public.customers set phone = '0129999999' where id = 'c1000000-0000-0000-0000-000000000001'$) = 'ok');
select pg_temp.check('staff: edited phone is re-normalised',
  (select phone from public.customers where id = 'c1000000-0000-0000-0000-000000000001') = '60129999999');
select pg_temp.check('staff: cannot merge customers',
  pg_temp.err($$select public.merge_customers('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$$) like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);

-- driver cannot merge either
select pg_temp.as_user('a1000000-0000-0000-0000-000000000004');
select pg_temp.check('driver: cannot merge customers',
  pg_temp.err($$select public.merge_customers('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$$) like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);

-- more fixtures (as postgres): a duplicate customer with an order
insert into public.customers (id, name, phone, address) values ('c1000000-0000-0000-0000-000000000002', 'Alice dup', '0128888888', '9 Old Road');
insert into public.orders (id, customer_id, order_type) values ('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'pickup');

-- admin: products, own-role guard, merge
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001');
select pg_temp.check('admin: can add product', pg_temp.err($$insert into public.products (name, price) values ('Cake', 10)$$) = 'ok');
select pg_temp.check('admin: product name unique ignoring case', pg_temp.err($$insert into public.products (name, price) values ('cAKE', 5)$$) like '23505:%');
select pg_temp.check('admin: cannot change own role',
  pg_temp.err($$update public.profiles set role = 'staff' where id = 'a1000000-0000-0000-0000-000000000001'$$) = 'P0001:You cannot change your own role or status');
select pg_temp.check('admin: cannot deactivate self',
  pg_temp.err($$update public.profiles set active = false where id = 'a1000000-0000-0000-0000-000000000001'$$) like 'P0001:%');
select pg_temp.check('admin: can change another user''s role',
  pg_temp.err($$update public.profiles set role = 'staff' where id = 'a1000000-0000-0000-0000-000000000004'$$) = 'ok');
select pg_temp.check('admin: merge same customer refused',
  pg_temp.err($$select public.merge_customers('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$$) = 'P0001:Choose two different customers');
select pg_temp.check('admin: can merge duplicate into kept customer',
  pg_temp.err($$select public.merge_customers('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002')$$) = 'ok');
select pg_temp.check('merge: order moved to kept customer',
  (select customer_id from public.orders where id = 'd1000000-0000-0000-0000-000000000001') = 'c1000000-0000-0000-0000-000000000001');
select pg_temp.check('merge: duplicate marked merged',
  (select merged_into from public.customers where id = 'c1000000-0000-0000-0000-000000000002') = 'c1000000-0000-0000-0000-000000000001');
select pg_temp.check('merge: kept customer had an address? (kept was empty, takes duplicate address)',
  (select address from public.customers where id = 'c1000000-0000-0000-0000-000000000001') = '9 Old Road');
select pg_temp.check('merge: audit event written on the moved order',
  (select count(*) from public.order_events where order_id = 'd1000000-0000-0000-0000-000000000001' and event_type = 'customer_merged') = 1);
select pg_temp.check('merge: audit event actor is the admin',
  (select actor_id from public.order_events where order_id = 'd1000000-0000-0000-0000-000000000001' and event_type = 'customer_merged') = 'a1000000-0000-0000-0000-000000000001');
select pg_temp.check('admin: merging an already-merged customer refused',
  pg_temp.err($$select public.merge_customers('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002')$$) like 'P0001:%already merged%');
reset role; select set_config('request.jwt.claims', '', true);

-- last-admin guard (applies to service-role / direct changes, where there is no acting user)
update public.profiles set active = false where role = 'admin' and id <> 'a1000000-0000-0000-0000-000000000001' and id <> 'a1000000-0000-0000-0000-000000000002';
select pg_temp.check('guard: can deactivate an admin while another stays active',
  pg_temp.err($$update public.profiles set active = false where id = 'a1000000-0000-0000-0000-000000000002'$$) = 'ok');
select pg_temp.check('guard: last active admin cannot be demoted',
  pg_temp.err($$update public.profiles set role = 'staff' where id = 'a1000000-0000-0000-0000-000000000001'$$) = 'P0001:At least one active admin is required');
select pg_temp.check('guard: last active admin cannot be deactivated',
  pg_temp.err($$update public.profiles set active = false where id = 'a1000000-0000-0000-0000-000000000001'$$) = 'P0001:At least one active admin is required');

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures
from results;

rollback;
