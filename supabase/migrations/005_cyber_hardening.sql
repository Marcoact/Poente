-- ==========================================================================
-- POENTE — Migration 005: Cyber Hardening
--   * Revoke CREATE on schema public from PUBLIC
--   * Column-level SELECT on public.properties for anon (hide owner_client_id & al_license_number)
--   * Strict CHECK constraint on properties.image_url (blocks javascript:/data:/http:/../)
--   * Anti-spam rate-limit trigger on public.inquiries (3/hr per email, 25/hr global for non-team)
-- ==========================================================================

revoke create on schema public from public;

-- 1. Column-level SELECT for anon on public.properties
revoke select on public.properties from anon;
grant select (
  id,
  slug,
  name,
  zone,
  location_label_pt,
  location_label_en,
  typology,
  bedrooms,
  max_guests,
  nightly_rate_eur,
  has_pool,
  has_garden,
  image_url,
  description_pt,
  description_en,
  amenities_pt,
  amenities_en,
  is_published,
  is_sample
) on public.properties to anon;

-- 2. Strict URL safety check on properties.image_url
alter table public.properties
  drop constraint if exists properties_image_url_safe_chk,
  add constraint properties_image_url_safe_chk
  check (image_url ~ '^(assets/images/[a-zA-Z0-9._-]+|https://[a-zA-Z0-9.-]+/.+)$');

-- 3. Fast index for per-email rate limit lookup
create index if not exists inquiries_email_created_idx
  on public.inquiries (lower(email), created_at desc);

-- 4. Anti-spam BEFORE INSERT trigger in private schema
create or replace function private.enforce_inquiry_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email_count integer;
  v_global_count integer;
begin
  -- Authenticated team members can register manual inquiries without public throttle
  if (select private.is_team_member()) then
    return new;
  end if;

  select count(*) into v_email_count
  from public.inquiries i
  where lower(i.email) = lower(new.email)
    and i.created_at >= now() - interval '1 hour';

  if v_email_count >= 3 then
    raise exception 'Rate limit exceeded for email' using errcode = 'P0001';
  end if;

  select count(*) into v_global_count
  from public.inquiries i
  where i.created_at >= now() - interval '1 hour';

  if v_global_count >= 25 then
    raise exception 'Global rate limit exceeded' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_inquiry_rate_limit() from public, anon, authenticated;

drop trigger if exists inquiries_rate_limit_trg on public.inquiries;
create trigger inquiries_rate_limit_trg
  before insert on public.inquiries
  for each row execute function private.enforce_inquiry_rate_limit();
