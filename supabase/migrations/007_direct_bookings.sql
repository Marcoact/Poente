-- ==========================================================================
-- POENTE — Migration 007: Direct Booking Engine (Airbnb / Booking Style)
-- Security & Concurrency:
--   * Public availability projection table `property_availability` (NO PII, NO calendar_entries exposure)
--   * Server-side price calculation (client CANNOT tamper with totals)
--   * Advisory transaction lock per property (prevents double-booking race conditions)
--   * Auto-blocks dates on booking & auto-releases dates on cancellation
--   * Header-gated guest lookup (`x-booking-code` + `x-booking-email`) — 0 SECURITY DEFINER in public
--   * Rate-limited (3/hr per email, 20/hr global for anon)
-- ==========================================================================

-- 1. Public-safe availability projection (only property_id + unavailable_date)
create table if not exists public.property_availability (
  property_id bigint not null references public.properties (id) on delete cascade,
  unavailable_date date not null,
  primary key (property_id, unavailable_date)
);

revoke all on public.property_availability from public, anon, authenticated;
grant select on public.property_availability to anon, authenticated;

alter table public.property_availability enable row level security;

drop policy if exists property_availability_select_anon on public.property_availability;
create policy property_availability_select_anon on public.property_availability
  for select to anon
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and p.is_published = true
    )
  );

drop policy if exists property_availability_select_auth on public.property_availability;
create policy property_availability_select_auth on public.property_availability
  for select to authenticated
  using (
    (select private.is_team_member())
    or exists (
      select 1 from public.properties p
      where p.id = property_id and p.is_published = true
    )
  );

-- Keep property_availability synced with calendar_entries
create or replace function private.sync_property_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.property_availability
    where property_id = old.property_id and unavailable_date = old.entry_date;
    return old;
  elsif tg_op = 'UPDATE' then
    if old.property_id <> new.property_id or old.entry_date <> new.entry_date then
      delete from public.property_availability
      where property_id = old.property_id and unavailable_date = old.entry_date;
    end if;
    insert into public.property_availability (property_id, unavailable_date)
    values (new.property_id, new.entry_date)
    on conflict do nothing;
    return new;
  else
    insert into public.property_availability (property_id, unavailable_date)
    values (new.property_id, new.entry_date)
    on conflict do nothing;
    return new;
  end if;
end;
$$;

revoke execute on function private.sync_property_availability() from public, anon, authenticated;

drop trigger if exists calendar_sync_availability_trg on public.calendar_entries;
create trigger calendar_sync_availability_trg
  after insert or update or delete on public.calendar_entries
  for each row execute function private.sync_property_availability();

-- Backfill existing calendar_entries into property_availability
insert into public.property_availability (property_id, unavailable_date)
select property_id, entry_date from public.calendar_entries
on conflict do nothing;

-- 2. Direct Bookings table
create table if not exists public.bookings (
  id bigint generated always as identity primary key,
  booking_code text not null unique check (booking_code ~ '^PNT-[A-Z0-9]{6}$'),
  property_id bigint not null references public.properties (id) on delete cascade,
  guest_name text not null check (char_length(trim(guest_name)) between 2 and 120),
  guest_email text not null check (guest_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  guest_phone text not null check (char_length(trim(guest_phone)) between 6 and 40),
  check_in date not null,
  check_out date not null,
  nights integer not null default 1 check (nights between 1 and 90),
  guests_count integer not null check (guests_count between 1 and 40),
  nightly_rate_eur numeric(10, 2) not null default 0 check (nightly_rate_eur >= 0),
  subtotal_eur numeric(10, 2) not null default 0 check (subtotal_eur >= 0),
  cleaning_fee_eur numeric(10, 2) not null default 0 check (cleaning_fee_eur >= 0),
  tourist_tax_eur numeric(10, 2) not null default 0 check (tourist_tax_eur >= 0),
  total_eur numeric(10, 2) not null default 0 check (total_eur >= 0),
  special_requests text check (special_requests is null or char_length(special_requests) <= 1500),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'deposit_paid', 'paid', 'refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_dates_valid_chk check (check_out > check_in)
);

create index if not exists bookings_property_dates_idx on public.bookings (property_id, check_in, check_out);
create index if not exists bookings_status_created_idx on public.bookings (status, created_at desc);
create index if not exists bookings_email_created_idx on public.bookings (lower(guest_email), created_at desc);

drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function private.set_updated_at();

-- 3. Atomic server-side validation, pricing, lock & calendar sync triggers
create or replace function private.prepare_and_lock_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prop record;
  v_is_team boolean;
  v_email_count integer;
  v_global_count integer;
  v_conflict integer;
  v_nights integer;
  v_clean numeric(10, 2);
begin
  v_is_team := (select private.is_team_member()) or (current_user = 'postgres');

  -- Per-property advisory lock to prevent concurrent double-booking
  perform pg_advisory_xact_lock(771000 + new.property_id);

  select id, name, typology, max_guests, nightly_rate_eur, is_published
  into v_prop
  from public.properties
  where id = new.property_id;

  if not found then
    raise exception 'Moradia não encontrada' using errcode = 'P0001';
  end if;

  if not v_is_team and not v_prop.is_published then
    raise exception 'Moradia indisponível para reserva pública' using errcode = 'P0001';
  end if;

  v_nights := (new.check_out - new.check_in);
  if v_nights < 2 or v_nights > 60 then
    raise exception 'A estadia deve ter entre 2 e 60 noites' using errcode = 'P0001';
  end if;

  if not v_is_team and new.check_in < current_date then
    raise exception 'A data de check-in não pode ser no passado' using errcode = 'P0001';
  end if;

  if new.guests_count > v_prop.max_guests then
    raise exception 'Número de hóspedes excede a capacidade máxima da moradia (%)' , v_prop.max_guests using errcode = 'P0001';
  end if;

  -- Rate limiting for public bookings
  if not v_is_team then
    select count(*) into v_email_count
    from public.bookings b
    where lower(b.guest_email) = lower(new.guest_email)
      and b.created_at >= now() - interval '1 hour';
    if v_email_count >= 3 then
      raise exception 'Limite temporário de reservas atingido para este e-mail' using errcode = 'P0001';
    end if;

    select count(*) into v_global_count
    from public.bookings b
    where b.created_at >= now() - interval '1 hour';
    if v_global_count >= 20 then
      raise exception 'Serviço temporariamente ocupado, tente novamente em breve' using errcode = 'P0001';
    end if;
  end if;

  -- Check overlap with existing calendar entries (excluding cancelled bookings)
  if new.status <> 'cancelled' then
    select count(*) into v_conflict
    from public.calendar_entries ce
    where ce.property_id = new.property_id
      and ce.entry_date >= new.check_in
      and ce.entry_date < new.check_out;

    if v_conflict > 0 then
      raise exception 'Algumas das datas selecionadas já não estão disponíveis' using errcode = 'P0001';
    end if;
  end if;

  -- Generate safe booking code if not provided cleanly
  if new.booking_code is null or new.booking_code !~ '^PNT-[A-Z0-9]{6}$' then
    new.booking_code := 'PNT-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  end if;

  -- Authoritative server-side pricing (Almada tourist tax: 2 EUR/guest/night up to 7 nights)
  v_clean := case v_prop.typology
    when 't2' then 95.00
    when 't3' then 120.00
    when 't4' then 150.00
    else 185.00
  end;

  new.nights := v_nights;
  new.nightly_rate_eur := v_prop.nightly_rate_eur;
  new.subtotal_eur := round(v_prop.nightly_rate_eur * v_nights, 2);
  new.cleaning_fee_eur := v_clean;
  new.tourist_tax_eur := round(2.00 * new.guests_count * least(v_nights, 7), 2);
  new.total_eur := new.subtotal_eur + new.cleaning_fee_eur + new.tourist_tax_eur;

  if not v_is_team then
    new.status := 'pending';
    new.payment_status := 'unpaid';
  end if;

  return new;
end;
$$;

create or replace function private.sync_booking_to_calendar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'cancelled' then
      v_day := new.check_in;
      while v_day < new.check_out loop
        insert into public.calendar_entries (property_id, entry_date, entry_type, nightly_gross_eur, notes)
        values (new.property_id, v_day, 'booked', new.nightly_rate_eur, 'Reserva ' || new.booking_code || ' · ' || new.guest_name)
        on conflict (property_id, entry_date) do nothing;
        v_day := v_day + 1;
      end loop;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if old.status <> 'cancelled' and new.status = 'cancelled' then
      delete from public.calendar_entries
      where property_id = new.property_id
        and entry_date >= new.check_in
        and entry_date < new.check_out
        and notes like 'Reserva ' || new.booking_code || '%';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    delete from public.calendar_entries
    where property_id = old.property_id
      and entry_date >= old.check_in
      and entry_date < old.check_out
      and notes like 'Reserva ' || old.booking_code || '%';
    return old;
  end if;
  return null;
end;
$$;

revoke execute on function private.prepare_and_lock_booking() from public, anon, authenticated;
revoke execute on function private.sync_booking_to_calendar() from public, anon, authenticated;

drop trigger if exists bookings_before_insert_trg on public.bookings;
create trigger bookings_before_insert_trg
  before insert on public.bookings
  for each row execute function private.prepare_and_lock_booking();

drop trigger if exists bookings_after_change_trg on public.bookings;
create trigger bookings_after_change_trg
  after insert or update or delete on public.bookings
  for each row execute function private.sync_booking_to_calendar();

-- 4. Least-privilege grants & strict RLS on public.bookings
revoke all on public.bookings from public, anon, authenticated;
grant select, insert on public.bookings to anon;
grant select, insert, update, delete on public.bookings to authenticated;
grant usage, select on sequence public.bookings_id_seq to anon, authenticated;

alter table public.bookings enable row level security;

drop policy if exists bookings_insert_anon on public.bookings;
create policy bookings_insert_anon on public.bookings
  for insert to anon
  with check (status = 'pending' and payment_status = 'unpaid');

drop policy if exists bookings_select_anon on public.bookings;
create policy bookings_select_anon on public.bookings
  for select to anon
  using (
    booking_code = upper(coalesce((select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-booking-code'), ''))
    and lower(guest_email) = lower(coalesce((select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-booking-email'), ''))
  );

drop policy if exists bookings_select_auth on public.bookings;
create policy bookings_select_auth on public.bookings
  for select to authenticated
  using (
    (select private.is_team_member())
    or (select private.is_property_owner(property_id))
    or (
      booking_code = upper(coalesce((select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-booking-code'), ''))
      and lower(guest_email) = lower(coalesce((select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-booking-email'), ''))
    )
  );

drop policy if exists bookings_insert_auth on public.bookings;
create policy bookings_insert_auth on public.bookings
  for insert to authenticated
  with check (
    (select private.is_team_member())
    or (status = 'pending' and payment_status = 'unpaid')
  );

drop policy if exists bookings_update_team on public.bookings;
create policy bookings_update_team on public.bookings
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

drop policy if exists bookings_delete_team on public.bookings;
create policy bookings_delete_team on public.bookings
  for delete to authenticated
  using ((select private.is_team_member()));

-- 5. Seed realistic dummy test bookings (non-overlapping future dates)
insert into public.bookings (
  booking_code, property_id, guest_name, guest_email, guest_phone,
  check_in, check_out, guests_count, special_requests, status, payment_status
)
select
  v.code, p.id, v.gname, v.gemail, v.gphone,
  current_date + v.start_off, current_date + v.end_off, v.guests, v.req, v.st, v.pay
from (
  values
    ('PNT-DEMO01', 'villa-pinhal',    'Sofia Almeida',  'sofia.almeida@example.pt',  '+351 966 205 419', 18, 22, 6, 'Berço de viagem para bebé e check-in às 16h.', 'confirmed', 'paid'),
    ('PNT-DEMO02', 'casa-luz',        'Lucas Bernard',  'lucas.bernard@example.fr',  '+33 6 51 89 20 14', 20, 25, 4, 'Interesse em aula de surf na Fonte da Telha.', 'pending', 'unpaid'),
    ('PNT-DEMO03', 'aroeira-fairway', 'Thomas Weber',   'thomas.weber@example.de',   '+49 170 913 4412', 16, 21, 6, 'Marcação de 2 tee times no campo Aroeira Pines.', 'confirmed', 'deposit_paid'),
    ('PNT-DEMO04', 'casa-arribas',    'Marta Ribeiro',  'marta.ribeiro@example.pt',  '+351 917 441 802', 24, 28, 5, 'Chegada prevista às 17h30; cabaz local por favor.', 'pending', 'unpaid')
) as v(code, slug, gname, gemail, gphone, start_off, end_off, guests, req, st, pay)
join public.properties p on p.slug = v.slug
on conflict (booking_code) do nothing;
