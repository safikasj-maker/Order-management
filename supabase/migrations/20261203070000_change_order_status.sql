-- Phase 1C: change_order_status. Forward one step at a time; going back one step needs a reason; cancel is separate (1D).
create or replace function public.change_order_status(p_order_id uuid, p_new public.order_status, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_chain public.order_status[];
  v_cur int;
  v_next int;
begin
  if (select private.current_app_role()) not in ('admin', 'staff') then
    raise exception 'You do not have permission to change order status' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found' using errcode = 'P0001';
  end if;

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
  if v_next < v_cur and nullif(btrim(p_reason), '') is null then
    raise exception 'Give a reason for moving the order back' using errcode = 'P0001';
  end if;

  update public.orders set status = p_new where id = p_order_id;
  perform private.log_event(p_order_id, 'status_changed', v_order.status, p_new,
    case when v_next < v_cur then p_reason end, null);
end $$;

revoke execute on function public.change_order_status(uuid, public.order_status, text) from public, anon;
grant  execute on function public.change_order_status(uuid, public.order_status, text) to authenticated;
