-- ==========================================================================
-- POENTE — Migration 001: Hardened Initial Schema & Row Level Security
-- Target: PostgreSQL 17 / Supabase
-- Security model:
--   * Private unexposed schema `private` for SECURITY DEFINER helpers
--   * RLS enabled on every table in `public`
--   * Least-privilege GRANTs for `anon` and `authenticated`
--   * No `user_metadata` checks, no deprecated `auth.role()`
--   * Explicit SELECT / INSERT / UPDATE (USING + WITH CHECK) / DELETE policies
--   * One permissive policy per role/command to keep policies fast & clean
-- ==========================================================================

-- 1. Private schema for internal helper functions (never exposed by Data API)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- 2. Trigger helper for updated_at
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;

-- 3. Core Tables
create table public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  role text not null default 'staff' check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);

create table public.clients (
  id bigint generated always as identity primary key,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  client_type text not null check (client_type in ('owner', 'guest')),
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or char_length(phone) <= 40),
  nif text check (nif is null or char_length(nif) <= 25),
  preferred_language text not null default 'pt' check (preferred_language in ('pt', 'en', 'fr', 'es')),
  plan text not null default 'none' check (plan in ('homecare', 'full', 'mid', 'none')),
  status text not null default 'active' check (status in ('lead', 'active', 'inactive')),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.properties (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  owner_client_id bigint references public.clients (id) on delete set null,
  name text not null check (char_length(trim(name)) between 2 and 120),
  zone text not null check (zone in ('aroeira', 'marisol', 'caparica', 'fonte_telha')),
  location_label_pt text not null,
  location_label_en text not null,
  typology text not null default 't3' check (typology in ('t2', 't3', 't4', 't5')),
  bedrooms integer not null check (bedrooms > 0 and bedrooms <= 20),
  max_guests integer not null check (max_guests > 0 and max_guests <= 40),
  nightly_rate_eur numeric(10, 2) not null check (nightly_rate_eur >= 0),
  has_pool boolean not null default false,
  has_garden boolean not null default false,
  al_license_number text check (al_license_number is null or char_length(al_license_number) <= 60),
  image_url text not null default 'assets/images/villa-aroeira.svg',
  description_pt text not null,
  description_en text not null,
  amenities_pt text[] not null default '{}',
  amenities_en text[] not null default '{}',
  is_published boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inquiries (
  id bigint generated always as identity primary key,
  inquiry_type text not null check (inquiry_type in ('owner', 'guest')),
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or char_length(phone) <= 40),
  zone text check (zone is null or char_length(zone) <= 40),
  typology text check (typology is null or char_length(typology) <= 20),
  plan_interest text check (plan_interest is null or char_length(plan_interest) <= 40),
  al_status text check (al_status is null or char_length(al_status) <= 40),
  preferred_dates text check (preferred_dates is null or char_length(preferred_dates) <= 120),
  guests_count text check (guests_count is null or char_length(guests_count) <= 20),
  property_interest text check (property_interest is null or char_length(property_interest) <= 140),
  simulator_summary text check (simulator_summary is null or char_length(simulator_summary) <= 400),
  message text check (message is null or char_length(message) <= 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'visit_scheduled', 'converted', 'archived')),
  converted_client_id bigint references public.clients (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.calendar_entries (
  id bigint generated always as identity primary key,
  property_id bigint not null references public.properties (id) on delete cascade,
  guest_client_id bigint references public.clients (id) on delete set null,
  entry_date date not null,
  entry_type text not null check (entry_type in ('booked', 'owner', 'clean')),
  nightly_gross_eur numeric(10, 2) not null default 0 check (nightly_gross_eur >= 0),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  unique (property_id, entry_date)
);

create table public.inspections (
  id bigint generated always as identity primary key,
  property_id bigint not null references public.properties (id) on delete cascade,
  inspection_date date not null default current_date,
  title text not null check (char_length(trim(title)) between 2 and 140),
  description text not null check (char_length(description) <= 2000),
  status text not null default 'ok' check (status in ('ok', 'done', 'progress')),
  cost_eur numeric(10, 2) not null default 0 check (cost_eur >= 0),
  photos_count integer not null default 0 check (photos_count >= 0 and photos_count <= 500),
  created_at timestamptz not null default now()
);

-- 4. Indexes (all foreign keys + common filters + RLS lookup columns)
create index clients_type_status_idx on public.clients (client_type, status);
create index clients_email_lower_idx on public.clients (lower(email));

create index properties_owner_client_id_idx on public.properties (owner_client_id);
create index properties_zone_published_idx on public.properties (zone, is_published);

create index inquiries_status_created_idx on public.inquiries (status, created_at desc);
create index inquiries_converted_client_id_idx on public.inquiries (converted_client_id);

create index calendar_entries_property_date_idx on public.calendar_entries (property_id, entry_date);
create index calendar_entries_guest_client_id_idx on public.calendar_entries (guest_client_id);

create index inspections_property_date_idx on public.inspections (property_id, inspection_date desc);

-- 5. updated_at Triggers
create trigger clients_set_updated_at
  before update on public.clients
  for each row execute function private.set_updated_at();

create trigger properties_set_updated_at
  before update on public.properties
  for each row execute function private.set_updated_at();

-- 6. Private SECURITY DEFINER RLS helper functions
create or replace function private.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members tm
    where tm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_property_owner(p_property_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.properties p
    join public.clients c on c.id = p.owner_client_id
    where p.id = p_property_id
      and c.auth_user_id = (select auth.uid())
  );
$$;

revoke execute on function private.is_team_member() from public, anon;
revoke execute on function private.is_property_owner(bigint) from public, anon;
grant execute on function private.is_team_member() to authenticated;
grant execute on function private.is_property_owner(bigint) to authenticated;

-- 7. Least-privilege table grants
revoke all on public.team_members from public, anon, authenticated;
revoke all on public.clients from public, anon, authenticated;
revoke all on public.properties from public, anon, authenticated;
revoke all on public.inquiries from public, anon, authenticated;
revoke all on public.calendar_entries from public, anon, authenticated;
revoke all on public.inspections from public, anon, authenticated;

grant usage on schema public to anon, authenticated;

-- anon: ONLY read published properties and insert new inquiries (write-only)
grant select on public.properties to anon;
grant insert on public.inquiries to anon;

-- authenticated: subject to strict RLS policies below
grant select on public.team_members to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.inquiries to authenticated;
grant select, insert, update, delete on public.calendar_entries to authenticated;
grant select, insert, update, delete on public.inspections to authenticated;

grant usage, select on all sequences in schema public to anon, authenticated;

-- 8. Enable Row Level Security on every table
alter table public.team_members enable row level security;
alter table public.clients enable row level security;
alter table public.properties enable row level security;
alter table public.inquiries enable row level security;
alter table public.calendar_entries enable row level security;
alter table public.inspections enable row level security;

-- 9. RLS Policies

-- team_members: users can only inspect their own membership row (no client writes)
create policy team_members_select_self on public.team_members
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- clients: team manages all; owners can only view their own client row
create policy clients_select_auth on public.clients
  for select to authenticated
  using (
    (select auth.uid()) = auth_user_id
    or (select private.is_team_member())
  );

create policy clients_insert_team on public.clients
  for insert to authenticated
  with check ((select private.is_team_member()));

create policy clients_update_team on public.clients
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

create policy clients_delete_team on public.clients
  for delete to authenticated
  using ((select private.is_team_member()));

-- properties: anon sees only published; authenticated sees published, owned, or all (team)
create policy properties_select_anon on public.properties
  for select to anon
  using (is_published = true);

create policy properties_select_auth on public.properties
  for select to authenticated
  using (
    is_published = true
    or (select private.is_team_member())
    or (select private.is_property_owner(id))
  );

create policy properties_insert_team on public.properties
  for insert to authenticated
  with check ((select private.is_team_member()));

create policy properties_update_team on public.properties
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

create policy properties_delete_team on public.properties
  for delete to authenticated
  using ((select private.is_team_member()));

-- inquiries: anon can ONLY submit new leads (no SELECT); team manages all
create policy inquiries_insert_anon on public.inquiries
  for insert to anon
  with check (status = 'new' and converted_client_id is null);

create policy inquiries_insert_auth on public.inquiries
  for insert to authenticated
  with check (
    (status = 'new' and converted_client_id is null)
    or (select private.is_team_member())
  );

create policy inquiries_select_team on public.inquiries
  for select to authenticated
  using ((select private.is_team_member()));

create policy inquiries_update_team on public.inquiries
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

create policy inquiries_delete_team on public.inquiries
  for delete to authenticated
  using ((select private.is_team_member()));

-- calendar_entries: team manages all; owners view their villa & toggle 'owner' blocks only
create policy calendar_select_auth on public.calendar_entries
  for select to authenticated
  using (
    (select private.is_team_member())
    or (select private.is_property_owner(property_id))
  );

create policy calendar_insert_auth on public.calendar_entries
  for insert to authenticated
  with check (
    (select private.is_team_member())
    or (
      (select private.is_property_owner(property_id))
      and entry_type = 'owner'
      and nightly_gross_eur = 0
      and guest_client_id is null
    )
  );

create policy calendar_update_team on public.calendar_entries
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

create policy calendar_delete_auth on public.calendar_entries
  for delete to authenticated
  using (
    (select private.is_team_member())
    or (
      (select private.is_property_owner(property_id))
      and entry_type = 'owner'
    )
  );

-- inspections: team manages all; owners can only view inspections of their villas
create policy inspections_select_auth on public.inspections
  for select to authenticated
  using (
    (select private.is_team_member())
    or (select private.is_property_owner(property_id))
  );

create policy inspections_insert_team on public.inspections
  for insert to authenticated
  with check ((select private.is_team_member()));

create policy inspections_update_team on public.inspections
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

create policy inspections_delete_team on public.inspections
  for delete to authenticated
  using ((select private.is_team_member()));
