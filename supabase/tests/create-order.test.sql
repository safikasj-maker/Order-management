-- Phase 1B database tests for public.create_order. One transaction, ROLLED BACK. Last SELECT reports results.
begin;

create temp table results (name text, ok boolean);
grant all on results to public;

create function pg_temp.check(n text, c boolean) returns void language sql as
$$ insert into pg_temp.results values (n, coalesce(c, false)) $$;

create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok';
exception when others then return sqlstate || ':' || sqlerrm; end $$;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- call create_order, return its result text or 'SQLSTATE:message'
create function pg_temp.co(p jsonb) returns text language plpgsql as $$
begin return public.create_order(p)::text;
exception when others then return sqlstate || ':' || sqlerrm; end $$;
grant execute on all functions in schema pg_temp to public;

insert into auth.users (id, instance_id, aud, role, email) values
  ('a2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@co.test'),
  ('a2000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'driver@co.test');
update public.profiles set role = 'staff', active = true where id = 'a2000000-0000-0000-0000-000000000001';
update public.profiles set role = 'driver', active = true where id = 'a2000000-0000-0000-0000-000000000002';

insert into public.products (id, name, price, active) values
  ('b2000000-0000-0000-0000-000000000001', 'CO Cake', 10.00, true),
  ('b2000000-0000-0000-0000-000000000002', 'CO Tart', 2.50, true),
  ('b2000000-0000-0000-0000-000000000003', 'CO Retired', 5.00, false);
insert into public.customers (id, name, phone) values
  ('c2000000-0000-0000-0000-000000000001', 'CO Existing', '60171110001'),
  ('c2000000-0000-0000-0000-000000000002', 'CO Merged', '60171110002');
update public.customers set merged_into = 'c2000000-0000-0000-0000-000000000001' where id = 'c2000000-0000-0000-0000-000000000002';

-- ───── staff: pickup order ─────
select pg_temp.as_user('a2000000-0000-0000-0000-000000000001');

create temp table r1 as select pg_temp.co($j${
  "customer": {"id": "c2000000-0000-0000-0000-000000000001"},
  "order_type": "pickup", "due_at": "2030-01-01T10:00:00Z", "delivery_fee": 0, "discount": 1,
  "items": [{"product_id": "b2000000-0000-0000-0000-000000000001", "quantity": 2},
            {"product_id": "b2000000-0000-0000-0000-000000000002", "quantity": 2},
            {"product_id": "b2000000-0000-0000-0000-000000000001", "quantity": 1}]
}$j$::jsonb) as res;
grant all on r1 to public;

select pg_temp.check('pickup: succeeds', (select res from r1) like '{%');
select pg_temp.check('pickup: total = 3x10 + 2x2.50 - 1 = 34 (duplicates aggregated)', (select (res::jsonb ->> 'total')::numeric from r1) = 34);
select pg_temp.check('pickup: one line per product', (select count(*) from public.order_items where order_id = (select (res::jsonb ->> 'id')::uuid from r1)) = 2);
select pg_temp.check('pickup: status new, unpaid, created_by = staff',
  (select status::text || payment_status::text || created_by::text from public.orders where id = (select (res::jsonb ->> 'id')::uuid from r1))
   = 'newunpaida2000000-0000-0000-0000-000000000001');
select pg_temp.check('pickup: no payment row when unpaid', (select count(*) from public.payments where order_id = (select (res::jsonb ->> 'id')::uuid from r1)) = 0);
select pg_temp.check('pickup: created event by staff',
  (select count(*) from public.order_events where order_id = (select (res::jsonb ->> 'id')::uuid from r1) and event_type = 'created' and actor_id = 'a2000000-0000-0000-0000-000000000001') = 1);

-- price snapshot
reset role; select set_config('request.jwt.claims', '', true);
update public.products set price = 99 where id = 'b2000000-0000-0000-0000-000000000001';
select pg_temp.check('snapshot: later price change does not alter the order line',
  (select unit_price from public.order_items where order_id = (select (res::jsonb ->> 'id')::uuid from r1) and product_name = 'CO Cake') = 10);
update public.products set price = 10 where id = 'b2000000-0000-0000-0000-000000000001';
select pg_temp.as_user('a2000000-0000-0000-0000-000000000001');

-- paid
select pg_temp.check('paid: needs a method',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "payment":{"status":"paid"},"items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) = 'P0001:Choose a payment method');
create temp table r2 as select pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "payment":{"status":"paid","method":"cash"},"items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) as res;
grant all on r2 to public;
select pg_temp.check('paid: payment row created for full total',
  (select amount from public.payments where order_id = (select (res::jsonb ->> 'id')::uuid from r2)) = 10);

-- validation
select pg_temp.check('inactive product refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000003","quantity":1}]}$j$::jsonb) = 'P0001:Product "CO Retired" is not available');
select pg_temp.check('no items refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z","items":[]}$j$::jsonb) = 'P0001:Add at least one item');
select pg_temp.check('quantity 0 refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":0}]}$j$::jsonb) = 'P0001:Quantities must be at least 1');
select pg_temp.check('negative total refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z","discount":50,
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) = 'P0001:The discount is larger than the order total');
select pg_temp.check('missing due date refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) = 'P0001:Set a due date and time');
select pg_temp.check('merged customer refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000002"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) = 'P0001:Customer not found');
select pg_temp.check('pickup with stops refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}],
   "stops":[{"address":"1 Road","items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}]}$j$::jsonb) = 'P0001:A pickup order cannot have delivery stops');

-- new customer
create temp table r3 as select pg_temp.co($j${"customer":{"name":"CO New","phone":"017-222 0003","address":"5 Lane"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000002","quantity":4}]}$j$::jsonb) as res;
grant all on r3 to public;
select pg_temp.check('new customer: created with normalised phone',
  (select phone from public.customers where name = 'CO New') = '60172220003');
select pg_temp.check('new customer: duplicate phone refused',
  pg_temp.co($j${"customer":{"name":"CO Dup","phone":"+60 17 2220003"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000002","quantity":1}]}$j$::jsonb) = 'P0001:A customer with this phone number already exists');

-- delivery
select pg_temp.check('delivery without stops refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}],"stops":[]}$j$::jsonb) = 'P0001:Add at least one delivery stop');
select pg_temp.check('allocation mismatch refused',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":3}],
   "stops":[{"address":"1 Road","items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]},
            {"address":"2 Road","items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}]}$j$::jsonb)
   = 'P0001:Stop quantities for "CO Cake" must add up to 3');
create temp table r4 as select pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"delivery","due_at":"2030-01-01T10:00:00Z","delivery_fee":5,
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":3}],
   "stops":[{"address":"1 Road","contact_phone":"017-333 0004","items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]},
            {"address":"2 Road","items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":2}]}]}$j$::jsonb) as res;
grant all on r4 to public;
select pg_temp.check('2-stop delivery: succeeds with total 35', (select (res::jsonb ->> 'total')::numeric from r4) = 35);
select pg_temp.check('2-stop delivery: two stops sequenced 1,2, unassigned',
  (select string_agg(seq::text || status::text, ',' order by seq) from public.order_stops where order_id = (select (res::jsonb ->> 'id')::uuid from r4)) = '1unassigned,2unassigned');
select pg_temp.check('2-stop delivery: stop quantities 1 and 2',
  (select string_agg(si.quantity::text, ',' order by s.seq) from public.stop_items si join public.order_stops s on s.id = si.stop_id
   where s.order_id = (select (res::jsonb ->> 'id')::uuid from r4)) = '1,2');
select pg_temp.check('2-stop delivery: contact phone normalised',
  (select contact_phone from public.order_stops where order_id = (select (res::jsonb ->> 'id')::uuid from r4) and seq = 1) = '60173330004');

-- direct writes are gone
select pg_temp.check('staff: direct insert into orders is refused',
  pg_temp.err($$insert into public.orders (customer_id, order_type) values ('c2000000-0000-0000-0000-000000000001', 'pickup')$$) like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);

-- driver
select pg_temp.as_user('a2000000-0000-0000-0000-000000000002');
select pg_temp.check('driver: cannot call create_order',
  pg_temp.co($j${"customer":{"id":"c2000000-0000-0000-0000-000000000001"},"order_type":"pickup","due_at":"2030-01-01T10:00:00Z",
   "items":[{"product_id":"b2000000-0000-0000-0000-000000000001","quantity":1}]}$j$::jsonb) like '42501:%');
reset role; select set_config('request.jwt.claims', '', true);

-- anon
set local role anon;
select pg_temp.check('anon: cannot call create_order', pg_temp.co('{}'::jsonb) like '42501:%');
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures
from pg_temp.results;
rollback;
