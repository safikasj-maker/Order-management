-- Phase 5C: admin backup download, a note of when it was last done, and a record of app errors.

-- Everything in one statement, so the parts always agree with each other.
create or replace function public.export_all()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'format', 'order-backup', 'version', 1, 'created_at', now(),
    'tables', jsonb_build_object(
      'profiles',          (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.profiles t),
      'customers',         (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.customers t),
      'products',          (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.products t),
      'orders',            (select coalesce(jsonb_agg(to_jsonb(t) order by t.order_no), '[]') from public.orders t),
      'order_items',       (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.order_items t),
      'order_stops',       (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.order_stops t),
      'stop_items',        (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.stop_items t),
      'payments',          (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.payments t),
      'order_events',      (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.order_events t),
      'order_messages',    (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.order_messages t),
      'business_settings', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.business_settings t))));
end $$;
revoke execute on function public.export_all() from public, anon;
grant execute on function public.export_all() to authenticated;

create table public.backup_log (
  id         uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index backup_log_created_at_idx on public.backup_log (created_at desc);
alter table public.backup_log enable row level security;
revoke all on public.backup_log from anon, authenticated;
grant select, insert on public.backup_log to authenticated;
create policy backup_log_select on public.backup_log for select to authenticated
  using ((select private.current_app_role()) = 'admin');
create policy backup_log_insert on public.backup_log for insert to authenticated
  with check ((select private.current_app_role()) = 'admin' and created_by = (select auth.uid()));

create table public.client_errors (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
  message    text not null check (char_length(message) <= 500),
  stack      text check (char_length(stack) <= 2000),
  path       text check (char_length(path) <= 200),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
create index client_errors_created_at_idx on public.client_errors (created_at desc);
create index client_errors_user_id_idx on public.client_errors (user_id);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;
grant select on public.client_errors to authenticated;
create policy client_errors_select on public.client_errors for select to authenticated
  using ((select private.current_app_role()) = 'admin');

-- Any active user may record a crash, at most 20 an hour each. Records are kept for 30 days.
create or replace function public.log_client_error(p_message text, p_stack text default null, p_path text default null, p_user_agent text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if (select private.current_app_role()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if nullif(btrim(p_message), '') is null then return; end if;
  if (select count(*) from public.client_errors where user_id = v_uid and created_at > now() - interval '1 hour') >= 20 then return; end if;
  delete from public.client_errors where created_at < now() - interval '30 days';
  insert into public.client_errors (user_id, message, stack, path, user_agent)
  values (v_uid, left(p_message, 500), left(p_stack, 2000), left(p_path, 200), left(p_user_agent, 300));
end $$;
revoke execute on function public.log_client_error(text, text, text, text) from public, anon;
grant execute on function public.log_client_error(text, text, text, text) to authenticated;
