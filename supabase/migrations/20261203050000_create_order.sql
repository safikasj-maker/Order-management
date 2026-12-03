-- Phase 1B: create_order. All order creation goes through this function so totals, price snapshots,
-- stop allocation and the audit event are decided by the database, never by the browser.

create or replace function public.create_order(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid        uuid := (select auth.uid());
  v_cust       jsonb := p_payload -> 'customer';
  v_customer   public.customers;
  v_type       public.order_type;
  v_due        timestamptz;
  v_fee        numeric(10,2);
  v_discount   numeric(10,2);
  v_pay_status public.payment_status;
  v_pay_method text;
  v_subtotal   numeric(12,2) := 0;
  v_total      numeric(12,2);
  v_order_id   uuid;
  v_order_no   bigint;
  v_phone      text;
  v_item       record;
  v_stop       jsonb;
  v_stop_id    uuid;
  v_stop_item  jsonb;
  v_seq        int := 0;
  v_product    public.products;
  v_order_item uuid;
  v_alloc_qty  int;
  v_cnt        int;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to create orders' using errcode = '42501';
  end if;

  -- ───── customer: existing, or create ─────
  if nullif(v_cust ->> 'id', '') is not null then
    select * into v_customer from public.customers where id = (v_cust ->> 'id')::uuid for update;
    if v_customer.id is null or v_customer.merged_into is not null then
      raise exception 'Customer not found' using errcode = 'P0001';
    end if;
    if coalesce((v_cust ->> 'update_details')::boolean, false) then
      update public.customers set
        name = coalesce(nullif(btrim(v_cust ->> 'name'), ''), name),
        phone = coalesce(nullif(v_cust ->> 'phone', ''), phone),
        address = case when v_cust ? 'address' then nullif(btrim(v_cust ->> 'address'), '') else address end,
        notes = case when v_cust ? 'notes' then nullif(btrim(v_cust ->> 'notes'), '') else notes end
      where id = v_customer.id
      returning * into v_customer;
    end if;
  else
    if nullif(btrim(v_cust ->> 'name'), '') is null then
      raise exception 'Customer name is required' using errcode = 'P0001';
    end if;
    v_phone := private.normalize_phone(v_cust ->> 'phone');
    if v_phone is null then
      raise exception 'Enter a valid phone number' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.customers where phone = v_phone and merged_into is null) then
      raise exception 'A customer with this phone number already exists' using errcode = 'P0001';
    end if;
    insert into public.customers (name, phone, address, notes)
    values (btrim(v_cust ->> 'name'), v_phone, nullif(btrim(v_cust ->> 'address'), ''), nullif(btrim(v_cust ->> 'notes'), ''))
    returning * into v_customer;
  end if;

  -- ───── order header ─────
  v_type := (p_payload ->> 'order_type')::public.order_type;
  v_due := nullif(p_payload ->> 'due_at', '')::timestamptz;
  if v_due is null then
    raise exception 'Set a due date and time' using errcode = 'P0001';
  end if;
  v_fee := coalesce(nullif(p_payload ->> 'delivery_fee', '')::numeric, 0);
  v_discount := coalesce(nullif(p_payload ->> 'discount', '')::numeric, 0);
  if v_fee < 0 or v_discount < 0 then
    raise exception 'Fee and discount cannot be negative' using errcode = 'P0001';
  end if;

  -- ───── items: aggregate by product, snapshot price and name ─────
  create temporary table if not exists pg_temp.order_lines (
    product_id uuid primary key, qty int not null, name text not null, price numeric(10,2) not null
  ) on commit drop;
  truncate pg_temp.order_lines;

  for v_item in
    select (i ->> 'product_id')::uuid as product_id, sum((i ->> 'quantity')::int) as qty
    from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) i
    group by 1
  loop
    if v_item.qty is null or v_item.qty <= 0 then
      raise exception 'Quantities must be at least 1' using errcode = 'P0001';
    end if;
    select * into v_product from public.products where id = v_item.product_id;
    if v_product.id is null or not v_product.active then
      raise exception 'Product "%" is not available', coalesce(v_product.name, 'unknown') using errcode = 'P0001';
    end if;
    insert into pg_temp.order_lines values (v_product.id, v_item.qty, v_product.name, v_product.price);
    v_subtotal := v_subtotal + v_product.price * v_item.qty;
  end loop;

  select count(*) into v_cnt from pg_temp.order_lines;
  if v_cnt = 0 then
    raise exception 'Add at least one item' using errcode = 'P0001';
  end if;

  v_total := v_subtotal + v_fee - v_discount;
  if v_total < 0 then
    raise exception 'The discount is larger than the order total' using errcode = 'P0001';
  end if;

  -- ───── payment ─────
  v_pay_status := coalesce(nullif(p_payload #>> '{payment,status}', ''), 'unpaid')::public.payment_status;
  v_pay_method := nullif(p_payload #>> '{payment,method}', '');
  if v_pay_status = 'paid' and coalesce(v_pay_method, '') not in ('cash', 'bank_transfer', 'ewallet') then
    raise exception 'Choose a payment method' using errcode = 'P0001';
  end if;

  -- ───── stops (delivery) ─────
  if v_type = 'pickup' and jsonb_array_length(coalesce(p_payload -> 'stops', '[]'::jsonb)) > 0 then
    raise exception 'A pickup order cannot have delivery stops' using errcode = 'P0001';
  end if;
  if v_type = 'delivery' and jsonb_array_length(coalesce(p_payload -> 'stops', '[]'::jsonb)) = 0 then
    raise exception 'Add at least one delivery stop' using errcode = 'P0001';
  end if;

  -- each product must be fully allocated across stops
  if v_type = 'delivery' then
    for v_item in
      select l.product_id, l.name, l.qty,
             coalesce((
               select sum((si ->> 'quantity')::int)
               from jsonb_array_elements(p_payload -> 'stops') s,
                    jsonb_array_elements(coalesce(s -> 'items', '[]'::jsonb)) si
               where (si ->> 'product_id')::uuid = l.product_id
             ), 0) as allocated
      from pg_temp.order_lines l
    loop
      if v_item.allocated <> v_item.qty then
        raise exception 'Stop quantities for "%" must add up to %', v_item.name, v_item.qty using errcode = 'P0001';
      end if;
    end loop;
    -- stops may not reference products that are not on the order
    if exists (
      select 1 from jsonb_array_elements(p_payload -> 'stops') s,
                    jsonb_array_elements(coalesce(s -> 'items', '[]'::jsonb)) si
      where not exists (select 1 from pg_temp.order_lines l where l.product_id = (si ->> 'product_id')::uuid)
    ) then
      raise exception 'A stop contains a product that is not on the order' using errcode = 'P0001';
    end if;
  end if;

  -- ───── write ─────
  insert into public.orders (customer_id, order_type, status, due_at, delivery_fee, discount, total,
                             payment_status, payment_method, notes, created_by)
  values (v_customer.id, v_type, 'new', v_due, v_fee, v_discount, v_total,
          v_pay_status, case when v_pay_status = 'paid' then v_pay_method end,
          nullif(btrim(p_payload ->> 'notes'), ''), v_uid)
  returning id, order_no into v_order_id, v_order_no;

  insert into public.order_items (order_id, product_id, product_name, unit_price, quantity)
  select v_order_id, product_id, name, price, qty from pg_temp.order_lines;

  if v_type = 'delivery' then
    for v_stop in select * from jsonb_array_elements(p_payload -> 'stops') loop
      v_seq := v_seq + 1;
      if nullif(btrim(v_stop ->> 'address'), '') is null then
        raise exception 'Each stop needs an address' using errcode = 'P0001';
      end if;
      insert into public.order_stops (order_id, seq, address, contact_name, contact_phone, slot_start, slot_end, notes)
      values (v_order_id, v_seq, btrim(v_stop ->> 'address'),
              nullif(btrim(v_stop ->> 'contact_name'), ''),
              private.normalize_phone(v_stop ->> 'contact_phone'),
              nullif(v_stop ->> 'slot_start', '')::timestamptz,
              nullif(v_stop ->> 'slot_end', '')::timestamptz,
              nullif(btrim(v_stop ->> 'notes'), ''))
      returning id into v_stop_id;

      for v_stop_item in select * from jsonb_array_elements(coalesce(v_stop -> 'items', '[]'::jsonb)) loop
        v_alloc_qty := (v_stop_item ->> 'quantity')::int;
        continue when v_alloc_qty is null or v_alloc_qty <= 0;
        select id into v_order_item from public.order_items
          where order_id = v_order_id and product_id = (v_stop_item ->> 'product_id')::uuid;
        insert into public.stop_items (stop_id, order_item_id, quantity) values (v_stop_id, v_order_item, v_alloc_qty)
        on conflict (stop_id, order_item_id) do update set quantity = public.stop_items.quantity + excluded.quantity;
      end loop;
    end loop;
  end if;

  if v_pay_status = 'paid' and v_total > 0 then
    insert into public.payments (order_id, amount, method, received_by) values (v_order_id, v_total, v_pay_method, v_uid);
  end if;

  perform private.log_event(v_order_id, 'created', null, 'new', null,
    jsonb_build_object('total', v_total, 'order_type', v_type, 'payment_status', v_pay_status));

  return jsonb_build_object('id', v_order_id, 'order_no', v_order_no, 'total', v_total);
end $$;

revoke execute on function public.create_order(jsonb) from public, anon;
grant  execute on function public.create_order(jsonb) to authenticated;

-- Orders are now created only through create_order: drop the direct insert policies.
drop policy orders_insert on public.orders;
drop policy order_items_insert on public.order_items;
drop policy order_stops_insert on public.order_stops;
drop policy stop_items_insert on public.stop_items;
