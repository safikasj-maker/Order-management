-- Phase 1.0 foundations: phone normalisation and the audit-log helper.

-- Canonical phone: digits only, with country code. Mirrors src/lib/format.ts normalizePhone();
-- both are tested against the same vectors. Malaysia (+60) is the default country.
create or replace function private.normalize_phone(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '\D', '', 'g');
  if d = '' then return null; end if;
  if btrim(p) like '+%' then
    null;                          -- international as typed
  elsif d like '00%' then
    d := substr(d, 3);             -- 00 international prefix
  elsif d like '0%' then
    d := '60' || substr(d, 2);     -- local number: 0 -> country code
  elsif d like '60%' then
    null;                          -- already has the country code
  else
    d := '60' || d;                -- treat as local without the leading 0
  end if;
  if length(d) < 8 or length(d) > 15 then return null; end if;
  return d;
end $$;

revoke execute on function private.normalize_phone(text) from public, anon;
grant  execute on function private.normalize_phone(text) to authenticated;

-- Append an audit event for an order. Called only from other SECURITY DEFINER functions (the order RPCs),
-- never directly by clients, so actor_id is always the real caller and cannot be forged.
create or replace function private.log_event(
  p_order_id uuid,
  p_type text,
  p_from public.order_status default null,
  p_to public.order_status default null,
  p_reason text default null,
  p_details jsonb default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_events (order_id, actor_id, event_type, from_status, to_status, reason, details)
  values (p_order_id, (select auth.uid()), p_type, p_from, p_to, nullif(btrim(p_reason), ''), p_details);
end $$;

revoke execute on function private.log_event(uuid, text, public.order_status, public.order_status, text, jsonb)
  from public, anon, authenticated;
