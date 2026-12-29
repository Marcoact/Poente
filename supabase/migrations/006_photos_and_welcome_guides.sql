-- ==========================================================================
-- POENTE — Migration 006: Private Inspection Photos Storage + Guest Welcome Guides
-- Security:
--   * Private bucket `inspection-photos` (5 MB limit, JPEG/PNG/WEBP only)
--   * Strict RLS on `storage.objects` (team full CRUD; owners read-only for own villas; anon blocked)
--   * `public.property_guides` protected via pure RLS `x-guide-code` header (0 SECURITY DEFINER in public)
-- ==========================================================================

-- 1. Private Storage Bucket for inspection photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'inspection-photos',
  'inspection-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Storage RLS policies on storage.objects for inspection-photos
drop policy if exists inspection_photos_select_auth on storage.objects;
create policy inspection_photos_select_auth on storage.objects
  for select to authenticated
  using (
    bucket_id = 'inspection-photos'
    and (
      (select private.is_team_member())
      or (
        split_part(name, '/', 1) ~ '^[0-9]+$'
        and (select private.is_property_owner((split_part(name, '/', 1))::bigint))
      )
    )
  );

drop policy if exists inspection_photos_insert_team on storage.objects;
create policy inspection_photos_insert_team on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'inspection-photos'
    and (select private.is_team_member())
  );

drop policy if exists inspection_photos_update_team on storage.objects;
create policy inspection_photos_update_team on storage.objects
  for update to authenticated
  using (
    bucket_id = 'inspection-photos'
    and (select private.is_team_member())
  )
  with check (
    bucket_id = 'inspection-photos'
    and (select private.is_team_member())
  );

drop policy if exists inspection_photos_delete_team on storage.objects;
create policy inspection_photos_delete_team on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'inspection-photos'
    and (select private.is_team_member())
  );

-- 2. Add photo_paths array to public.inspections
alter table public.inspections
  add column if not exists photo_paths text[] not null default '{}';

alter table public.inspections
  drop constraint if exists inspections_photo_paths_max_chk,
  add constraint inspections_photo_paths_max_chk
  check (coalesce(array_length(photo_paths, 1), 0) <= 20);

-- 3. Guest Welcome Guides table (QR Code Digital Guide)
create table if not exists public.property_guides (
  id bigint generated always as identity primary key,
  property_id bigint not null unique references public.properties (id) on delete cascade,
  access_code text not null check (access_code ~ '^[A-Z0-9]{6,24}$'),
  wifi_ssid text not null check (char_length(trim(wifi_ssid)) between 1 and 80),
  wifi_password text not null check (char_length(wifi_password) between 4 and 100),
  checkin_time text not null default '16:00' check (char_length(checkin_time) <= 20),
  checkout_time text not null default '11:00' check (char_length(checkout_time) <= 20),
  house_notes_pt text not null check (char_length(house_notes_pt) <= 4000),
  house_notes_en text not null check (char_length(house_notes_en) <= 4000),
  emergency_phone text not null default '+351 910 000 000' check (char_length(emergency_phone) <= 40),
  local_tips jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists property_guides_set_updated_at on public.property_guides;
create trigger property_guides_set_updated_at
  before update on public.property_guides
  for each row execute function private.set_updated_at();

revoke all on public.property_guides from public, anon, authenticated;
grant select on public.property_guides to anon;
grant select, insert, update, delete on public.property_guides to authenticated;
grant usage, select on sequence public.property_guides_id_seq to authenticated;

alter table public.property_guides enable row level security;

-- Pure header-gated RLS: scrapers calling without the exact QR x-guide-code see 0 rows
drop policy if exists property_guides_select_anon on public.property_guides;
create policy property_guides_select_anon on public.property_guides
  for select to anon
  using (
    is_active = true
    and access_code = coalesce((current_setting('request.headers', true)::jsonb ->> 'x-guide-code'), '')
  );

drop policy if exists property_guides_select_auth on public.property_guides;
create policy property_guides_select_auth on public.property_guides
  for select to authenticated
  using (
    (select private.is_team_member())
    or (select private.is_property_owner(property_id))
    or (
      is_active = true
      and access_code = coalesce((current_setting('request.headers', true)::jsonb ->> 'x-guide-code'), '')
    )
  );

drop policy if exists property_guides_insert_team on public.property_guides;
create policy property_guides_insert_team on public.property_guides
  for insert to authenticated
  with check ((select private.is_team_member()));

drop policy if exists property_guides_update_team on public.property_guides;
create policy property_guides_update_team on public.property_guides
  for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

drop policy if exists property_guides_delete_team on public.property_guides;
create policy property_guides_delete_team on public.property_guides
  for delete to authenticated
  using ((select private.is_team_member()));

-- 4. Seed realistic Welcome Guides for all 6 villas
insert into public.property_guides (
  property_id, access_code, wifi_ssid, wifi_password,
  checkin_time, checkout_time, house_notes_pt, house_notes_en,
  emergency_phone, local_tips, is_active
)
select
  p.id,
  v.code,
  v.ssid,
  v.wpass,
  '16:00',
  '11:00',
  v.notes_pt,
  v.notes_en,
  '+351 910 000 000',
  '[
    {"category":"Praia","title":"Praia da Fonte da Telha (Zona Sul)","distance":"10 min","desc_pt":"Areal extenso e tranquilo fora da confusão principal, ideal ao pôr-do-sol.","desc_en":"Wide, quiet stretch of Atlantic sand away from the main crowd, magical at sunset."},
    {"category":"Praia","title":"Praia da Morena / Bela Vista","distance":"12 min","desc_pt":"Passadiços de madeira sobre as dunas e excelentes apoios de praia.","desc_en":"Wooden boardwalks over golden dunes with relaxed beach clubs."},
    {"category":"Restaurante","title":"Casa do Peixe · Fonte da Telha","distance":"11 min","desc_pt":"Peixe grelhado na brasa mesmo frente ao mar. Recomenda-se reserva ao fim de semana.","desc_en":"Charcoal-grilled fresh fish right by the ocean. Book ahead on weekends."},
    {"category":"Compras","title":"Padaria & Mercado da Marisol","distance":"5 min","desc_pt":"Pão quente de manhã cedo, fruta local e queijo de Azeitão.","desc_en":"Warm morning bread, local fruit, and regional Azeitão cheese."}
  ]'::jsonb,
  true
from (
  values
    ('villa-pinhal', 'PINHAL26', 'Poente_Pinhal_5G', 'PinhalSol#2026',
     E'• Piscina aquecida liga automaticamente das 09h às 20h.\n• Por favor feche as portadas antes de ligar o ar condicionado.\n• Contentores de reciclagem junto à saída do condomínio (Av. do Golfe).\n• Silêncio exterior após as 22h30 por respeito aos vizinhos da Herdade.',
     E'• Heated pool circulates automatically from 09:00 to 20:00.\n• Please close sliding doors before turning on the AC.\n• Recycling bins are located near the estate exit (Golf Ave).\n• Quiet hours outdoors after 22:30 out of respect for neighbors.'),
    ('casa-luz', 'LUZMAR26', 'Poente_CasaLuz', 'MarisolLuz#26',
     E'• O comando do portão automático encontra-se junto às chaves principais.\n• A pérgola tem iluminação ambiente com interruptor junto à porta da sala.\n• Recolha de lixo na Rua das Acácias à segunda, quarta e sexta.\n• Bicicletas na garagem disponíveis gratuitamente (cadeados na prateleira).',
     E'• The electric gate remote is attached to the main house keys.\n• Pergola ambient lights are controlled next to the living room glass door.\n• Waste collection on Rua das Acácias on Mon, Wed & Fri.\n• Bicycles in the garage are free to use (locks on the shelf).'),
    ('terraco-dunas', 'DUNAS26X', 'Poente_Dunas_Fiber', 'Atlantico#2026',
     E'• Chuveiro exterior quente junto ao portão lateral para tirar areia após o surf.\n• Suporte de pranchas protegido sob a escada do terraço.\n• Feche o toldo do terraço em dias de vento forte de noroeste.\n• Check-out até às 11h00 — basta avisar por WhatsApp ao sair.',
     E'• Warm outdoor shower by the side gate to rinse off sand after surfing.\n• Surfboard rack sheltered under the terrace stairs.\n• Please retract the terrace awning on windy northwest afternoons.\n• Check-out by 11:00 — just drop us a WhatsApp message as you leave.'),
    ('aroeira-fairway', 'FAIRW826', 'Aroeira_Fairway_5G', 'LagoSul#2026',
     E'• Carregador EV na garagem (cartão de ativação no móvel da entrada).\n• Piscina espelho de água sem vidro à volta — use copos acrílicos no deck.\n• Barbecue coberto com grelha a gás (feche a válvula após utilização).\n• Golfe: peça-nos marcação de tee time com 24h de antecedência.',
     E'• EV charger in the garage (activation card in the hallway drawer).\n• Mirror-edge pool: please use acrylic glasses on the wooden deck.\n• Covered gas BBQ (please turn off the gas valve after cooking).\n• Golf: message us 24h ahead for tee-time bookings.'),
    ('refugio-marisol', 'REFUG26M', 'Refugio_Marisol_1G', 'PinhalCalmo#26',
     E'• Internet fibra 1 Gbps com cabo Ethernet disponível na secretária.\n• Lareira pronta a usar no inverno (lenha seca no alpendre traseiro).\n• Aquecimento programável no termóstato do corredor.\n• Ideal para estadias longas — limpeza intermédia incluída quinzenalmente.',
     E'• 1 Gbps fiber internet with Ethernet cable ready at the office desk.\n• Fireplace ready for winter evenings (dry firewood under the back porch).\n• Programmable heating on the hallway thermostat.\n• Mid-stay cleaning included every two weeks on long stays.'),
    ('casa-arribas', 'ARRIB26C', 'Casa_Arribas_5G', 'TexugoMar#2026',
     E'• Piscina de água salgada (tratamento automático suave para a pele).\n• Terraço superior com vista poente — almofadas guardadas no baú impermeável.\n• AC central controlado por divisão.\n• Praia da Fonte da Telha a 7 minutos de carro descendo pela estrada da mata.',
     E'• Saltwater pool (gentle automatic treatment, skin-friendly).\n• Upper sunset terrace — cushions stored inside the waterproof deck box.\n• Central AC controlled per room.\n• Fonte da Telha beach is a 7-minute drive down through the pine forest.')
) as v(slug, code, ssid, wpass, notes_pt, notes_en)
join public.properties p on p.slug = v.slug
on conflict (property_id) do nothing;
