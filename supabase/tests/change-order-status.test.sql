-- Phase 1C database tests for public.change_order_status. One transaction, ROLLED BACK.
begin;
create temp table results (name text, ok boolean);
grant all on results to public;
create function pg_temp.check(n text, c boolean) returns void language sql as $$ insert into pg_temp.results values (n, coalesce(c, false)) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate || ':' || sqlerrm; end $$;
create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.st(o uuid, s text, r text default null) returns text language plpgsql as $$
begin perform public.change_order_status(o, s::public.order_status, r); return 'ok';
exception when others then return sqlstate || ':' || sqlerrm; end $$;
grant execute on all functions in schema pg_temp to public;

insert into auth.users (id, instance_id, aud, role, email) values
  ('a3000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@cs.test'),
  ('a3000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver@cs.test');
update public.profiles set role = 'staff', active = true where id = 'a3000000-0000-0000-0000-000000000001';
update public.profiles set role = 'driver', active = true where id = 'a3000000-0000-0000-0000-000000000002';
insert into public.customers (id, name, phone) values ('c3000000-0000-0000-0000-000000000001', 'CS Cust', '60171110009');
insert into public.orders (id, customer_id, order_type) values
  ('d3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'pickup'),
  ('d3000000-0000-0000-0000-000000000002', 'c3000000-0000-0000-0000-000000000001', 'delivery');

select pg_temp.as_user('a3000000-0000-0000-0000-000000000001');
select pg_temp.check('pickup: new -> confirmed', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'confirmed') = 'ok');
select pg_temp.check('pickup: cannot skip to ready', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'ready') = 'P0001:That status change is not allowed');
select pg_temp.check('pickup: cannot go out for delivery', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'out_for_delivery') = 'P0001:That status change is not allowed');
select pg_temp.check('pickup: going back needs a reason', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'new') = 'P0001:Give a reason for moving the order back');
select pg_temp.check('pickup: going back with a reason works', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'new', 'Customer changed mind') = 'ok');
select pg_temp.check('back-step event keeps the reason',
  (select reason from public.order_events where order_id = 'd3000000-0000-0000-0000-000000000001' and to_status = 'new' and event_type = 'status_changed') = 'Customer changed mind');
select pg_temp.check('pickup: full path to completed',
  pg_temp.st('d3000000-0000-0000-0000-000000000001', 'confirmed') = 'ok' and pg_temp.st('d3000000-0000-0000-0000-000000000001', 'preparing') = 'ok'
  and pg_temp.st('d3000000-0000-0000-0000-000000000001', 'ready') = 'ok' and pg_temp.st('d3000000-0000-0000-0000-000000000001', 'picked_up') = 'ok'
  and pg_temp.st('d3000000-0000-0000-0000-000000000001', 'completed') = 'ok');
select pg_temp.check('completed is final', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'picked_up', 'oops') = 'P0001:This order can no longer change status');
select pg_temp.check('forward events logged by staff with no reason',
  (select count(*) from public.order_events where order_id = 'd3000000-0000-0000-0000-000000000001' and event_type = 'status_changed'
     and actor_id = 'a3000000-0000-0000-0000-000000000001' and reason is null) = 6);

select pg_temp.check('delivery: reaches ready',
  pg_temp.st('d3000000-0000-0000-0000-000000000002', 'confirmed') = 'ok' and pg_temp.st('d3000000-0000-0000-0000-000000000002', 'preparing') = 'ok'
  and pg_temp.st('d3000000-0000-0000-0000-000000000002', 'ready') = 'ok');
select pg_temp.check('delivery: cannot be picked up', pg_temp.st('d3000000-0000-0000-0000-000000000002', 'picked_up') = 'P0001:That status change is not allowed');
select pg_temp.check('delivery: ready -> out_for_delivery -> completed',
  pg_temp.st('d3000000-0000-0000-0000-000000000002', 'out_for_delivery') = 'ok' and pg_temp.st('d3000000-0000-0000-0000-000000000002', 'completed') = 'ok');
select pg_temp.check('cannot cancel through this function', pg_temp.st('d3000000-0000-0000-0000-000000000001', 'cancelled') like 'P0001:%');
select pg_temp.check('unknown order refused', pg_temp.st('d3000000-0000-0000-0000-0000000000ff', 'confirmed') = 'P0001:Order not found');
reset role; select set_config('request.jwt.claims', '', true);

select pg_temp.as_user('a3000000-0000-0000-0000-000000000002');
select pg_temp.check('driver: cannot change status', pg_temp.st('d3000000-0000-0000-0000-000000000002', 'confirmed') like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('anon: cannot change status', pg_temp.st('d3000000-0000-0000-0000-000000000002', 'confirmed') like '42501:%');
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures from pg_temp.results;
rollback;
