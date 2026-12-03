-- Phase 1D database tests: record_payment, cancel_order, update_order, and the write lock-down. ROLLED BACK.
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
create function pg_temp.dml(q text) returns int language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; return n;
exception when others then return -1; end $$;
grant execute on all functions in schema pg_temp to public;

insert into auth.users (id, instance_id, aud, role, email) values
  ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@oc.test'),
  ('a5000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver@oc.test');
update public.profiles set role = 'staff', active = true where id = 'a5000000-0000-0000-0000-000000000001';
update public.profiles set role = 'driver', active = true where id = 'a5000000-0000-0000-0000-000000000002';
insert into public.products (id, name, price) values
  ('b5000000-0000-0000-0000-000000000001', 'OC Cake', 10), ('b5000000-0000-0000-0000-000000000002', 'OC Tart', 4);
insert into public.customers (id, name, phone) values ('c5000000-0000-0000-0000-000000000001', 'OC Cust', '60171110055');

-- fixtures via create_order as staff (so they go through the real path)
select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');
create temp table fx as
select
 (public.create_order($j${"customer":{"id":"c5000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":2}]}$j$::jsonb) ->> 'id')::uuid as pay_o,        -- total 20
 (public.create_order($j${"customer":{"id":"c5000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "payment":{"status":"paid","method":"cash"},"items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) ->> 'id')::uuid as paid_o, -- total 10 paid
 (public.create_order($j${"customer":{"id":"c5000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T10:00:00Z","delivery_fee":5,
   "items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":2}],
   "stops":[{"address":"1 Road","items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":2}]}]}$j$::jsonb) ->> 'id')::uuid as del_o,
 (public.create_order($j${"customer":{"id":"c5000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) ->> 'id')::uuid as edit_o;
grant all on fx to public;
reset role; select set_config('request.jwt.claims', '', true);

select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');

-- ───── record_payment ─────
select pg_temp.check('pay: zero refused', pg_temp.err($$select public.record_payment((select pay_o from fx), 0, 'cash')$$) = 'P0001:Enter an amount above zero');
select pg_temp.check('pay: method required', pg_temp.err($$select public.record_payment((select pay_o from fx), 5, null)$$) = 'P0001:Choose a payment method');
select pg_temp.check('pay: partial payment ok', pg_temp.err($$select public.record_payment((select pay_o from fx), 8, 'cash')$$) = 'ok');
select pg_temp.check('pay: partial leaves order unpaid', (select payment_status::text from public.orders where id = (select pay_o from fx)) = 'unpaid');
select pg_temp.check('pay: more than balance refused', pg_temp.err($$select public.record_payment((select pay_o from fx), 13, 'cash')$$) = 'P0001:That is more than the balance of RM 12.00');
select pg_temp.check('pay: paying the balance succeeds', pg_temp.err($$select public.record_payment((select pay_o from fx), 12, 'bank_transfer')$$) = 'ok');
select pg_temp.check('pay: ...and marks the order paid', (select payment_status::text from public.orders where id = (select pay_o from fx)) = 'paid');
select pg_temp.check('pay: two payment rows and events', (select count(*) from public.payments where order_id = (select pay_o from fx)) = 2
  and (select count(*) from public.order_events where order_id = (select pay_o from fx) and event_type = 'payment_recorded') = 2);

-- ───── cancel_order ─────
select pg_temp.check('cancel: reason required', pg_temp.err($$select public.cancel_order((select del_o from fx), '  ')$$) = 'P0001:Give a reason for cancelling');
select pg_temp.check('cancel: unpaid delivery cancels', pg_temp.err($$select public.cancel_order((select del_o from fx), 'Customer cancelled')$$) = 'ok');
select pg_temp.check('cancel: status cancelled, no refund flag',
  (select status::text || refund_needed::text from public.orders where id = (select del_o from fx)) = 'cancelledfalse');
select pg_temp.check('cancel: stops unassigned', (select count(*) from public.order_stops where order_id = (select del_o from fx) and status = 'unassigned' and driver_id is null) = 1);
select pg_temp.check('cancel: reason in history',
  (select reason from public.order_events where order_id = (select del_o from fx) and event_type = 'cancelled') = 'Customer cancelled');
select pg_temp.check('cancel: twice refused', pg_temp.err($$select public.cancel_order((select del_o from fx), 'again')$$) = 'P0001:This order can no longer be cancelled');
select pg_temp.check('cancel: cancelled order takes no payment', pg_temp.err($$select public.record_payment((select del_o from fx), 5, 'cash')$$) = 'P0001:Cancelled orders cannot take payments');
select pg_temp.check('cancel: paid order cancels', pg_temp.err($$select public.cancel_order((select paid_o from fx), 'Changed mind')$$) = 'ok');
select pg_temp.check('cancel: ...and sets refund_needed', (select refund_needed from public.orders where id = (select paid_o from fx)));
reset role; select set_config('request.jwt.claims', '', true);
select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');

-- ───── update_order ─────
reset role; select set_config('request.jwt.claims', '', true);
update public.products set price = 50 where id = 'b5000000-0000-0000-0000-000000000001';   -- price changes after the order was taken
select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');
select pg_temp.check('edit: change items and notes on a new order',
  pg_temp.err($j$select public.update_order((select edit_o from fx), '{"notes":"extra icing","items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":3},{"product_id":"b5000000-0000-0000-0000-000000000002","quantity":2}]}'::jsonb)$j$) = 'ok');
select pg_temp.check('edit: existing product keeps its old price (3x10) and new product uses current (2x4) = 38',
  (select total from public.orders where id = (select edit_o from fx)) = 38);
select pg_temp.check('edit: notes saved', (select notes from public.orders where id = (select edit_o from fx)) = 'extra icing');
select pg_temp.check('edit: history has before/after', (select (details -> 'before' ->> 'total')::numeric from public.order_events
   where order_id = (select edit_o from fx) and event_type = 'edited') = 10);
select pg_temp.check('edit: past due date refused',
  pg_temp.err($j$select public.update_order((select edit_o from fx), '{"due_at":"2020-01-01T10:00:00Z"}'::jsonb)$j$) = 'P0001:The due date and time is in the past');
select pg_temp.check('edit: empty items refused', pg_temp.err($j$select public.update_order((select edit_o from fx), '{"items":[]}'::jsonb)$j$) = 'P0001:Add at least one item');

-- a paid order whose total goes up becomes unpaid (balance due)
select pg_temp.check('edit: paid order can be edited to a bigger total', pg_temp.err($j$select public.update_order((select pay_o from fx), '{"items":[{"product_id":"b5000000-0000-0000-0000-000000000001","quantity":3}]}'::jsonb)$j$) = 'ok');
select pg_temp.check('edit: ...and goes back to unpaid', (select payment_status::text from public.orders where id = (select pay_o from fx)) = 'unpaid');

-- restricted stage
reset role; select set_config('request.jwt.claims', '', true);
update public.orders set status = 'preparing' where id = (select edit_o from fx);
select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');
select pg_temp.check('preparing: notes can change', pg_temp.err($j$select public.update_order((select edit_o from fx), '{"notes":"call on arrival"}'::jsonb)$j$) = 'ok');
select pg_temp.check('preparing: items cannot change',
  pg_temp.err($j$select public.update_order((select edit_o from fx), '{"items":[{"product_id":"b5000000-0000-0000-0000-000000000002","quantity":1}]}'::jsonb)$j$) like 'P0001:Items, date, fee%');
select pg_temp.check('preparing: total unchanged by a notes edit', (select total from public.orders where id = (select edit_o from fx)) = 38);
reset role; select set_config('request.jwt.claims', '', true);
update public.orders set status = 'completed' where id = (select edit_o from fx);
select pg_temp.as_user('a5000000-0000-0000-0000-000000000001');
select pg_temp.check('completed: cannot be edited', pg_temp.err($j$select public.update_order((select edit_o from fx), '{"notes":"x"}'::jsonb)$j$) = 'P0001:This order can no longer be edited');
select pg_temp.check('completed: still takes a payment', pg_temp.err($$select public.record_payment((select edit_o from fx), 10, 'cash')$$) = 'ok');
select pg_temp.check('completed: cannot be cancelled', pg_temp.err($$select public.cancel_order((select edit_o from fx), 'x')$$) = 'P0001:This order can no longer be cancelled');

-- ───── lock-down ─────
select pg_temp.check('lock: staff cannot update orders directly', pg_temp.dml($$update public.orders set notes = 'hack'$$) = 0);
select pg_temp.check('lock: staff cannot delete orders', pg_temp.dml($$delete from public.orders$$) = 0);
select pg_temp.check('lock: staff cannot insert payments directly', pg_temp.dml($$insert into public.payments (order_id, amount) values ((select edit_o from fx), 1)$$) = -1);
select pg_temp.check('lock: staff cannot change items directly', pg_temp.dml($$update public.order_items set quantity = 99$$) = 0);
select pg_temp.check('lock: staff cannot write events directly',
  pg_temp.dml($$insert into public.order_events (order_id, actor_id, event_type) values ((select edit_o from fx), 'a5000000-0000-0000-0000-000000000001', 'edited')$$) = -1);
reset role; select set_config('request.jwt.claims', '', true);

-- ───── driver ─────
select pg_temp.as_user('a5000000-0000-0000-0000-000000000002');
select pg_temp.check('driver: cannot record payment', pg_temp.err($$select public.record_payment((select edit_o from fx), 1, 'cash')$$) like '42501:%');
select pg_temp.check('driver: cannot cancel', pg_temp.err($$select public.cancel_order((select pay_o from fx), 'x')$$) like '42501:%');
select pg_temp.check('driver: cannot edit', pg_temp.err($j$select public.update_order((select pay_o from fx), '{}'::jsonb)$j$) like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('anon: cannot call the functions', pg_temp.err($$select public.cancel_order('d5000000-0000-0000-0000-000000000001', 'x')$$) like '42501:%');
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures from pg_temp.results;
rollback;
