-- Phase 1A: admin data (products, users, customers).

-- Product names are unique ignoring case.
create unique index products_name_lower_key on public.products (lower(name));

-- profiles.email, so the Users screen can show it (kept in sync with auth.users).
alter table public.profiles add column email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), new.email);
  return new;
end $$;

create or replace function private.sync_profile_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;
revoke execute on function private.sync_profile_email() from public, anon, authenticated;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.sync_profile_email();

-- Protect against admin lock-out: nobody changes their own role/status, and the last active admin stays.
create or replace function private.guard_profile_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role is distinct from old.role or new.active is distinct from old.active then
    if (select auth.uid()) is not null and old.id = (select auth.uid()) then
      raise exception 'You cannot change your own role or status' using errcode = 'P0001';
    end if;
    if old.role = 'admin' and old.active and (new.role <> 'admin' or not new.active) then
      if not exists (select 1 from public.profiles where id <> old.id and role = 'admin' and active) then
        raise exception 'At least one active admin is required' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.guard_profile_update() from public, anon, authenticated;

create trigger guard_profile_update before update on public.profiles
  for each row execute function private.guard_profile_update();

-- Customers: always store the canonical phone.
create or replace function private.customers_normalize()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.phone := private.normalize_phone(new.phone);
  if new.phone is null then
    raise exception 'Enter a valid phone number' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger customers_normalize before insert or update of phone on public.customers
  for each row execute function private.customers_normalize();

-- Merge a duplicate customer into the one to keep (Admin only). Orders move; the duplicate stays as a merged stub.
create or replace function public.merge_customers(p_keep uuid, p_merge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k public.customers;
  m public.customers;
  o record;
begin
  if (select private.current_app_role()) is distinct from 'admin' then
    raise exception 'Only admins can merge customers' using errcode = '42501';
  end if;
  if p_keep = p_merge then
    raise exception 'Choose two different customers' using errcode = 'P0001';
  end if;

  select * into k from public.customers where id = p_keep for update;
  select * into m from public.customers where id = p_merge for update;
  if k.id is null or m.id is null then
    raise exception 'Customer not found' using errcode = 'P0001';
  end if;
  if k.merged_into is not null or m.merged_into is not null then
    raise exception 'One of these customers was already merged' using errcode = 'P0001';
  end if;

  for o in select id from public.orders where customer_id = m.id loop
    perform private.log_event(o.id, 'customer_merged', null, null, null,
      jsonb_build_object('from_customer', m.id, 'to_customer', k.id));
  end loop;

  update public.orders set customer_id = k.id where customer_id = m.id;
  update public.customers set merged_into = k.id where id = m.id;
  update public.customers set address = coalesce(k.address, m.address) where id = k.id;
end $$;

revoke execute on function public.merge_customers(uuid, uuid) from public, anon;
grant  execute on function public.merge_customers(uuid, uuid) to authenticated;
