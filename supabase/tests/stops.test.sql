-- Phase 2A database tests: stop state machine, assignment, order linkage, lock-down. One transaction, ROLLED BACK.
begin;
create temp table results (name text, ok boolean);
grant all on results to public;
create function pg_temp.check(n text, c boolean) returns void language sql as $$ insert into pg_temp.results values (n, coalesce(c, false)) $$;
-- run a query returning one text value; return it, or SQLSTATE:message on error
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

insert into auth.users (id, instance_id, aud, role, email) values
  ('a7000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@st.test'),
  ('a7000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'd1@st.test'),
  ('a7000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'd2@st.test'),
  ('a7000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dx@st.test');
update public.profiles set role = 'staff', active = true where id = 'a7000000-0000-0000-0000-000000000001';
update public.profiles set role = 'driver', active = true where id in ('a7000000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000003');
update public.profiles set role = 'driver', active = false where id = 'a7000000-0000-0000-0000-000000000004';
insert into public.products (id, name, price) values ('b7000000-0000-0000-0000-000000000001', 'ST Cake', 10);
insert into public.customers (id, name, phone) values ('c7000000-0000-0000-0000-000000000001', 'ST Cust', '60171110088');

select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
create temp table fx as select
 (public.create_order($j${"customer":{"id":"c7000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":2}],
   "stops":[{"address":"1 Road","slot_start":"2030-01-01T10:00:00Z","slot_end":"2030-01-01T11:00:00Z","items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":1}]},
            {"address":"2 Road","items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":1}]}]}$j$::jsonb) ->> 'id')::uuid as o1,
 (public.create_order($j${"customer":{"id":"c7000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T10:30:00Z",
   "items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":1}],
   "stops":[{"address":"3 Road","slot_start":"2030-01-01T10:30:00Z","slot_end":"2030-01-01T11:30:00Z","items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":1}]}]}$j$::jsonb) ->> 'id')::uuid as o2,
 (public.create_order($j${"customer":{"id":"c7000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T12:00:00Z",
   "items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":1}],
   "stops":[{"address":"4 Road","items":[{"product_id":"b7000000-0000-0000-0000-000000000001","quantity":1}]}]}$j$::jsonb) ->> 'id')::uuid as o3;
grant all on fx to public;
reset role; select set_config('request.jwt.claims', '', true);
create temp table st as
 select (select id from public.order_stops where order_id = (select o1 from fx) and seq = 1) as s1,
        (select id from public.order_stops where order_id = (select o1 from fx) and seq = 2) as s2,
        (select id from public.order_stops where order_id = (select o2 from fx)) as s3,
        (select id from public.order_stops where order_id = (select o3 from fx)) as s4;
grant all on st to public;

-- ───── assign ─────
select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
select pg_temp.check('assign: staff assigns stop 1 to driver 1', pg_temp.rj($$select (public.assign_stop((select s1 from st), 'a7000000-0000-0000-0000-000000000002'))->>'assigned'$$) = 'true');
select pg_temp.check('assign: staff assigns stop 2 to driver 2', pg_temp.rj($$select (public.assign_stop((select s2 from st), 'a7000000-0000-0000-0000-000000000003'))->>'assigned'$$) = 'true');
select pg_temp.check('assign: stops are now assigned', (select count(*) from public.order_stops where order_id = (select o1 from fx) and status = 'assigned') = 2);
select pg_temp.check('assign: inactive driver refused', pg_temp.rj($$select (public.assign_stop((select s4 from st), 'a7000000-0000-0000-0000-000000000004'))::text$$) = 'P0001:Choose an active driver');
select pg_temp.check('assign: a staff member is not a driver', pg_temp.rj($$select (public.assign_stop((select s4 from st), 'a7000000-0000-0000-0000-000000000001'))::text$$) = 'P0001:Choose an active driver');
select pg_temp.check('assign: events logged', (select count(*) from public.order_events where order_id = (select o1 from fx) and event_type = 'stop_assigned') = 2);

-- conflict: o2 stop overlaps driver 1's stop 1 (10:00-11:00 vs 10:30-11:30)
select pg_temp.check('assign: overlapping slot for the same driver warns and does not assign',
  pg_temp.rj($$select (public.assign_stop((select s3 from st), 'a7000000-0000-0000-0000-000000000002'))->>'conflict'$$) = 'true');
select pg_temp.check('assign: ...and the stop stayed unassigned', (select status::text from public.order_stops where id = (select s3 from st)) = 'unassigned');
select pg_temp.check('assign: a different driver has no conflict', pg_temp.rj($$select (public.assign_stop((select s3 from st), 'a7000000-0000-0000-0000-000000000003'))->>'assigned'$$) = 'true');
select pg_temp.check('assign: unassign works for an assigned stop', pg_temp.rj($$select public.unassign_stop((select s3 from st))::text$$) = '');
select pg_temp.check('assign: override assigns despite the conflict', pg_temp.rj($$select (public.assign_stop((select s3 from st), 'a7000000-0000-0000-0000-000000000002', true))->>'assigned'$$) = 'true');
select pg_temp.check('assign: override is recorded', (select count(*) from public.order_events where order_id = (select o2 from fx) and event_type = 'stop_assigned' and details ->> 'override' = 'true') = 1);
reset role; select set_config('request.jwt.claims', '', true);

-- ───── start / deliver / fail ─────
select pg_temp.as_user('a7000000-0000-0000-0000-000000000002');
select pg_temp.check('start: refused while the order is not Ready', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'out_for_delivery'))::text$$) = 'P0001:The order is not ready yet');
reset role; select set_config('request.jwt.claims', '', true);
update public.orders set status = 'ready' where id in (select o1 from fx union select o2 from fx);

select pg_temp.as_user('a7000000-0000-0000-0000-000000000003');
select pg_temp.check('start: a driver cannot start another driver''s stop', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'out_for_delivery'))::text$$) like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);

select pg_temp.as_user('a7000000-0000-0000-0000-000000000002');
select pg_temp.check('start: driver 1 starts own stop', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'out_for_delivery'))->>'stop_status'$$) = 'out_for_delivery');
select pg_temp.check('link: order becomes Out for delivery', (select status::text from public.orders where id = (select o1 from fx)) = 'out_for_delivery');
select pg_temp.check('start: cannot jump from out_for_delivery back to assigned', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'assigned'))::text$$) = 'P0001:That stop status change is not allowed');
select pg_temp.check('deliver: driver 1 delivers stop 1', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'delivered'))->>'stop_status'$) = 'delivered');
select pg_temp.check('deliver: stop 1 is delivered with a time', (select status::text || (delivered_at is not null)::text from public.order_stops where id = (select s1 from st)) = 'deliveredtrue');
select pg_temp.check('link: order stays Out for delivery while stop 2 is pending', (select status::text from public.orders where id = (select o1 from fx)) = 'out_for_delivery');
select pg_temp.check('deliver: a delivered stop cannot change again', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'failed', 'x'))::text$$) = 'P0001:That stop status change is not allowed');
select pg_temp.check('direct update of a stop is refused (no row changes)', pg_temp.dml($$update public.order_stops set status = 'delivered' where id = (select s3 from st)$$) = 0);
reset role; select set_config('request.jwt.claims', '', true);

select pg_temp.as_user('a7000000-0000-0000-0000-000000000003');
select pg_temp.check('fail: driver 2 starts stop 2', pg_temp.rj($$select (public.change_stop_status((select s2 from st), 'out_for_delivery'))->>'stop_status'$$) = 'out_for_delivery');
select pg_temp.check('fail: a failure needs a reason', pg_temp.rj($$select (public.change_stop_status((select s2 from st), 'failed', '  '))::text$$) = 'P0001:Give a reason the delivery failed');
select pg_temp.check('fail: driver 2 fails stop 2 with a reason', pg_temp.rj($$select (public.change_stop_status((select s2 from st), 'failed', 'Nobody home'))->>'stop_status'$$) = 'failed');
select pg_temp.check('fail: reason stored', (select failure_reason from public.order_stops where id = (select s2 from st)) = 'Nobody home');
reset role; select set_config('request.jwt.claims', '', true);
select pg_temp.check('fail: the failure is in the order history', (select count(*) from public.order_events where order_id = (select o1 from fx) and event_type = 'stop_failed' and reason = 'Nobody home') = 1);
select pg_temp.check('fail: order does not complete while a stop has failed', (select status::text from public.orders where id = (select o1 from fx)) = 'out_for_delivery');

-- ───── reassign a failed stop, then finish ─────
select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
select pg_temp.check('reassign: staff gives the failed stop to driver 1', pg_temp.rj($$select (public.assign_stop((select s2 from st), 'a7000000-0000-0000-0000-000000000002'))->>'assigned'$$) = 'true');
select pg_temp.check('reassign: stop is assigned again and the failure reason is cleared',
  (select status::text || coalesce(failure_reason, 'none') from public.order_stops where id = (select s2 from st)) = 'assignednone');
select pg_temp.check('reassign: logged as a reassignment', (select count(*) from public.order_events where order_id = (select o1 from fx) and event_type = 'stop_reassigned') = 1);
reset role; select set_config('request.jwt.claims', '', true);
select pg_temp.as_user('a7000000-0000-0000-0000-000000000002');
select pg_temp.check('reassign: driver 1 starts the reassigned stop', pg_temp.rj($$select (public.change_stop_status((select s2 from st), 'out_for_delivery'))->>'stop_status'$$) = 'out_for_delivery');
select pg_temp.check('reassign: driver 1 delivers it', pg_temp.rj($$select (public.change_stop_status((select s2 from st), 'delivered'))->>'order_status'$$) = 'completed');
reset role; select set_config('request.jwt.claims', '', true);
select pg_temp.check('link: all stops delivered completes the order', (select status::text from public.orders where id = (select o1 from fx)) = 'completed');
select pg_temp.check('link: completion is logged with the stops as the cause',
  (select count(*) from public.order_events where order_id = (select o1 from fx) and event_type = 'status_changed' and to_status = 'completed' and details ->> 'cause' = 'stops') = 1);

-- ───── unassign rules, cancelled orders, manual override ─────
select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
select pg_temp.check('unassign: a delivered stop cannot be unassigned', pg_temp.rj($$select public.unassign_stop((select s1 from st))::text$$) = 'P0001:Only a stop that has not started can be unassigned');
select pg_temp.check('assign: a completed order''s stop cannot be reassigned', pg_temp.rj($$select (public.assign_stop((select s1 from st), 'a7000000-0000-0000-0000-000000000003'))::text$$) = 'P0001:This order can no longer be assigned');
select pg_temp.check('cancel: staff cancels an assigned order', pg_temp.rj($$select public.cancel_order((select o2 from fx), 'Customer cancelled')::text$$) = '');
select pg_temp.check('cancel: its stop is unassigned and has no driver',
  (select status::text || (driver_id is null)::text from public.order_stops where id = (select s3 from st)) = 'unassignedtrue');
select pg_temp.check('cancel: a cancelled order''s stop cannot be updated', pg_temp.rj($$select (public.change_stop_status((select s3 from st), 'out_for_delivery'))::text$$) = 'P0001:This order was cancelled');
select pg_temp.check('cancel: a cancelled order cannot be assigned', pg_temp.rj($$select (public.assign_stop((select s3 from st), 'a7000000-0000-0000-0000-000000000002'))::text$$) = 'P0001:This order can no longer be assigned');

-- manual override on a delivery order that has stops (o3 in Ready)
reset role; select set_config('request.jwt.claims', '', true);
update public.orders set status = 'ready' where id = (select o3 from fx);
select pg_temp.as_user('a7000000-0000-0000-0000-000000000001');
select pg_temp.check('manual: moving a delivery order with stops by hand needs a reason',
  pg_temp.rj($$select public.change_order_status((select o3 from fx), 'out_for_delivery')::text$$) = 'P0001:Drivers update this order. To move it by hand, give a reason');
select pg_temp.check('manual: ...with a reason it works', pg_temp.rj($$select public.change_order_status((select o3 from fx), 'out_for_delivery', 'Driver phoned it in')::text$$) = '');
select pg_temp.check('manual: the override and reason are in the history',
  (select count(*) from public.order_events where order_id = (select o3 from fx) and reason = 'Driver phoned it in' and details ->> 'cause' = 'manual_override') = 1);
reset role; select set_config('request.jwt.claims', '', true);

-- ───── roles ─────
select pg_temp.as_user('a7000000-0000-0000-0000-000000000002');
select pg_temp.check('driver: cannot assign', pg_temp.rj($$select (public.assign_stop((select s4 from st), 'a7000000-0000-0000-0000-000000000002'))::text$$) like '42501:%');
select pg_temp.check('driver: cannot unassign', pg_temp.rj($$select public.unassign_stop((select s4 from st))::text$$) like '42501:%');
select pg_temp.check('driver: cannot change order status', pg_temp.rj($$select public.change_order_status((select o3 from fx), 'completed', 'x')::text$$) like '42501:%');
select pg_temp.check('driver: cannot record payment', pg_temp.rj($$select (public.record_payment((select o3 from fx), 1, 'cash'))::text$$) like '42501:%');
select pg_temp.check('driver: sees only own stops', (select count(*) from public.order_stops) = 2);
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('anon: cannot call the stop functions', pg_temp.rj($$select (public.change_stop_status((select s1 from st), 'delivered'))::text$$) like '42501:%');
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures from pg_temp.results;
rollback;
