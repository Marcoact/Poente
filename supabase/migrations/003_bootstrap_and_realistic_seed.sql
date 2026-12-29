-- ==========================================================================
-- POENTE — Migration 003: Safe First-Admin Bootstrap + Realistic Test Data
-- Target: PostgreSQL 17 / Supabase
-- Security:
--   * One-time bootstrap RPC locked with advisory transaction lock
--   * `claim_initial_admin` becomes permanently unusable once 1 admin exists
--   * Explicit auth.uid() check & empty search_path; revoked from anon/public
-- ==========================================================================

-- 1. Safe one-time first-admin bootstrap functions
create or replace function public.has_initial_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members);
$$;

create or replace function public.claim_initial_admin(p_full_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_name text;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Prevent concurrent double-claim race condition
  perform pg_advisory_xact_lock(98234101);

  if exists (select 1 from public.team_members) then
    return false;
  end if;

  v_name := trim(coalesce(p_full_name, ''));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Nome inválido (entre 2 e 120 caracteres)';
  end if;

  insert into public.team_members (user_id, full_name, role)
  values (v_uid, v_name, 'admin');

  return true;
end;
$$;

revoke execute on function public.has_initial_admin() from public, anon;
revoke execute on function public.claim_initial_admin(text) from public, anon;
grant execute on function public.has_initial_admin() to authenticated;
grant execute on function public.claim_initial_admin(text) to authenticated;

-- 2. Realistic test clients (3 owners + 2 repeat guests)
insert into public.clients (client_type, full_name, email, phone, nif, preferred_language, plan, status, notes)
select v.client_type, v.full_name, v.email, v.phone, v.nif, v.preferred_language, v.plan, v.status, v.notes
from (
  values
    ('owner', 'Duarte & Helena Mendes', 'duarte.mendes@example.pt', '+351 912 340 118', '214589320', 'pt', 'full', 'active', 'Vivem em Lisboa; usam a Villa do Pinhal na última semana de agosto. Chave extra no cofre lateral.'),
    ('owner', 'Claire & Laurent Moreau', 'claire.moreau@example.fr', '+33 6 42 18 90 55', '298441007', 'fr', 'full', 'active', 'Proprietários em Lyon. Preferem relatório mensal em inglês ou francês com fotos da piscina.'),
    ('owner', 'Henrik Lindqvist', 'henrik.lindqvist@example.se', '+46 70 412 88 21', '289712640', 'en', 'homecare', 'active', 'Reside em Estocolmo. Acompanhamento anual com foco em humidades e rega do jardim.'),
    ('guest', 'Sofia Almeida', 'sofia.almeida@example.pt', '+351 966 205 419', '231094512', 'pt', 'none', 'active', 'Família recorrente (verão). Prefere check-in às 16h e berço extra para bebé.'),
    ('guest', 'Thomas Weber', 'thomas.weber@example.de', '+49 170 913 4412', null, 'en', 'none', 'active', 'Golfista; procura estadias de média duração na primavera e outono na Aroeira.')
) as v(client_type, full_name, email, phone, nif, preferred_language, plan, status, notes)
where not exists (
  select 1 from public.clients c where lower(c.email) = lower(v.email)
);

-- 3. Realistic properties (update existing 3 + insert 3 new = 6 published villas)
update public.properties
set
  owner_client_id = (select id from public.clients where lower(email) = 'duarte.mendes@example.pt' limit 1),
  location_label_pt = 'Herdade da Aroeira · Av. do Golfe',
  location_label_en = 'Herdade da Aroeira · Golf Ave',
  al_license_number = '142810/AL',
  is_published = true,
  is_sample = false
where slug = 'villa-pinhal';

update public.properties
set
  owner_client_id = (select id from public.clients where lower(email) = 'duarte.mendes@example.pt' limit 1),
  location_label_pt = 'Marisol · Rua das Acácias',
  location_label_en = 'Marisol · Rua das Acácias',
  al_license_number = '148392/AL',
  is_published = true,
  is_sample = false
where slug = 'casa-luz';

update public.properties
set
  owner_client_id = (select id from public.clients where lower(email) = 'claire.moreau@example.fr' limit 1),
  location_label_pt = 'Charneca · Fonte da Telha',
  location_label_en = 'Charneca · Fonte da Telha',
  al_license_number = '151044/AL',
  is_published = true,
  is_sample = false
where slug = 'terraco-dunas';

insert into public.properties (
  slug, owner_client_id, name, zone, location_label_pt, location_label_en,
  typology, bedrooms, max_guests, nightly_rate_eur, has_pool, has_garden,
  al_license_number, image_url, description_pt, description_en,
  amenities_pt, amenities_en, is_published, is_sample
)
values
  (
    'aroeira-fairway',
    (select id from public.clients where lower(email) = 'claire.moreau@example.fr' limit 1),
    'Villa Aroeira Fairway',
    'aroeira',
    'Herdade da Aroeira · Lago Sul',
    'Herdade da Aroeira · South Lake',
    't5', 5, 10, 420.00, true, true, '139502/AL',
    'assets/images/hero-villa.svg',
    'Moradia de assinatura junto ao lago e fairway principal da Aroeira. Piscina espelho de água, sala panorâmica com pé-direito duplo, zona lounge coberta e acesso rápido às praias da Costa.',
    'Signature villa overlooking Aroeira''s main fairway and lake. Mirror-edge pool, double-height living room, shaded lounge pergola, and quick access to the Caparica beaches.',
    array['Piscina espelho de água', 'Vista golfe & lago', '5 suites com AC', 'BBQ coberto & bar', 'Carregador EV', 'Estacionamento p/ 4 carros'],
    array['Infinity pool', 'Golf & lake view', '5 en-suite bedrooms', 'Covered BBQ & bar', 'EV charger', 'Parking for 4 cars'],
    true, false
  ),
  (
    'refugio-marisol',
    (select id from public.clients where lower(email) = 'henrik.lindqvist@example.se' limit 1),
    'Refúgio da Marisol',
    'marisol',
    'Marisol · Junto ao Pinhal',
    'Marisol · Pinewood Edge',
    't2', 2, 4, 165.00, false, true, null,
    'assets/images/villa-marisol.svg',
    'Casa térrea tranquila pensada para estadias de média duração entre outubro e maio ou escapadinhas junto ao pinhal. Jardim soalheiro, lareira a lenha e escritório preparado para teletrabalho.',
    'Calm single-level cottage designed for mid-term winter stays and pinewood getaways. Sunny garden, wood-burning fireplace, and ready-to-use remote office.',
    array['Ideal média duração', 'Escritório fibra 1 Gb', 'Lareira a lenha', 'Jardim privativo', 'Cozinha equipada', 'Check-in presencial'],
    array['Mid-term friendly', '1 Gb fiber desk', 'Wood fireplace', 'Private garden', 'Equipped kitchen', 'In-person check-in'],
    true, false
  ),
  (
    'casa-arribas',
    (select id from public.clients where lower(email) = 'henrik.lindqvist@example.se' limit 1),
    'Casa das Arribas',
    'caparica',
    'Charneca · Quinta do Texugo',
    'Charneca · Quinta do Texugo',
    't4', 4, 8, 285.00, true, true, '154911/AL',
    'assets/images/villa-caparica.svg',
    'Moradia luminosa a 7 minutos das arribas da Fonte da Telha com piscina de água salgada, terraço de pôr-do-sol e zona de refeições exterior protegida do vento atlântico.',
    'Bright villa 7 minutes from Fonte da Telha cliffs featuring a saltwater pool, sunset roof terrace, and sheltered outdoor dining space.',
    array['Piscina de água salgada', 'Terraço de pôr-do-sol', 'Duche exterior quente', 'AC central', 'Kit surf e bicicletas', 'Cabaz local'],
    array['Saltwater pool', 'Sunset terrace', 'Warm outdoor shower', 'Central AC', 'Surf gear & bikes', 'Local welcome basket'],
    true, false
  )
on conflict (slug) do nothing;

-- 4. Realistic CRM inquiries
insert into public.inquiries (
  inquiry_type, full_name, email, phone, zone, typology, plan_interest, al_status,
  preferred_dates, guests_count, property_interest, simulator_summary, message, status
)
select v.*
from (
  values
    ('owner', 'Miguel & Inês Costa', 'miguel.costa@example.pt', '+351 914 880 231', 'aroeira', 't4', 'full', 'yes', null, null, null, 'Simulação anexada: Aroeira · T4 · 54.000–66.000 € / ano', 'Temos moradia com piscina na Aroeira e queremos delegar tudo a partir de maio.', 'new'),
    ('guest', 'Emma Johansson', 'emma.johansson@example.se', '+46 73 201 9940', null, null, null, null, '14 a 21 de julho', '8', 'Villa do Pinhal', null, 'Procuramos reserva direta para 2 famílias com piscina aquecida.', 'new'),
    ('owner', 'André Marques', 'andre.marques@example.pt', '+351 935 112 708', 'marisol', 't3', 'mid', 'no', null, null, null, 'Simulação anexada: Marisol · T3 · 38.000–46.000 € / ano', 'Ainda não tenho licença AL, mas gostaria de rentabilizar no inverno.', 'contacted'),
    ('owner', 'Beatriz Nogueira', 'beatriz.nogueira@example.pt', '+351 918 773 004', 'fonte_telha', 't3', 'homecare', 'no', null, null, null, null, 'Vivo em Zurique e procuro alguém de confiança para vistorias quinzenais.', 'visit_scheduled'),
    ('guest', 'Thomas Weber', 'thomas.weber@example.de', '+49 170 913 4412', null, null, null, null, 'Outubro (3 semanas)', '2', 'Refúgio da Marisol', null, 'Estadia tranquila para jogar golfe na Aroeira e trabalhar remotamente.', 'converted')
) as v(inquiry_type, full_name, email, phone, zone, typology, plan_interest, al_status, preferred_dates, guests_count, property_interest, simulator_summary, message, status)
where not exists (
  select 1 from public.inquiries i where lower(i.email) = lower(v.email)
);

-- 5. Realistic inspections & maintenance logs (8 records)
insert into public.inspections (property_id, inspection_date, title, description, status, cost_eur, photos_count)
select p.id, v.insp_date, v.title, v.descr, v.status, v.cost_eur, v.photos_count
from (
  values
    ('villa-pinhal', current_date - 2, 'Check-out & Vistoria Fotográfica', 'Casa sem danos, inventário validado e toalhas recolhidas pela lavandaria.', 'ok', 0.00, 18),
    ('villa-pinhal', current_date - 6, 'Manutenção Piscina & pH', 'Cloro e pH estabilizados, filtro lavado e bomba verificada (26 °C).', 'done', 45.00, 5),
    ('casa-luz', current_date - 4, 'Ajuste de Rega Automática', 'Setor sul recalibrado após deteção de baixa pressão no aspersor.', 'done', 30.00, 4),
    ('casa-luz', current_date + 3, 'Limpeza Profunda Pré-Entrada', 'Equipa agendada entre as 11h00 e as 15h30 antes da próxima chegada.', 'progress', 0.00, 0),
    ('terraco-dunas', current_date - 9, 'Inspeção de Portadas & Vedações', 'Borrachas exteriores lubrificadas e proteção contra maresia verificada.', 'ok', 0.00, 11),
    ('aroeira-fairway', current_date - 1, 'Revisão Bomba de Calor', 'Técnico local validou pressão e deixou temperatura programada em 27 °C.', 'done', 85.00, 6),
    ('refugio-marisol', current_date - 5, 'Vistoria Home Care Quinzenal', 'Casa arejada, sem sinais de humidade, correio recolhido e alarme testado.', 'ok', 0.00, 14),
    ('casa-arribas', current_date + 2, 'Corte de Pinhal & Limpeza Caleiras', 'Manutenção preventiva programada antes das chuvas de inverno.', 'progress', 140.00, 0)
) as v(slug, insp_date, title, descr, status, cost_eur, photos_count)
join public.properties p on p.slug = v.slug
where not exists (
  select 1 from public.inspections x where x.property_id = p.id and x.title = v.title
);

-- 6. Realistic calendar entries around current_date so calendars feel alive immediately
insert into public.calendar_entries (property_id, guest_client_id, entry_date, entry_type, nightly_gross_eur, notes)
select
  p.id,
  case when v.entry_type = 'booked' then (select id from public.clients where lower(email) = 'sofia.almeida@example.pt' limit 1) else null end,
  current_date + v.day_offset,
  v.entry_type,
  v.rate,
  v.notes
from (
  values
    ('villa-pinhal', -4, 'booked', 310.00, 'Reserva direta'),
    ('villa-pinhal', -3, 'booked', 310.00, 'Reserva direta'),
    ('villa-pinhal', -2, 'booked', 310.00, 'Reserva direta'),
    ('villa-pinhal', -1, 'clean',  0.00,   'Troca & lavandaria'),
    ('villa-pinhal',  2, 'owner',  0.00,   'Fim de semana proprietário'),
    ('villa-pinhal',  3, 'owner',  0.00,   'Fim de semana proprietário'),
    ('villa-pinhal',  7, 'booked', 325.00, 'Airbnb · Família UK'),
    ('villa-pinhal',  8, 'booked', 325.00, 'Airbnb · Família UK'),
    ('villa-pinhal',  9, 'booked', 325.00, 'Airbnb · Família UK'),
    ('villa-pinhal', 10, 'booked', 325.00, 'Airbnb · Família UK'),
    ('villa-pinhal', 11, 'clean',  0.00,   'Limpeza pós-check-out'),
    ('casa-luz',      1, 'booked', 235.00, 'Booking.com'),
    ('casa-luz',      2, 'booked', 235.00, 'Booking.com'),
    ('casa-luz',      3, 'booked', 235.00, 'Booking.com'),
    ('casa-luz',      4, 'clean',  0.00,   'Troca padrão'),
    ('casa-luz',     12, 'owner',  0.00,   'Uso familiar'),
    ('casa-luz',     13, 'owner',  0.00,   'Uso familiar'),
    ('terraco-dunas', 3, 'booked', 265.00, 'Grupo Surf · Direta'),
    ('terraco-dunas', 4, 'booked', 265.00, 'Grupo Surf · Direta'),
    ('terraco-dunas', 5, 'booked', 265.00, 'Grupo Surf · Direta'),
    ('terraco-dunas', 6, 'clean',  0.00,   'Limpeza'),
    ('aroeira-fairway', 5, 'booked', 420.00, 'Grupo Golfe'),
    ('aroeira-fairway', 6, 'booked', 420.00, 'Grupo Golfe'),
    ('aroeira-fairway', 7, 'booked', 420.00, 'Grupo Golfe'),
    ('aroeira-fairway', 8, 'booked', 420.00, 'Grupo Golfe'),
    ('aroeira-fairway', 9, 'clean',  0.00,   'Limpeza profunda'),
    ('casa-arribas', 10, 'booked', 285.00, 'Reserva direta'),
    ('casa-arribas', 11, 'booked', 285.00, 'Reserva direta')
) as v(slug, day_offset, entry_type, rate, notes)
join public.properties p on p.slug = v.slug
on conflict (property_id, entry_date) do nothing;
