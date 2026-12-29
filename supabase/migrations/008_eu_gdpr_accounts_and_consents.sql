-- ==========================================================================
-- POENTE — Migration 008: EU / Portuguese Legal & GDPR Account Compliance
-- Covers:
--   * Regulation (EU) 2016/679 (GDPR / RGPD) & Lei n.º 58/2019 (Portugal)
--   * Art. 7(1) Accountability: hashed immutable consent audit log (`legal_consents`)
--   * Art. 7(4) Granular unbundled optional marketing consent (`marketing_opt_in`)
--   * Art. 8 / Legal contractual capacity: 18+ age verification enforcement (`age_confirmed`)
--   * Art. 15 & 20 Access & Portability: authenticated RLS read of own profile, consents & bookings
--   * Art. 16 & 7(3) Rectification & Consent Withdrawal: protected self-update on `clients`
--   * Art. 17 & 17(3)(b) Right to Erasure + Tax Retention: `account_deletion_requests` trigger
--   * Zero SECURITY DEFINER functions in `public` schema
-- ==========================================================================

-- 1. GDPR Consent & Linking Columns
alter table public.clients
  add column if not exists terms_version text not null default '2026.1' check (char_length(terms_version) between 1 and 20),
  add column if not exists privacy_accepted_at timestamptz,
  add column if not exists age_confirmed boolean not null default false,
  add column if not exists marketing_opt_in boolean not null default false,
  add column if not exists marketing_updated_at timestamptz;

alter table public.inquiries
  add column if not exists terms_version text not null default '2026.1' check (char_length(terms_version) between 1 and 20),
  add column if not exists privacy_accepted boolean not null default false,
  add column if not exists marketing_opt_in boolean not null default false;

alter table public.bookings
  add column if not exists guest_auth_user_id uuid references auth.users (id) on delete set null,
  add column if not exists terms_version text not null default '2026.1' check (char_length(terms_version) between 1 and 20),
  add column if not exists privacy_accepted boolean not null default false,
  add column if not exists age_confirmed boolean not null default false,
  add column if not exists marketing_opt_in boolean not null default false;

create index if not exists bookings_guest_auth_user_id_idx on public.bookings (guest_auth_user_id);

-- 2. Immutable Hashed Consent Audit Log (GDPR Art. 7(1))
create table if not exists public.legal_consents (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  email_hash text not null check (email_hash ~ '^[a-f0-9]{64}$'),
  consent_context text not null check (consent_context in ('account_signup', 'account_update', 'inquiry', 'booking', 'account_erasure')),
  terms_version text not null default '2026.1' check (char_length(terms_version) between 1 and 20),
  privacy_accepted boolean not null default true,
  age_confirmed boolean not null default false,
  marketing_opt_in boolean not null default false,
  recorded_at timestamptz not null default now()
);

create index if not exists legal_consents_user_id_idx on public.legal_consents (user_id);
create index if not exists legal_consents_recorded_at_idx on public.legal_consents (recorded_at desc);

-- 3. Self-Service Account Erasure Queue/Audit (GDPR Art. 17)
create table if not exists public.account_deletion_requests (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  email_hash text check (email_hash is null or email_hash ~ '^[a-f0-9]{64}$'),
  confirmation_phrase text not null check (confirmation_phrase in ('ELIMINAR CONTA', 'DELETE ACCOUNT')),
  reason text check (reason is null or char_length(reason) <= 500),
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists account_deletion_requests_user_id_idx on public.account_deletion_requests (user_id);

-- 4. Grants & Row Level Security
revoke all on public.legal_consents from public, anon, authenticated;
grant select on public.legal_consents to authenticated;
alter table public.legal_consents enable row level security;

drop policy if exists legal_consents_select_auth on public.legal_consents;
create policy legal_consents_select_auth on public.legal_consents
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_team_member())
  );

revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select, insert on public.account_deletion_requests to authenticated;
alter table public.account_deletion_requests enable row level security;

drop policy if exists account_deletion_select_team on public.account_deletion_requests;
create policy account_deletion_select_team on public.account_deletion_requests
  for select to authenticated
  using ((select private.is_team_member()));

drop policy if exists account_deletion_insert_self on public.account_deletion_requests;
create policy account_deletion_insert_self on public.account_deletion_requests
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and not (select private.is_team_member())
  );

drop policy if exists clients_update_team on public.clients;
drop policy if exists clients_update_auth on public.clients;
create policy clients_update_auth on public.clients
  for update to authenticated
  using (
    (select auth.uid()) = auth_user_id
    or (select private.is_team_member())
  )
  with check (
    (select auth.uid()) = auth_user_id
    or (select private.is_team_member())
  );

drop policy if exists inquiries_insert_anon on public.inquiries;
create policy inquiries_insert_anon on public.inquiries
  for insert to anon
  with check (
    status = 'new'
    and converted_client_id is null
    and privacy_accepted = true
  );

drop policy if exists inquiries_insert_auth on public.inquiries;
create policy inquiries_insert_auth on public.inquiries
  for insert to authenticated
  with check (
    (select private.is_team_member())
    or (status = 'new' and converted_client_id is null and privacy_accepted = true)
  );

drop policy if exists bookings_insert_anon on public.bookings;
create policy bookings_insert_anon on public.bookings
  for insert to anon
  with check (
    status = 'pending'
    and payment_status = 'unpaid'
    and privacy_accepted = true
    and age_confirmed = true
  );

drop policy if exists bookings_insert_auth on public.bookings;
create policy bookings_insert_auth on public.bookings
  for insert to authenticated
  with check (
    (select private.is_team_member())
    or (
      status = 'pending'
      and payment_status = 'unpaid'
      and privacy_accepted = true
      and age_confirmed = true
    )
  );

drop policy if exists bookings_select_auth on public.bookings;
create policy bookings_select_auth on public.bookings
  for select to authenticated
  using (
    (select private.is_team_member())
    or (select private.is_property_owner(property_id))
    or ((select auth.uid()) = guest_auth_user_id)
    or (
      booking_code = upper(coalesce((select ((nullif(current_setting('request.headers', true), ''))::jsonb ->> 'x-booking-code')), ''))
      and lower(guest_email) = lower(coalesce((select ((nullif(current_setting('request.headers', true), ''))::jsonb ->> 'x-booking-email')), ''))
    )
  );

-- 5. Server-Side Triggers (in `private` schema)
create or replace function private.enforce_eu_auth_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((new.raw_user_meta_data ->> 'eu_signup')::boolean, false) = true then
    if coalesce((new.raw_user_meta_data ->> 'privacy_accepted')::boolean, false) is not true then
      raise exception 'É obrigatório aceitar os Termos e a Política de Privacidade (RGPD).' using errcode = 'P0001';
    end if;
    if coalesce((new.raw_user_meta_data ->> 'age_confirmed')::boolean, false) is not true then
      raise exception 'É obrigatório confirmar que tem 18 ou mais anos.' using errcode = 'P0001';
    end if;
    if char_length(trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''))) < 2 then
      raise exception 'Indique o seu nome completo (mínimo 2 caracteres).' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.enforce_eu_auth_signup() from public, anon, authenticated;

drop trigger if exists auth_users_eu_validate_trg on auth.users;
create trigger auth_users_eu_validate_trg
  before insert on auth.users
  for each row execute function private.enforce_eu_auth_signup();

create or replace function private.sync_eu_auth_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_type text;
  v_phone text;
  v_lang text;
  v_ver text;
  v_mkt boolean;
  v_hash text;
  v_existing_id bigint;
begin
  if new.email is null then
    return new;
  end if;

  v_hash := encode(extensions.digest(lower(trim(new.email)), 'sha256'), 'hex');
  v_ver := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'terms_version'), ''), '2026.1'), 20);
  v_mkt := coalesce((new.raw_user_meta_data ->> 'marketing_opt_in')::boolean, false);

  if tg_op = 'INSERT' and coalesce((new.raw_user_meta_data ->> 'eu_signup')::boolean, false) = true then
    insert into public.legal_consents (
      user_id, email_hash, consent_context, terms_version, privacy_accepted, age_confirmed, marketing_opt_in
    ) values (
      new.id, v_hash, 'account_signup', v_ver, true, true, v_mkt
    );
  end if;

  if new.email_confirmed_at is not null
     and not exists (select 1 from public.team_members tm where tm.user_id = new.id)
     and not exists (select 1 from public.clients c where c.auth_user_id = new.id) then

    v_name := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)), 120);
    if char_length(v_name) < 2 then
      v_name := 'Utilizador Poente';
    end if;

    v_type := coalesce(new.raw_user_meta_data ->> 'account_type', 'owner');
    if v_type not in ('owner', 'guest') then
      v_type := 'owner';
    end if;

    v_phone := nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), 40), '');
    v_lang := coalesce(new.raw_user_meta_data ->> 'preferred_language', 'pt');
    if v_lang not in ('pt', 'en', 'fr', 'es') then
      v_lang := 'pt';
    end if;

    select id into v_existing_id
    from public.clients
    where lower(email) = lower(trim(new.email))
      and auth_user_id is null
    order by id
    limit 1;

    if v_existing_id is not null then
      update public.clients
      set auth_user_id = new.id,
          phone = coalesce(phone, v_phone),
          terms_version = v_ver,
          privacy_accepted_at = coalesce(privacy_accepted_at, now()),
          age_confirmed = true,
          marketing_opt_in = v_mkt,
          marketing_updated_at = now()
      where id = v_existing_id;
    else
      insert into public.clients (
        auth_user_id, client_type, full_name, email, phone, preferred_language,
        plan, status, terms_version, privacy_accepted_at, age_confirmed,
        marketing_opt_in, marketing_updated_at
      ) values (
        new.id, v_type, v_name, lower(trim(new.email)), v_phone, v_lang,
        'none', 'active', v_ver, now(), true,
        v_mkt, now()
      );
    end if;

    update public.bookings
    set guest_auth_user_id = new.id
    where lower(guest_email) = lower(trim(new.email))
      and guest_auth_user_id is null;
  end if;

  return new;
end;
$$;

revoke execute on function private.sync_eu_auth_account() from public, anon, authenticated;

drop trigger if exists auth_users_eu_sync_trg on auth.users;
create trigger auth_users_eu_sync_trg
  after insert or update of email_confirmed_at on auth.users
  for each row execute function private.sync_eu_auth_account();

create or replace function private.protect_client_self_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_privileged boolean;
begin
  v_caller_role := coalesce(nullif(current_setting('role', true), ''), session_user);
  v_privileged := (select private.is_team_member())
    or ((select auth.uid()) is null and v_caller_role not in ('anon', 'authenticated', 'authenticator'));

  if not v_privileged then
    if new.auth_user_id is distinct from old.auth_user_id
       or lower(new.email) is distinct from lower(old.email)
       or new.client_type is distinct from old.client_type
       or new.plan is distinct from old.plan
       or new.status is distinct from old.status
       or new.notes is distinct from old.notes
       or new.privacy_accepted_at is distinct from old.privacy_accepted_at
       or new.age_confirmed is distinct from old.age_confirmed then
      raise exception 'Apenas os seus dados pessoais e preferências RGPD podem ser editados.' using errcode = 'P0001';
    end if;
  end if;

  if new.marketing_opt_in is distinct from old.marketing_opt_in then
    new.marketing_updated_at := now();
    insert into public.legal_consents (
      user_id, email_hash, consent_context, terms_version, privacy_accepted, age_confirmed, marketing_opt_in
    ) values (
      new.auth_user_id,
      encode(extensions.digest(lower(trim(new.email)), 'sha256'), 'hex'),
      'account_update',
      coalesce(new.terms_version, '2026.1'),
      true,
      coalesce(new.age_confirmed, true),
      coalesce(new.marketing_opt_in, false)
    );
  end if;

  return new;
end;
$$;

revoke execute on function private.protect_client_self_update() from public, anon, authenticated;

drop trigger if exists clients_protect_self_update_trg on public.clients;
create trigger clients_protect_self_update_trg
  before update on public.clients
  for each row execute function private.protect_client_self_update();

create or replace function private.record_form_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_ctx text;
  v_age boolean;
begin
  if tg_table_name = 'inquiries' then
    v_email := new.email;
    v_ctx := 'inquiry';
    v_age := false;
  else
    v_email := new.guest_email;
    v_ctx := 'booking';
    v_age := coalesce(new.age_confirmed, false);
  end if;

  if v_email is not null and coalesce(new.privacy_accepted, false) = true then
    insert into public.legal_consents (
      user_id, email_hash, consent_context, terms_version, privacy_accepted, age_confirmed, marketing_opt_in
    ) values (
      (select auth.uid()),
      encode(extensions.digest(lower(trim(v_email)), 'sha256'), 'hex'),
      v_ctx,
      coalesce(new.terms_version, '2026.1'),
      true,
      v_age,
      coalesce(new.marketing_opt_in, false)
    );
  end if;
  return new;
end;
$$;

revoke execute on function private.record_form_consent() from public, anon, authenticated;

drop trigger if exists inquiries_record_consent_trg on public.inquiries;
create trigger inquiries_record_consent_trg
  after insert on public.inquiries
  for each row execute function private.record_form_consent();

drop trigger if exists bookings_record_consent_trg on public.bookings;
create trigger bookings_record_consent_trg
  after insert on public.bookings
  for each row execute function private.record_form_consent();

create or replace function private.execute_gdpr_account_erasure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_email text;
  v_hash text;
begin
  v_uid := new.user_id;
  if v_uid is null or v_uid is distinct from (select auth.uid()) then
    raise exception 'Operação não autorizada.' using errcode = 'P0001';
  end if;

  if (select private.is_team_member()) then
    raise exception 'Contas da equipa interna não podem ser auto-eliminadas por esta via.' using errcode = 'P0001';
  end if;

  select email into v_email from auth.users where id = v_uid;
  v_hash := encode(extensions.digest(lower(trim(coalesce(v_email, v_uid::text))), 'sha256'), 'hex');

  insert into public.legal_consents (
    user_id, email_hash, consent_context, terms_version, privacy_accepted, age_confirmed, marketing_opt_in
  ) values (
    null, v_hash, 'account_erasure', '2026.1', true, true, false
  );

  update public.bookings
  set guest_auth_user_id = null,
      guest_name = 'Titular Eliminado (RGPD Art. 17)',
      guest_email = 'erased+' || id::text || '@anon.poente.invalid',
      guest_phone = '000000',
      special_requests = null,
      marketing_opt_in = false
  where guest_auth_user_id = v_uid
     or (v_email is not null and lower(guest_email) = lower(trim(v_email)));

  delete from public.clients where auth_user_id = v_uid;
  update public.legal_consents set user_id = null where user_id = v_uid;

  update public.account_deletion_requests
  set email_hash = v_hash,
      processed_at = now(),
      user_id = null
  where id = new.id;

  delete from auth.sessions where user_id = v_uid;
  delete from auth.users where id = v_uid;

  return new;
end;
$$;

revoke execute on function private.execute_gdpr_account_erasure() from public, anon, authenticated;

drop trigger if exists account_deletion_erasure_trg on public.account_deletion_requests;
create trigger account_deletion_erasure_trg
  after insert on public.account_deletion_requests
  for each row execute function private.execute_gdpr_account_erasure();
