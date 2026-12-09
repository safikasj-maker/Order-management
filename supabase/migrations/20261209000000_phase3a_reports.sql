-- Phase 3A: admin-only report functions.
-- A sale counts on the ORDER DATE (created_at, Malaysia time); every order that is not cancelled counts.
-- SECURITY INVOKER: row-level security still applies, and each function also refuses non-admins
-- (staff can read orders for their daily work, but not these reports).

create index if not exists orders_created_at_idx on public.orders (created_at);

create or replace function private.require_admin()
returns void language plpgsql stable set search_path = '' as $$
begin
  if (select private.current_app_role()) is distinct from 'admin'::public.user_role then
    raise exception 'Only an admin can see reports' using errcode = '42501';
  end if;
end $$;

-- Instant at which a Malaysian calendar day starts. NULL stays NULL (open-ended range).
create or replace function private.day_start(p_day date)
returns timestamptz language sql stable set search_path = '' as $$
  select p_day::timestamp at time zone 'Asia/Kuala_Lumpur'
$$;

revoke execute on function private.require_admin(), private.day_start(date) from public, anon;
grant execute on function private.require_admin(), private.day_start(date) to authenticated;

-- One row per day / week (Monday) / month in the range, including empty ones (for the chart).
create or replace function public.report_sales(p_from date, p_to date, p_bucket text default 'day')
returns table (period date, orders bigint, sales numeric, collected numeric, outstanding numeric)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Choose a valid date range';
  end if;
  if p_bucket is null or p_bucket not in ('day', 'week', 'month') then
    raise exception 'Group by day, week or month';
  end if;
  if p_to - p_from > 1830 then
    raise exception 'Choose a range of 5 years or less';
  end if;

  return query
  with o as (
    select date_trunc(p_bucket, o.created_at at time zone 'Asia/Kuala_Lumpur')::date as period,
           o.total, coalesce(p.paid, 0) as paid
    from public.orders o
    left join lateral (select sum(amount) as paid from public.payments where order_id = o.id) p on true
    where o.status <> 'cancelled'
      and o.created_at >= private.day_start(p_from)
      and o.created_at < private.day_start(p_to + 1)
  ), periods as (
    select g::date as period
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) g
  )
  select periods.period,
         count(o.period),
         coalesce(sum(o.total), 0),
         coalesce(sum(o.paid), 0),
         coalesce(sum(greatest(o.total - o.paid, 0)), 0)
  from periods
  left join o on o.period = periods.period
  group by periods.period
  order by periods.period;
end $$;

-- Quantity and item value at the price saved on the order (delivery fee and discount are not split).
create or replace function public.report_best_sellers(p_from date, p_to date)
returns table (product_id uuid, product_name text, quantity bigint, item_value numeric)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Choose a valid date range';
  end if;

  return query
  select i.product_id,
         (array_agg(i.product_name order by o.created_at desc))[1],
         sum(i.quantity)::bigint,
         sum(i.line_total)
  from public.orders o
  join public.order_items i on i.order_id = o.id
  where o.status <> 'cancelled'
    and o.created_at >= private.day_start(p_from)
    and o.created_at < private.day_start(p_to + 1)
  group by i.product_id
  order by 3 desc, 4 desc, 2;
end $$;

-- Customers who ordered in the range. Repeat = 2 or more orders ever (not cancelled).
create or replace function public.report_customers(p_from date, p_to date)
returns table (customer_id uuid, name text, phone text, orders bigint, spend numeric,
               all_time_orders bigint, is_repeat boolean, last_order date)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Choose a valid date range';
  end if;

  return query
  with r as (
    select o.customer_id, count(*) as orders, sum(o.total) as spend
    from public.orders o
    where o.status <> 'cancelled'
      and o.created_at >= private.day_start(p_from)
      and o.created_at < private.day_start(p_to + 1)
    group by o.customer_id
  )
  select c.id, c.name, c.phone, r.orders, r.spend, a.n, a.n >= 2,
         (a.last_at at time zone 'Asia/Kuala_Lumpur')::date
  from r
  join public.customers c on c.id = r.customer_id
  cross join lateral (
    select count(*) as n, max(o.created_at) as last_at
    from public.orders o where o.customer_id = r.customer_id and o.status <> 'cancelled'
  ) a
  order by r.spend desc, c.name;
end $$;

-- Not cancelled, balance above zero. Both dates optional. Oldest first.
create or replace function public.report_unpaid(p_from date default null, p_to date default null)
returns table (order_id uuid, order_no bigint, customer_name text, customer_phone text, order_date date,
               status public.order_status, total numeric, paid numeric, balance numeric, age_days integer)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();

  return query
  select o.id, o.order_no, c.name, c.phone,
         (o.created_at at time zone 'Asia/Kuala_Lumpur')::date,
         o.status, o.total, coalesce(p.paid, 0), o.total - coalesce(p.paid, 0),
         (now() at time zone 'Asia/Kuala_Lumpur')::date - (o.created_at at time zone 'Asia/Kuala_Lumpur')::date
  from public.orders o
  join public.customers c on c.id = o.customer_id
  left join lateral (select sum(amount) as paid from public.payments where order_id = o.id) p on true
  where o.status <> 'cancelled'
    and o.total - coalesce(p.paid, 0) > 0
    and (p_from is null or o.created_at >= private.day_start(p_from))
    and (p_to is null or o.created_at < private.day_start(p_to + 1))
  order by o.created_at, o.order_no;
end $$;

create or replace function public.report_dashboard()
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  perform private.require_admin();

  return jsonb_build_object(
    'today', v_today,
    'due_today', (select count(*) from public.orders
                  where status <> 'cancelled'
                    and due_at >= private.day_start(v_today) and due_at < private.day_start(v_today + 1)),
    'orders_today', (select count(*) from public.orders
                     where status <> 'cancelled'
                       and created_at >= private.day_start(v_today) and created_at < private.day_start(v_today + 1)),
    'sales_today', (select coalesce(sum(total), 0) from public.orders
                    where status <> 'cancelled'
                      and created_at >= private.day_start(v_today) and created_at < private.day_start(v_today + 1)),
    'unpaid_count', (select count(*) from public.report_unpaid()),
    'unpaid_amount', (select coalesce(sum(balance), 0) from public.report_unpaid()),
    'failed_stops', (select count(*) from public.order_stops s
                     join public.orders o on o.id = s.order_id
                     where s.status = 'failed' and o.status <> 'cancelled')
  );
end $$;

revoke execute on function public.report_sales(date, date, text), public.report_best_sellers(date, date),
  public.report_customers(date, date), public.report_unpaid(date, date), public.report_dashboard() from public, anon;
grant execute on function public.report_sales(date, date, text), public.report_best_sellers(date, date),
  public.report_customers(date, date), public.report_unpaid(date, date), public.report_dashboard() to authenticated;
