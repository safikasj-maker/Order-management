-- Phase 2A: stop state machine, driver assignment, order <-> stop linkage, lock-down, realtime.

-- Keeps the order's status in step with its stops. Never moves an order backwards.
create or replace function private.sync_order_from_stops(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_total int; v_delivered int; v_out int;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.id is null or v_order.status not in ('ready', 'out_for_delivery') then return; end if;
  select count(*), count(*) filter (where status = 'delivered'), count(*) filter (where status = 'out_for_delivery')
    into v_total, v_delivered, v_out from public.order_stops where order_id = p_order_id;
  if v_total > 0 and v_delivered = v_total then
    update public.orders set status = 'completed' where id = p_order_id;
    perform private.log_event(p_order_id, 'status_changed', v_order.status, 'completed', null, jsonb_build_object('cause', 'stops'));
  elsif v_out > 0 and v_order.status = 'ready' then
    update public.orders set status = 'out_for_delivery' where id = p_order_id;
    perform private.log_event(p_order_id, 'status_changed', 'ready', 'out_for_delivery', null, jsonb_build_object('cause', 'stops'));
  end if;
end $$;
revoke execute on function private.sync_order_from_stops(uuid) from public, anon, authenticated;

create or replace function public.change_stop_status(p_stop_id uuid, p_new public.stop_status, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.user_role := (select private.current_app_role());
  v_order_id uuid;
  v_order public.orders;
  v_stop public.order_stops;
begin
  if v_role is null or v_role not in ('admin', 'staff', 'driver') then
    raise exception 'You do not have permission to update stops' using errcode = '42501';
  end if;
  select order_id into v_order_id from public.order_stops where id = p_stop_id;
  if v_order_id is null then raise exception 'Stop not found' using errcode = 'P0001'; end if;
  select * into v_order from public.orders where id = v_order_id for update;  -- order first, then stop (same lock order everywhere)
  select * into v_stop from public.order_stops where id = p_stop_id for update;
  if v_role = 'driver' and v_stop.driver_id is distinct from v_uid then
    raise exception 'You can only update your own stops' using errcode = '42501';
  end if;
  if v_order.status = 'cancelled' then raise exception 'This order was cancelled' using errcode = 'P0001'; end if;

  if v_stop.status = 'assigned' and p_new = 'out_for_delivery' then
    if v_order.status not in ('ready', 'out_for_delivery') then
      raise exception 'The order is not ready yet' using errcode = 'P0001';
    end if;
  elsif v_stop.status = 'out_for_delivery' and p_new = 'delivered' then
    null;
  elsif v_stop.status = 'out_for_delivery' and p_new = 'failed' then
    if nullif(btrim(p_reason), '') is null then raise exception 'Give a reason the delivery failed' using errcode = 'P0001'; end if;
  else
    raise exception 'That stop status change is not allowed' using errcode = 'P0001';
  end if;

  update public.order_stops set status = p_new,
    failure_reason = case when p_new = 'failed' then btrim(p_reason) else null end,
    delivered_at = case when p_new = 'delivered' then now() else null end
  where id = p_stop_id;

  perform private.log_event(v_order_id,
    case p_new when 'out_for_delivery' then 'stop_started' when 'delivered' then 'stop_delivered' else 'stop_failed' end,
    null, null, case when p_new = 'failed' then p_reason end,
    jsonb_build_object('stop_seq', v_stop.seq, 'from', v_stop.status, 'to', p_new, 'driver_id', v_stop.driver_id));
  perform private.sync_order_from_stops(v_order_id);

  return jsonb_build_object('stop_status', p_new, 'order_status', (select status from public.orders where id = v_order_id));
end $$;

create or replace function public.assign_stop(p_stop_id uuid, p_driver_id uuid, p_override boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order_id uuid;
  v_order public.orders;
  v_stop public.order_stops;
  v_driver public.profiles;
  v_conflicts jsonb;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to assign deliveries' using errcode = '42501';
  end if;
  select order_id into v_order_id from public.order_stops where id = p_stop_id;
  if v_order_id is null then raise exception 'Stop not found' using errcode = 'P0001'; end if;
  select * into v_order from public.orders where id = v_order_id for update;
  select * into v_stop from public.order_stops where id = p_stop_id for update;
  if v_order.status in ('cancelled', 'completed') then raise exception 'This order can no longer be assigned' using errcode = 'P0001'; end if;
  if v_stop.status in ('out_for_delivery', 'delivered') then
    raise exception 'This stop has already started or been delivered' using errcode = 'P0001';
  end if;
  select * into v_driver from public.profiles where id = p_driver_id and role = 'driver' and active;
  if v_driver.id is null then raise exception 'Choose an active driver' using errcode = 'P0001'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('order_no', o.order_no, 'stop_seq', s.seq, 'slot_start', s.slot_start, 'slot_end', s.slot_end)), '[]'::jsonb)
    into v_conflicts
  from public.order_stops s join public.orders o on o.id = s.order_id
  where s.driver_id = p_driver_id and s.id <> p_stop_id and s.status in ('assigned', 'out_for_delivery')
    and o.status not in ('cancelled', 'completed')
    and v_stop.slot_start is not null and s.slot_start is not null
    and v_stop.slot_start <= coalesce(s.slot_end, s.slot_start) and s.slot_start <= coalesce(v_stop.slot_end, v_stop.slot_start);

  if jsonb_array_length(v_conflicts) > 0 and not coalesce(p_override, false) then
    return jsonb_build_object('assigned', false, 'conflict', true, 'conflicts', v_conflicts);
  end if;

  update public.order_stops set driver_id = p_driver_id, status = 'assigned', failure_reason = null where id = p_stop_id;
  perform private.log_event(v_order_id, case when v_stop.driver_id is null then 'stop_assigned' else 'stop_reassigned' end, null, null, null,
    jsonb_build_object('stop_seq', v_stop.seq, 'driver_id', p_driver_id, 'driver_name', v_driver.name,
      'previous_driver_id', v_stop.driver_id, 'override', jsonb_array_length(v_conflicts) > 0));
  return jsonb_build_object('assigned', true, 'conflict', false);
end $$;

create or replace function public.unassign_stop(p_stop_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order_id uuid;
  v_stop public.order_stops;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to assign deliveries' using errcode = '42501';
  end if;
  select order_id into v_order_id from public.order_stops where id = p_stop_id;
  if v_order_id is null then raise exception 'Stop not found' using errcode = 'P0001'; end if;
  perform 1 from public.orders where id = v_order_id for update;
  select * into v_stop from public.order_stops where id = p_stop_id for update;
  if v_stop.status not in ('assigned', 'failed') then
    raise exception 'Only a stop that has not started can be unassigned' using errcode = 'P0001';
  end if;
  update public.order_stops set driver_id = null, status = 'unassigned', failure_reason = null where id = p_stop_id;
  perform private.log_event(v_order_id, 'stop_unassigned', null, null, null,
    jsonb_build_object('stop_seq', v_stop.seq, 'previous_driver_id', v_stop.driver_id));
end $$;

-- Delivery orders that have stops are moved by the drivers; staff can still move one by hand, but must say why.
create or replace function public.change_order_status(p_order_id uuid, p_new public.order_status, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_chain public.order_status[];
  v_cur int;
  v_next int;
  v_manual boolean;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to change order status' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'Order not found' using errcode = 'P0001'; end if;

  v_chain := case v_order.order_type
    when 'pickup' then array['new','confirmed','preparing','ready','picked_up','completed']::public.order_status[]
    else array['new','confirmed','preparing','ready','out_for_delivery','completed']::public.order_status[]
  end;
  v_cur := array_position(v_chain, v_order.status);
  v_next := array_position(v_chain, p_new);

  if v_cur is null or v_order.status = 'completed' then
    raise exception 'This order can no longer change status' using errcode = 'P0001';
  end if;
  if v_next is null or v_next not in (v_cur + 1, v_cur - 1) then
    raise exception 'That status change is not allowed' using errcode = 'P0001';
  end if;
  v_manual := v_order.order_type = 'delivery' and v_next > v_cur and p_new in ('out_for_delivery', 'completed')
              and exists (select 1 from public.order_stops where order_id = p_order_id);
  if (v_next < v_cur or v_manual) and nullif(btrim(p_reason), '') is null then
    raise exception '%', case when v_manual then 'Drivers update this order. To move it by hand, give a reason'
                              else 'Give a reason for moving the order back' end using errcode = 'P0001';
  end if;

  update public.orders set status = p_new where id = p_order_id;
  perform private.log_event(p_order_id, 'status_changed', v_order.status, p_new,
    case when v_next < v_cur or v_manual then p_reason end,
    case when v_manual then jsonb_build_object('cause', 'manual_override') end);
end $$;

revoke execute on function public.change_stop_status(uuid, public.stop_status, text) from public, anon;
revoke execute on function public.assign_stop(uuid, uuid, boolean) from public, anon;
revoke execute on function public.unassign_stop(uuid) from public, anon;
grant execute on function public.change_stop_status(uuid, public.stop_status, text) to authenticated;
grant execute on function public.assign_stop(uuid, uuid, boolean) to authenticated;
grant execute on function public.unassign_stop(uuid) to authenticated;

-- Stops change only through the functions above. Reads stay RLS-only.
drop policy order_stops_update_staff on public.order_stops;
drop policy order_stops_update_driver on public.order_stops;

-- Realtime (RLS still decides who receives which row).
alter publication supabase_realtime add table public.order_stops;
alter publication supabase_realtime add table public.orders;
