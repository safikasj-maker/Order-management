-- Phase 1D: record_payment, cancel_order, update_order, and lock-down of direct writes on order tables.

create or replace function public.record_payment(p_order_id uuid, p_amount numeric, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_paid numeric(12,2);
  v_new_paid numeric(12,2);
  v_status public.payment_status;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to record payments' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'Order not found' using errcode = 'P0001'; end if;
  if v_order.status = 'cancelled' then raise exception 'Cancelled orders cannot take payments' using errcode = 'P0001'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount above zero' using errcode = 'P0001'; end if;
  if coalesce(p_method, '') not in ('cash', 'bank_transfer', 'ewallet') then
    raise exception 'Choose a payment method' using errcode = 'P0001';
  end if;
  select coalesce(sum(amount), 0) into v_paid from public.payments where order_id = p_order_id;
  if v_paid + p_amount > v_order.total then
    raise exception 'That is more than the balance of RM %', to_char(v_order.total - v_paid, 'FM999999990.00') using errcode = 'P0001';
  end if;
  insert into public.payments (order_id, amount, method, received_by) values (p_order_id, round(p_amount, 2), p_method, (select auth.uid()));
  v_new_paid := v_paid + round(p_amount, 2);
  v_status := case when v_new_paid >= v_order.total then 'paid' else 'unpaid' end;
  update public.orders set payment_status = v_status,
    payment_method = case when v_status = 'paid' then p_method else payment_method end
  where id = p_order_id;
  perform private.log_event(p_order_id, 'payment_recorded', null, null, null,
    jsonb_build_object('amount', round(p_amount, 2), 'method', p_method, 'paid_total', v_new_paid, 'balance', v_order.total - v_new_paid));
  return jsonb_build_object('paid', v_new_paid, 'balance', v_order.total - v_new_paid, 'payment_status', v_status);
end $$;

create or replace function public.cancel_order(p_order_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_paid numeric(12,2);
  v_stops int;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to cancel orders' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Give a reason for cancelling' using errcode = 'P0001'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'Order not found' using errcode = 'P0001'; end if;
  if v_order.status in ('completed', 'cancelled') then
    raise exception 'This order can no longer be cancelled' using errcode = 'P0001';
  end if;
  select coalesce(sum(amount), 0) into v_paid from public.payments where order_id = p_order_id;
  update public.orders set status = 'cancelled', refund_needed = (v_paid > 0) where id = p_order_id;
  update public.order_stops set status = 'unassigned', driver_id = null
    where order_id = p_order_id and status in ('assigned', 'out_for_delivery', 'unassigned');
  get diagnostics v_stops = row_count;
  perform private.log_event(p_order_id, 'cancelled', v_order.status, 'cancelled', p_reason,
    jsonb_build_object('refund_needed', v_paid > 0, 'paid_total', v_paid, 'stops_unassigned', v_stops));
end $$;

create or replace function public.update_order(p_order_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_full boolean;
  v_due timestamptz;
  v_fee numeric(10,2);
  v_discount numeric(10,2);
  v_subtotal numeric(12,2) := 0;
  v_total numeric(12,2);
  v_notes text;
  v_paid numeric(12,2);
  v_pay_status public.payment_status;
  v_item record;
  v_old public.order_items;
  v_product public.products;
  v_stop jsonb;
  v_stop_id uuid;
  v_stop_item jsonb;
  v_seq int := 0;
  v_order_item uuid;
  v_alloc_qty int;
  v_cnt int;
  v_before jsonb;
  v_after jsonb;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to edit orders' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'Order not found' using errcode = 'P0001'; end if;
  if v_order.status not in ('new', 'confirmed', 'preparing', 'ready') then
    raise exception 'This order can no longer be edited' using errcode = 'P0001';
  end if;
  v_full := v_order.status in ('new', 'confirmed');
  if not v_full and (p_payload ? 'items' or p_payload ? 'due_at' or p_payload ? 'delivery_fee' or p_payload ? 'discount') then
    raise exception 'Items, date, fee and discount can no longer be changed at this stage' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object('total', v_order.total, 'due_at', v_order.due_at, 'delivery_fee', v_order.delivery_fee,
    'discount', v_order.discount, 'notes', v_order.notes,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', product_name, 'qty', quantity) order by created_at), '[]'::jsonb)
              from public.order_items where order_id = p_order_id),
    'stops', (select count(*) from public.order_stops where order_id = p_order_id));

  create temporary table if not exists pg_temp.order_lines (
    product_id uuid primary key, qty int not null, name text not null, price numeric(10,2) not null
  ) on commit drop;
  truncate pg_temp.order_lines;

  v_due := v_order.due_at; v_fee := v_order.delivery_fee; v_discount := v_order.discount; v_total := v_order.total;
  v_notes := case when p_payload ? 'notes' then nullif(btrim(p_payload ->> 'notes'), '') else v_order.notes end;

  if v_full then
    if p_payload ? 'due_at' then
      v_due := nullif(p_payload ->> 'due_at', '')::timestamptz;
      if v_due is null then raise exception 'Set a due date and time' using errcode = 'P0001'; end if;
      if v_due is distinct from v_order.due_at and v_due < now() - interval '5 minutes' then
        raise exception 'The due date and time is in the past' using errcode = 'P0001';
      end if;
    end if;
    if p_payload ? 'delivery_fee' then v_fee := coalesce(nullif(p_payload ->> 'delivery_fee', '')::numeric, 0); end if;
    if p_payload ? 'discount' then v_discount := coalesce(nullif(p_payload ->> 'discount', '')::numeric, 0); end if;
    if v_order.order_type = 'pickup' then v_fee := 0; end if;
    if v_fee < 0 or v_discount < 0 then raise exception 'Fee and discount cannot be negative' using errcode = 'P0001'; end if;

    for v_item in
      select (i ->> 'product_id')::uuid as product_id, sum((i ->> 'quantity')::int) as qty
      from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) i group by 1
    loop
      if v_item.qty is null or v_item.qty <= 0 then raise exception 'Quantities must be at least 1' using errcode = 'P0001'; end if;
      select * into v_old from public.order_items where order_id = p_order_id and product_id = v_item.product_id limit 1;
      if v_old.id is not null then
        -- product already on the order: keep the price it was taken at
        insert into pg_temp.order_lines values (v_old.product_id, v_item.qty, v_old.product_name, v_old.unit_price);
        v_subtotal := v_subtotal + v_old.unit_price * v_item.qty;
      else
        select * into v_product from public.products where id = v_item.product_id;
        if v_product.id is null or not v_product.active then
          raise exception 'Product "%" is not available', coalesce(v_product.name, 'unknown') using errcode = 'P0001';
        end if;
        insert into pg_temp.order_lines values (v_product.id, v_item.qty, v_product.name, v_product.price);
        v_subtotal := v_subtotal + v_product.price * v_item.qty;
      end if;
    end loop;
    select count(*) into v_cnt from pg_temp.order_lines;
    if v_cnt = 0 then raise exception 'Add at least one item' using errcode = 'P0001'; end if;
    v_total := v_subtotal + v_fee - v_discount;
    if v_total < 0 then raise exception 'The discount is larger than the order total' using errcode = 'P0001'; end if;
  else
    insert into pg_temp.order_lines select product_id, sum(quantity)::int, min(product_name), min(unit_price)
      from public.order_items where order_id = p_order_id group by product_id;
  end if;

  -- stops
  if v_order.order_type = 'pickup' and jsonb_array_length(coalesce(p_payload -> 'stops', '[]'::jsonb)) > 0 then
    raise exception 'A pickup order cannot have delivery stops' using errcode = 'P0001';
  end if;
  if v_order.order_type = 'delivery' then
    if jsonb_array_length(coalesce(p_payload -> 'stops', '[]'::jsonb)) = 0 then
      raise exception 'Add at least one delivery stop' using errcode = 'P0001';
    end if;
    for v_item in
      select l.name, l.qty,
             coalesce((select sum((si ->> 'quantity')::int)
                       from jsonb_array_elements(p_payload -> 'stops') s, jsonb_array_elements(coalesce(s -> 'items', '[]'::jsonb)) si
                       where (si ->> 'product_id')::uuid = l.product_id), 0) as allocated
      from pg_temp.order_lines l
    loop
      if v_item.allocated <> v_item.qty then
        raise exception 'Stop quantities for "%" must add up to %', v_item.name, v_item.qty using errcode = 'P0001';
      end if;
    end loop;
    if exists (select 1 from jsonb_array_elements(p_payload -> 'stops') s, jsonb_array_elements(coalesce(s -> 'items', '[]'::jsonb)) si
               where not exists (select 1 from pg_temp.order_lines l where l.product_id = (si ->> 'product_id')::uuid)) then
      raise exception 'A stop contains a product that is not on the order' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.order_stops where order_id = p_order_id and status not in ('unassigned', 'assigned')) then
      raise exception 'Stops that are already out for delivery cannot be edited' using errcode = 'P0001';
    end if;
  end if;

  -- write
  delete from public.stop_items where stop_id in (select id from public.order_stops where order_id = p_order_id);
  delete from public.order_stops where order_id = p_order_id;
  if v_full then
    delete from public.order_items where order_id = p_order_id;
    insert into public.order_items (order_id, product_id, product_name, unit_price, quantity)
      select p_order_id, product_id, name, price, qty from pg_temp.order_lines;
  end if;

  if v_order.order_type = 'delivery' then
    for v_stop in select * from jsonb_array_elements(p_payload -> 'stops') loop
      v_seq := v_seq + 1;
      if nullif(btrim(v_stop ->> 'address'), '') is null then raise exception 'Each stop needs an address' using errcode = 'P0001'; end if;
      insert into public.order_stops (order_id, seq, address, contact_name, contact_phone, slot_start, slot_end, notes)
      values (p_order_id, v_seq, btrim(v_stop ->> 'address'), nullif(btrim(v_stop ->> 'contact_name'), ''),
              private.normalize_phone(v_stop ->> 'contact_phone'),
              nullif(v_stop ->> 'slot_start', '')::timestamptz, nullif(v_stop ->> 'slot_end', '')::timestamptz,
              nullif(btrim(v_stop ->> 'notes'), ''))
      returning id into v_stop_id;
      for v_stop_item in select * from jsonb_array_elements(coalesce(v_stop -> 'items', '[]'::jsonb)) loop
        v_alloc_qty := (v_stop_item ->> 'quantity')::int;
        continue when v_alloc_qty is null or v_alloc_qty <= 0;
        select id into v_order_item from public.order_items where order_id = p_order_id and product_id = (v_stop_item ->> 'product_id')::uuid;
        insert into public.stop_items (stop_id, order_item_id, quantity) values (v_stop_id, v_order_item, v_alloc_qty)
        on conflict (stop_id, order_item_id) do update set quantity = public.stop_items.quantity + excluded.quantity;
      end loop;
    end loop;
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.payments where order_id = p_order_id;
  v_pay_status := case when v_paid >= v_total and (v_paid > 0 or v_order.payment_status = 'paid') then 'paid' else 'unpaid' end;

  update public.orders set due_at = v_due, delivery_fee = v_fee, discount = v_discount, total = v_total, notes = v_notes,
    payment_status = v_pay_status,
    payment_method = case when v_pay_status = 'paid' then payment_method else null end
  where id = p_order_id;

  v_after := jsonb_build_object('total', v_total, 'due_at', v_due, 'delivery_fee', v_fee, 'discount', v_discount, 'notes', v_notes,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', product_name, 'qty', quantity) order by created_at), '[]'::jsonb)
              from public.order_items where order_id = p_order_id),
    'stops', (select count(*) from public.order_stops where order_id = p_order_id));
  perform private.log_event(p_order_id, 'edited', null, null, null, jsonb_build_object('before', v_before, 'after', v_after));

  return jsonb_build_object('id', p_order_id, 'order_no', v_order.order_no, 'total', v_total);
end $$;

revoke execute on function public.record_payment(uuid, numeric, text) from public, anon;
revoke execute on function public.cancel_order(uuid, text) from public, anon;
revoke execute on function public.update_order(uuid, jsonb) from public, anon;
grant execute on function public.record_payment(uuid, numeric, text) to authenticated;
grant execute on function public.cancel_order(uuid, text) to authenticated;
grant execute on function public.update_order(uuid, jsonb) to authenticated;

-- Lock down: order data now changes only through the functions above (and create_order / change_order_status).
-- Kept on purpose: driver stop updates and staff stop updates (driver assignment) for Phase 2.
drop policy orders_update on public.orders;
drop policy orders_delete on public.orders;
drop policy order_items_update on public.order_items;
drop policy order_items_delete on public.order_items;
drop policy order_stops_delete on public.order_stops;
drop policy stop_items_update on public.stop_items;
drop policy stop_items_delete on public.stop_items;
drop policy payments_insert on public.payments;
drop policy payments_update on public.payments;
drop policy payments_delete on public.payments;
drop policy order_events_insert on public.order_events;
