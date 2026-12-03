-- Schema v1 (Phase 0, task 0.3)
-- RLS is enabled on every table with NO policies (default deny). Policies arrive in task 0.5.

-- ───────────── Enums ─────────────
create type public.user_role      as enum ('admin', 'staff', 'driver');
create type public.order_type     as enum ('pickup', 'delivery');
create type public.order_status   as enum ('new', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'picked_up', 'completed', 'cancelled');
create type public.stop_status    as enum ('unassigned', 'assigned', 'out_for_delivery', 'delivered', 'failed');
create type public.payment_status as enum ('unpaid', 'paid');

-- ───────────── Private helpers (schema not exposed via the API) ─────────────
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ───────────── profiles ─────────────
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null default '',
  role       public.user_role not null default 'driver',   -- least privilege; admin sets the real role
  active     boolean not null default false,               -- inactive until an admin activates/invites
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Role / active-status lookups for RLS policies (SECURITY DEFINER avoids policy recursion on profiles)
create or replace function private.current_app_role()
returns public.user_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid()) and active
$$;

create or replace function private.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and active)
$$;

revoke execute on function private.current_app_role(), private.is_active_user() from public, anon;
grant  execute on function private.current_app_role(), private.is_active_user() to authenticated;

-- New auth user → profile row (never trusts client-supplied metadata for role/active)
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''));
  return new;
end $$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ───────────── customers ─────────────
create table public.customers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null,                      -- canonical form (digits only / E.164), normalised by the app
  address    text,
  notes      text,
  merged_into uuid references public.customers (id),  -- set when a duplicate is merged away
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_phone_canonical check (phone ~ '^\+?[0-9]{5,20}$')
);
create unique index customers_phone_key on public.customers (phone) where merged_into is null;
create index customers_merged_into_idx on public.customers (merged_into) where merged_into is not null;

-- ───────────── products ─────────────
create table public.products (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  price      numeric(10,2) not null check (price >= 0),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────── orders ─────────────
create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  order_no       bigint generated always as identity unique,
  customer_id    uuid not null references public.customers (id),
  order_type     public.order_type not null,
  status         public.order_status not null default 'new',
  due_at         timestamptz,                    -- pickup time, or overall due time for delivery orders
  delivery_fee   numeric(10,2) not null default 0 check (delivery_fee >= 0),
  discount       numeric(10,2) not null default 0 check (discount >= 0),
  total          numeric(10,2) not null default 0,   -- source of truth is computed server-side (Phase 1B)
  payment_status public.payment_status not null default 'unpaid',
  payment_method text,                           -- values undecided; free text for now
  refund_needed  boolean not null default false,
  notes          text,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index orders_customer_id_idx on public.orders (customer_id);
create index orders_created_by_idx  on public.orders (created_by);
create index orders_due_at_idx      on public.orders (due_at);
create index orders_status_idx      on public.orders (status);

-- ───────────── order_items (price snapshot) ─────────────
create table public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  product_id   uuid not null references public.products (id),
  product_name text not null,                    -- snapshot
  unit_price   numeric(10,2) not null check (unit_price >= 0),  -- snapshot
  quantity     integer not null check (quantity > 0),
  line_total   numeric(12,2) generated always as (unit_price * quantity) stored,
  created_at   timestamptz not null default now()
);
create index order_items_order_id_idx   on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);

-- ───────────── order_stops / stop_items ─────────────
create table public.order_stops (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  seq           integer not null default 1,
  address       text not null,
  contact_name  text,
  contact_phone text,
  slot_start    timestamptz,
  slot_end      timestamptz,
  driver_id     uuid references public.profiles (id),
  status        public.stop_status not null default 'unassigned',
  failure_reason text,
  delivered_at  timestamptz,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint order_stops_slot_order check (slot_end is null or slot_start is null or slot_end >= slot_start)
);
create index order_stops_order_id_idx  on public.order_stops (order_id);
create index order_stops_driver_id_idx on public.order_stops (driver_id) where driver_id is not null;
create index order_stops_slot_start_idx on public.order_stops (slot_start);

create table public.stop_items (
  id            uuid primary key default gen_random_uuid(),
  stop_id       uuid not null references public.order_stops (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete cascade,
  quantity      integer not null check (quantity > 0),
  unique (stop_id, order_item_id)
);
create index stop_items_order_item_id_idx on public.stop_items (order_item_id);

-- ───────────── payments ─────────────
create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id) on delete cascade,
  stop_id     uuid references public.order_stops (id),
  amount      numeric(10,2) not null check (amount > 0),
  method      text,
  received_by uuid references public.profiles (id),
  received_at timestamptz not null default now(),
  note        text
);
create index payments_order_id_idx    on public.payments (order_id);
create index payments_stop_id_idx     on public.payments (stop_id) where stop_id is not null;
create index payments_received_by_idx on public.payments (received_by);

-- ───────────── order_events (audit log) ─────────────
create table public.order_events (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id) on delete cascade,
  actor_id    uuid references public.profiles (id),
  event_type  text not null,                     -- e.g. created, status_changed, edited, payment, cancelled
  from_status public.order_status,
  to_status   public.order_status,
  reason      text,
  details     jsonb,
  created_at  timestamptz not null default now()
);
create index order_events_order_id_idx on public.order_events (order_id, created_at);
create index order_events_actor_id_idx on public.order_events (actor_id);

-- ───────────── updated_at triggers ─────────────
create trigger set_updated_at before update on public.profiles    for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.customers   for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.products    for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.orders      for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.order_stops for each row execute function private.set_updated_at();

-- ───────────── RLS: enable everywhere, default deny; anon gets nothing ─────────────
alter table public.profiles     enable row level security;
alter table public.customers    enable row level security;
alter table public.products     enable row level security;
alter table public.orders       enable row level security;
alter table public.order_items  enable row level security;
alter table public.order_stops  enable row level security;
alter table public.stop_items   enable row level security;
alter table public.payments     enable row level security;
alter table public.order_events enable row level security;

revoke all on all tables in schema public from anon;
