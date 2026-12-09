-- Phase 3A report tests. One transaction, ROLLED BACK. Fixtures live in 2001 so real data cannot disturb them,
-- and use negative order numbers so the real order numbering is not consumed.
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
select ('a9000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u' || n || '@rp.test'
from generate_series(1, 4) n;
update public.profiles set role = 'admin', active = true where id = 'a9000000-0000-0000-0000-000000000001';
update public.profiles set role = 'staff', active = true where id = 'a9000000-0000-0000-0000-000000000002';
update public.profiles set role = 'driver', active = true where id = 'a9000000-0000-0000-0000-000000000003';
update public.profiles set role = 'admin', active = false where id = 'a9000000-0000-0000-0000-000000000004';

-- dashboard figures before any fixture, to compare differences
select pg_temp.as_user('a9000000-0000-0000-0000-000000000001');
create temp table before as select public.report_dashboard() as d;
grant all on before to public;
reset role;

insert into public.products (id, name, price) values
  ('b9000000-0000-0000-0000-000000000001', 'RP Cake', 10), ('b9000000-0000-0000-0000-000000000002', 'RP Bun', 5);
insert into public.customers (id, name, phone) values
  ('c9000000-0000-0000-0000-000000000001', 'RP Xavier', '60170000901'),
  ('c9000000-0000-0000-0000-000000000002', 'RP Yan', '60170000902'),
  ('c9000000-0000-0000-0000-000000000003', 'RP Zed', '60170000903'),
  ('c9000000-0000-0000-0000-000000000004', 'RP Wen', '60170000904');

-- A is 4 Mar 23:59:59 and B is 5 Mar 00:00 Malaysia time (a Sunday / Monday boundary).
insert into public.orders (id, order_no, customer_id, order_type, status, total, delivery_fee, created_at, due_at) overriding system value values
  ('d9000000-0000-0000-0000-00000000000a', -1, 'c9000000-0000-0000-0000-000000000001', 'pickup', 'new',       25, 5, '2001-03-04T15:59:59Z', null),
  ('d9000000-0000-0000-0000-00000000000b', -2, 'c9000000-0000-0000-0000-000000000001', 'pickup', 'ready',     30, 0, '2001-03-04T16:00:00Z', null),
  ('d9000000-0000-0000-0000-00000000000c', -3, 'c9000000-0000-0000-0000-000000000002', 'pickup', 'completed', 40, 0, '2001-03-10T04:00:00Z', null),
  ('d9000000-0000-0000-0000-00000000000d', -4, 'c9000000-0000-0000-0000-000000000002', 'pickup', 'cancelled', 100, 0, '2001-03-10T05:00:00Z', null),
  ('d9000000-0000-0000-0000-00000000000e', -5, 'c9000000-0000-0000-0000-000000000002', 'pickup', 'new',       7,  0, '2001-04-02T04:00:00Z', null),
  ('d9000000-0000-0000-0000-00000000000f', -6, 'c9000000-0000-0000-0000-000000000003', 'pickup', 'new',       3,  0, '2001-04-03T04:00:00Z', null);
insert into public.order_items (order_id, product_id, product_name, unit_price, quantity) values
  ('d9000000-0000-0000-0000-00000000000a', 'b9000000-0000-0000-0000-000000000001', 'RP Cake', 10, 2),
  ('d9000000-0000-0000-0000-00000000000b', 'b9000000-0000-0000-0000-000000000001', 'RP Cake', 10, 1),
  ('d9000000-0000-0000-0000-00000000000b', 'b9000000-0000-0000-0000-000000000002', 'RP Bun', 5, 4),
  ('d9000000-0000-0000-0000-00000000000c', 'b9000000-0000-0000-0000-000000000002', 'RP Bun', 5, 8),
  ('d9000000-0000-0000-0000-00000000000d', 'b9000000-0000-0000-0000-000000000001', 'RP Cake', 10, 10),
  ('d9000000-0000-0000-0000-00000000000e', 'b9000000-0000-0000-0000-000000000001', 'RP Cake renamed', 7, 1);
insert into public.payments (order_id, amount, method) values
  ('d9000000-0000-0000-0000-00000000000a', 25, 'cash'),
  ('d9000000-0000-0000-0000-00000000000b', 4, 'cash'),
  ('d9000000-0000-0000-0000-00000000000b', 6, 'ewallet'),
  ('d9000000-0000-0000-0000-00000000000d', 100, 'cash'),
  ('d9000000-0000-0000-0000-00000000000e', 7, 'cash'),
  ('d9000000-0000-0000-0000-00000000000f', 3, 'cash');

-- G: entered and due now, unpaid, with a failed stop. H: cancelled today.
insert into public.orders (id, order_no, customer_id, order_type, status, total, due_at) overriding system value values
  ('d9000000-0000-0000-0000-000000000010', -7, 'c9000000-0000-0000-0000-000000000004', 'delivery', 'out_for_delivery', 50, now()),
  ('d9000000-0000-0000-0000-000000000011', -8, 'c9000000-0000-0000-0000-000000000004', 'delivery', 'cancelled', 999, now());
insert into public.order_stops (order_id, seq, address, status, failure_reason) values
  ('d9000000-0000-0000-0000-000000000010', 1, 'RP Road', 'failed', 'Customer not home'),
  ('d9000000-0000-0000-0000-000000000011', 1, 'RP Road', 'failed', 'Customer not home');

select pg_temp.as_user('a9000000-0000-0000-0000-000000000001');

-- ───── sales ─────
select pg_temp.check('sales: midnight splits the days in Malaysia time',
  (select string_agg(concat_ws(',', period, orders, sales::int, collected::int, outstanding::int), ' | ' order by period)
   from public.report_sales('2001-03-04', '2001-03-05')) = '2001-03-04,1,25,25,0 | 2001-03-05,1,30,10,20');
select pg_temp.check('sales: empty days are included, cancelled excluded',
  (select concat_ws(',', count(*), sum(orders), sum(sales)::int, sum(collected)::int, sum(outstanding)::int)
   from public.report_sales('2001-03-01', '2001-03-10')) = '10,3,95,35,60');
select pg_temp.check('sales: weeks start on Monday',
  (select string_agg(concat_ws(',', period, sales::int), ' | ' order by period)
   from public.report_sales('2001-03-01', '2001-03-11', 'week')) = '2001-02-26,25 | 2001-03-05,70');
select pg_temp.check('sales: by month',
  (select string_agg(concat_ws(',', period, orders, sales::int), ' | ' order by period)
   from public.report_sales('2001-03-01', '2001-04-30', 'month')) = '2001-03-01,3,95 | 2001-04-01,2,10');
select pg_temp.check('sales: a partial month counts only days in the range',
  (select sum(sales) from public.report_sales('2001-03-05', '2001-03-09', 'month')) = 30);
select pg_temp.check('sales: reversed range refused', pg_temp.rj($$select count(*)::text from public.report_sales('2001-03-05', '2001-03-01')$$) = 'P0001:Choose a valid date range');
select pg_temp.check('sales: unknown grouping refused', pg_temp.rj($$select count(*)::text from public.report_sales('2001-03-01', '2001-03-05', 'year')$$) = 'P0001:Group by day, week or month');
select pg_temp.check('sales: huge range refused', pg_temp.rj($$select count(*)::text from public.report_sales('1900-01-01', '2001-03-05')$$) like 'P0001:%5 years%');

-- ───── best sellers ─────
select pg_temp.check('best: quantity order and saved prices',
  (select string_agg(concat_ws(',', product_name, quantity, item_value::int), ' | ')
   from public.report_best_sellers('2001-03-01', '2001-03-31')) = 'RP Bun,12,60 | RP Cake,3,30');
select pg_temp.check('best: one row per product, latest name, old price kept',
  (select concat_ws(',', product_name, quantity, item_value::int) from public.report_best_sellers('2001-03-01', '2001-04-30')
   where product_id = 'b9000000-0000-0000-0000-000000000001') = 'RP Cake renamed,4,37');

-- ───── customers ─────
select pg_temp.check('customers: spend, repeat and last order',
  (select string_agg(concat_ws(',', name, orders, spend::int, all_time_orders, is_repeat, last_order), ' | ')
   from public.report_customers('2001-03-01', '2001-03-31')) = 'RP Xavier,2,55,2,t,2001-03-05 | RP Yan,1,40,2,t,2001-04-02');
select pg_temp.check('customers: a single order is not a repeat buyer',
  (select is_repeat from public.report_customers('2001-04-03', '2001-04-03') where name = 'RP Zed') is false);

-- ───── unpaid ─────
select pg_temp.check('unpaid: balances after part payment, oldest first',
  (select string_agg(concat_ws(',', order_no, total::int, paid::int, balance::int, order_date), ' | ')
   from public.report_unpaid('2001-03-01', '2001-03-31')) = '-2,30,10,20,2001-03-05 | -3,40,0,40,2001-03-10');
select pg_temp.check('unpaid: age in days from the order date',
  (select age_days from public.report_unpaid('2001-03-05', '2001-03-05'))
  = (now() at time zone 'Asia/Kuala_Lumpur')::date - date '2001-03-05');

-- ───── dashboard (differences from before the fixtures) ─────
create temp table after as select public.report_dashboard() as d;
create function pg_temp.diff(k text) returns numeric language sql as $$ select (a.d ->> k)::numeric - (b.d ->> k)::numeric from pg_temp.after a, pg_temp.before b $$;
select pg_temp.check('dashboard: due today', pg_temp.diff('due_today') = 1);
select pg_temp.check('dashboard: orders and sales entered today', pg_temp.diff('orders_today') = 1 and pg_temp.diff('sales_today') = 50);
select pg_temp.check('dashboard: unpaid count and amount', pg_temp.diff('unpaid_count') = 3 and pg_temp.diff('unpaid_amount') = 110);
select pg_temp.check('dashboard: failed stops skip cancelled orders', pg_temp.diff('failed_stops') = 1);

-- ───── who may call ─────
create temp table calls (q text);
insert into calls values
  ($$select count(*)::text from public.report_sales('2001-03-01', '2001-03-05')$$),
  ($$select count(*)::text from public.report_best_sellers('2001-03-01', '2001-03-05')$$),
  ($$select count(*)::text from public.report_customers('2001-03-01', '2001-03-05')$$),
  ($$select count(*)::text from public.report_unpaid()$$),
  ($$select public.report_dashboard()::text$$);
grant all on calls to public;
reset role;
select pg_temp.as_user('a9000000-0000-0000-0000-000000000002');
select pg_temp.check('staff: every report refused', (select bool_and(pg_temp.rj(q) like '42501:Only an admin%') from calls));
reset role;
select pg_temp.as_user('a9000000-0000-0000-0000-000000000003');
select pg_temp.check('driver: every report refused', (select bool_and(pg_temp.rj(q) like '42501:Only an admin%') from calls));
reset role;
select pg_temp.as_user('a9000000-0000-0000-0000-000000000004');
select pg_temp.check('deactivated admin: every report refused', (select bool_and(pg_temp.rj(q) like '42501:Only an admin%') from calls));
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('signed out: every report refused', (select bool_and(pg_temp.rj(q) like '42501:%') from calls));
reset role;

-- ───── timing with 10,000 extra orders (spread over 2002, 3 items each, half paid) ─────
insert into public.orders (id, order_no, customer_id, order_type, status, total, created_at) overriding system value
select md5('rp-order-' || n)::uuid, -1000 - n, 'c9000000-0000-0000-0000-000000000001', 'pickup', 'completed', 30,
       timestamptz '2002-01-01 04:00Z' + (n % 365) * interval '1 day'
from generate_series(1, 10000) n;
insert into public.order_items (order_id, product_id, product_name, unit_price, quantity)
select md5('rp-order-' || n)::uuid, 'b9000000-0000-0000-0000-000000000001', 'RP Cake', 10, 1
from generate_series(1, 10000) n, generate_series(1, 3);
insert into public.payments (order_id, amount, method)
select md5('rp-order-' || n)::uuid, 30, 'cash' from generate_series(2, 10000, 2) n;

create temp table timing (report text, ms numeric);
grant all on timing to public;
create function pg_temp.time_it(label text, q text) returns void language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
  execute q;
  insert into pg_temp.timing values (label, round((extract(epoch from clock_timestamp() - t0) * 1000)::numeric, 0));
end $$;
grant execute on function pg_temp.time_it(text, text) to public;

select pg_temp.as_user('a9000000-0000-0000-0000-000000000001');
select pg_temp.time_it('sales', $$select * from public.report_sales('2002-01-01', '2002-12-31', 'month')$$);
select pg_temp.time_it('best sellers', $$select * from public.report_best_sellers('2002-01-01', '2002-12-31')$$);
select pg_temp.time_it('customers', $$select * from public.report_customers('2002-01-01', '2002-12-31')$$);
select pg_temp.time_it('unpaid', $$select * from public.report_unpaid()$$);
select pg_temp.time_it('dashboard', $$select public.report_dashboard()$$);
select pg_temp.check('timing: totals right at volume',
  (select concat_ws(',', sum(orders), sum(sales)::int, sum(outstanding)::int) from public.report_sales('2002-01-01', '2002-12-31', 'month')) = '10000,300000,150000');
select pg_temp.check('timing: every report under 3 seconds', (select max(ms) < 3000 from timing));
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures,
       (select string_agg(report || ' ' || ms || ' ms', ', ') from pg_temp.timing) as timing
from pg_temp.results;
rollback;
