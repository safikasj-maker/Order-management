-- Phase 4B: record the customer messages staff send (or skip) from an order.
-- The message itself goes out through the "Open in WhatsApp" link, so "sent" means a staff member confirmed it.
-- Rows are written only by log_order_message; admin and staff can read them.

create table public.order_messages (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  channel    text not null default 'whatsapp_link' check (channel in ('whatsapp_link')),
  trigger    text not null check (trigger in ('confirmed', 'edited', 'ready', 'out_for_delivery', 'cancelled')),
  status     text not null check (status in ('sent', 'skipped')),
  body       text check (body is null or char_length(body) <= 2000),
  sent_by    uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check ((status = 'sent' and nullif(btrim(body), '') is not null) or (status = 'skipped' and body is null))
);
create index order_messages_order_id_idx on public.order_messages (order_id, created_at);
create index order_messages_sent_by_idx on public.order_messages (sent_by);

alter table public.order_messages enable row level security;
revoke all on public.order_messages from anon, authenticated;
grant select on public.order_messages to authenticated;
create policy order_messages_select on public.order_messages for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
-- No insert, update or delete policies or grants: everything goes through log_order_message.

create or replace function public.log_order_message(p_order_id uuid, p_trigger text, p_status text, p_body text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role := (select private.current_app_role());
  v_id uuid;
begin
  if v_role is null or v_role not in ('admin', 'staff') then
    raise exception 'You do not have permission to message customers' using errcode = '42501';
  end if;
  if p_trigger is null or p_trigger not in ('confirmed', 'edited', 'ready', 'out_for_delivery', 'cancelled') then
    raise exception 'Unknown message type';
  end if;
  if p_status is null or p_status not in ('sent', 'skipped') then
    raise exception 'Choose sent or skipped';
  end if;
  if p_status = 'sent' and nullif(btrim(p_body), '') is null then
    raise exception 'The message text is missing';
  end if;
  if p_status = 'sent' and char_length(p_body) > 2000 then
    raise exception 'The message is too long';
  end if;
  if not exists (select 1 from public.orders where id = p_order_id) then
    raise exception 'Order not found';
  end if;

  insert into public.order_messages (order_id, trigger, status, body, sent_by)
  values (p_order_id, p_trigger, p_status, case when p_status = 'sent' then btrim(p_body) end, (select auth.uid()))
  returning id into v_id;

  perform private.log_event(p_order_id, 'message_' || p_status, null, null, null, jsonb_build_object('trigger', p_trigger));
  return v_id;
end $$;

revoke execute on function public.log_order_message(uuid, text, text, text) from public, anon;
grant execute on function public.log_order_message(uuid, text, text, text) to authenticated;
