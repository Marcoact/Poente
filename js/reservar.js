/* ==========================================================================
   POENTE — Direct Booking Engine (Airbnb / Booking Style)
   * Live properties & public availability from Supabase
   * Interactive 2-month range picker with conflict prevention
   * Transparent Almada tourist tax & cleaning fee breakdown
   * Atomic server-validated INSERT into public.bookings (auto-blocks calendar)
   * Header-gated guest lookup ("A Minha Reserva")
   * 100% safe DOM construction via textContent (zero innerHTML)
   ========================================================================== */

(function () {
  'use strict';

  var SB_URL = window.POENTE_SB && window.POENTE_SB.url;
  var SB_KEY = window.POENTE_SB && window.POENTE_SB.publishableKey;
  var SB = window.POENTE_SB && window.POENTE_SB.client;

  var now = new Date();
  var state = {
    lang: 'pt',
    properties: [],
    availabilityMap: {}, // { [propertyId]: Set<'YYYY-MM-DD'> }
    filters: {
      zone: 'all',
      checkIn: '',
      checkOut: '',
      guests: 2,
      pool: false,
      garden: false,
      availOnly: false,
      sort: 'featured'
    },
    selectedProp: null,
    calYear: now.getFullYear(),
    calMonth: now.getMonth(),
    booking: {
      checkIn: '',
      checkOut: '',
      guests: 2
    },
    lastBookingCode: ''
  };

  var COPY = {
    pt: {
      brandSub: 'Coleção de Casas',
      switchOwners: 'Gerir a Minha Casa',
      switchOwnersShort: 'Proprietários',
      switchGuests: 'Reservar Estadia',
      accountLink: 'Conta',
      lookupBtn: 'A Minha Reserva',
      bt1t: 'Melhor Preço Direto',
      bt1s: 'Sem comissões extra de plataformas',
      bt2t: 'Receção Presencial',
      bt2s: 'Equipa familiar local a 10 min de casa',
      bt3t: 'Limpeza Hoteleira & Guia QR',
      bt3s: 'Wi-Fi, praias secretas e dicas locais',
      bt4t: 'Cancelamento Flexível',
      bt4s: 'Gratuito até 14 dias antes do check-in',
      beEyebrow: 'Concierge na Costa',
      beTitle: 'Experiências que organizamos durante a sua estadia',
      beLead: 'Basta indicar nos pedidos especiais ao reservar — tratamos de tudo com parceiros locais de confiança.',
      be1t: 'Surf na Fonte da Telha',
      be1d: 'Aulas privadas para famílias ou iniciantes, aluguer de pranchas e acompanhamento na costa.',
      be2t: 'Golfe na Aroeira',
      be2d: 'Marcação de tee times nos dois campos de 18 buracos e aluguer de tacos a 5 minutos.',
      be3t: 'Chef Privado & BBQ',
      be3d: 'Peixe fresco grelhado, cataplana ou jantar de verão servido junto à piscina da moradia.',
      be4t: 'Cabaz Península de Setúbal',
      be4d: 'Vinho regional, queijo de Azeitão, pão quente e guia digital das praias mais tranquilas.',
      bfEyebrow: 'Antes de Reservar',
      bfTitle: 'Dúvidas frequentes dos hóspedes',
      bf1q: 'Como funciona a confirmação e o pagamento?',
      bf1a: 'Ao confirmar a reserva, as datas ficam bloqueadas de imediato no calendário e recebe o código PNT-XXXXXX. Não há cobrança automática no cartão — a nossa equipa envia confirmação e dados de transferência ou MB WAY no próprio dia.',
      bf2q: 'O check-in é presencial?',
      bf2a: 'Sim. Vivemos na Marisol e Aroeira, por isso recebemos os hóspedes pessoalmente a partir das 16h00 (com opção de caixa de chaves para chegadas tardias) e ficamos disponíveis 24/7 por WhatsApp.',
      bf3q: 'O que está incluído na moradia?',
      bf3a: 'Roupa de cama e banho de qualidade hoteleira, toalhas de piscina, Wi-Fi de alta velocidade, manutenção regular da piscina/jardim e acesso ao Guia Digital Poente da casa.',
      bf4q: 'Como funciona a Taxa Turística e o cancelamento?',
      bf4a: 'A Taxa Turística Municipal de Almada (2 €/hóspede/noite, até 7 noites) é calculada com total transparência antes de reservar. O cancelamento é gratuito até 14 dias antes do check-in.',
      boTitle: 'Tem uma moradia na Aroeira, Marisol ou Caparica?',
      boSub: 'Tratamos de toda a gestão, hóspedes, limpezas, piscina e Home Care com transparência total e presença local.',
      boCta: 'Gerir a Minha Casa →',
      bfOwnerLink: 'Para Proprietários',
      eyebrow: 'Reserva Direta · Sem Comissões',
      title: 'Escolha a sua casa na Costa de Almada',
      sub: 'Disponibilidade real ligada diretamente ao calendário de cada moradia na Aroeira, Marisol e Charneca de Caparica.',
      zone: 'Zona',
      allZones: 'Todas as zonas',
      checkin: 'Check-in',
      checkout: 'Check-out',
      guests: 'Hóspedes',
      searchBtn: 'Ver Disponibilidade',
      chipPool: 'Com Piscina',
      chipGarden: 'Com Jardim',
      chipAvail: 'Só Disponíveis',
      villasFound: 'moradias encontradas',
      villaFound: 'moradia encontrada',
      availTag: 'Disponível',
      availDatesTag: 'Livre nestas datas',
      busyTag: 'Ocupada nestas datas',
      perNight: '/ noite',
      viewBook: 'Ver & Reservar',
      backAll: '← Todas as moradias',
      amenities: 'Comodidades incluídas',
      calendar: 'Disponibilidade em tempo real',
      calSub: 'Clique numa data livre para check-in e noutra para check-out (mínimo 2 noites).',
      legSelected: 'Selecionado',
      legBusy: 'Indisponível',
      clearDates: 'Limpar datas',
      rules: 'Condições da estadia',
      rInVal: 'A partir das 16h00 (presencial)',
      rOutVal: 'Até às 11h00',
      rMinLbl: 'Estadia mínima',
      rMinVal: '2 noites',
      rCancelLbl: 'Cancelamento',
      rCancelVal: 'Gratuito até 14 dias antes',
      cleaning: 'Taxa de limpeza (hoteleira)',
      touristTax: 'Taxa Turística de Almada (2 €/pess./noite)',
      total: 'Total Estimado',
      confirmBtn: 'Confirmar Reserva Direta',
      sending: 'A bloquear datas...',
      note: 'As datas ficam bloqueadas de imediato. Sem cobrança automática — a equipa Poente envia confirmação e dados MB WAY / Transferência.',
      guestSingle: 'hóspede',
      guestPlural: 'hóspedes',
      bedrooms: 'quartos',
      nights: 'noites',
      errDates: 'Selecione check-in e check-out válidos (mínimo 2 noites).',
      errConflict: 'Este intervalo inclui datas já ocupadas. Escolha outras datas.',
      errPast: 'A data de check-in não pode ser no passado.',
      errConsent: 'Confirme que tem 18+ anos e aceite os Termos e a Política de Privacidade (RGPD).',
      lblAge: 'Confirmo que tenho 18 ou mais anos e capacidade contratual. *',
      lblPriv: 'Aceito os Termos de Reserva (Art. 17.º DL 24/2014; cancelamento gratuito até 14 dias) e a Política de Privacidade (RGPD). *',
      lblLegalLink: 'Ver Termos & RGPD',
      lblMkt: 'Opcional: Aceito receber ofertas e novidades da Poente (revogável a qualquer momento).',
      bfCreateAcc: 'Criar Conta',
      bfPrivLink: 'Privacidade (RGPD)',
      bfTermsLink: 'Termos & RAL',
      bfCookiesBtn: 'Gerir Cookies',
      bfLreLink: 'Livro de Reclamações ↗',
      rcpTitle: 'Reserva Registada',
      rcpBadge: 'Datas Bloqueadas',
      copied: 'Código copiado!',
      lookupNotFound: 'Reserva não encontrada. Verifique o código (ex.: PNT-DEMO01) e o e-mail.',
      statusLabels: { pending: 'Pendente de confirmação', confirmed: 'Confirmada', cancelled: 'Cancelada', completed: 'Concluída' },
      payLabels: { unpaid: 'Por pagar', deposit_paid: 'Sinal pago', paid: 'Pago', refunded: 'Reembolsado' }
    },
    en: {
      brandSub: 'Villa Collection',
      switchOwners: 'Manage My Villa',
      switchOwnersShort: 'Owners',
      switchGuests: 'Book a Stay',
      accountLink: 'Account',
      lookupBtn: 'My Booking',
      bt1t: 'Best Direct Rate',
      bt1s: 'Zero extra booking platform fees',
      bt2t: 'In-Person Welcome',
      bt2s: 'Local family team 10 min away',
      bt3t: 'Hotel Linen & QR Guide',
      bt3s: 'Wi-Fi, quiet beaches & local tips',
      bt4t: 'Flexible Cancellation',
      bt4s: 'Free up to 14 days before check-in',
      beEyebrow: 'Coastal Concierge',
      beTitle: 'Local experiences we arrange during your stay',
      beLead: 'Simply mention it in special requests when booking — we coordinate everything with trusted local partners.',
      be1t: 'Surf at Fonte da Telha',
      be1d: 'Private lessons for families or beginners, board hire, and local Atlantic beach guidance.',
      be2t: 'Aroeira Golf',
      be2d: 'Tee-time bookings across both 18-hole championship courses and club hire 5 minutes away.',
      be3t: 'Private Chef & BBQ',
      be3d: 'Fresh grilled seafood, Portuguese cataplana, or summer dinners served right by your pool.',
      be4t: 'Setúbal Peninsula Basket',
      be4d: 'Regional wine, Azeitão cheese, bakery bread, and our digital guide to uncrowded beaches.',
      bfEyebrow: 'Before You Book',
      bfTitle: 'Guest frequently asked questions',
      bf1q: 'How do confirmation and payment work?',
      bf1a: 'Once you confirm, your dates are locked immediately on the calendar and you get a PNT-XXXXXX code. No card is charged online — our team sends confirmation and bank transfer / MB WAY details the same day.',
      bf2q: 'Is check-in in person?',
      bf2a: 'Yes. We live in Marisol and Aroeira, so we welcome guests personally from 16:00 (with lockbox option for late arrivals) and remain available 24/7 via WhatsApp.',
      bf3q: 'What is included in each villa?',
      bf3a: 'Hotel-grade bed and bath linens, pool towels, high-speed Wi-Fi, scheduled pool and garden upkeep, and full access to the Poente Digital Welcome Book.',
      bf4q: 'How do the Tourist Tax and cancellation work?',
      bf4a: 'Almada’s Municipal Tourist Tax (€2/guest/night, capped at 7 nights) is itemized transparently before booking. Cancellation is free up to 14 days before check-in.',
      boTitle: 'Own a villa in Aroeira, Marisol, or Caparica?',
      boSub: 'We handle full 360° management, guests, hotel cleaning, pool care, and Home Care with local presence.',
      boCta: 'Manage My Villa →',
      bfOwnerLink: 'For Property Owners',
      eyebrow: 'Direct Booking · Zero Platform Fees',
      title: 'Choose your villa on the Almada Coast',
      sub: 'Live availability connected directly to each villa calendar in Aroeira, Marisol, and Charneca de Caparica.',
      zone: 'Area',
      allZones: 'All areas',
      checkin: 'Check-in',
      checkout: 'Check-out',
      guests: 'Guests',
      searchBtn: 'Check Availability',
      chipPool: 'Private Pool',
      chipGarden: 'Garden',
      chipAvail: 'Available Only',
      villasFound: 'villas found',
      villaFound: 'villa found',
      availTag: 'Available',
      availDatesTag: 'Open for these dates',
      busyTag: 'Booked on these dates',
      perNight: '/ night',
      viewBook: 'View & Book',
      backAll: '← All villas',
      amenities: 'Included amenities',
      calendar: 'Live availability',
      calSub: 'Click an open date for check-in and another for check-out (minimum 2 nights).',
      legSelected: 'Selected',
      legBusy: 'Unavailable',
      clearDates: 'Clear dates',
      rules: 'Stay conditions',
      rInVal: 'From 16:00 (in-person welcome)',
      rOutVal: 'Until 11:00',
      rMinLbl: 'Minimum stay',
      rMinVal: '2 nights',
      rCancelLbl: 'Cancellation',
      rCancelVal: 'Free up to 14 days prior',
      cleaning: 'Hotel-grade cleaning fee',
      touristTax: 'Almada Tourist Tax (€2/guest/night)',
      total: 'Estimated Total',
      confirmBtn: 'Confirm Direct Booking',
      sending: 'Locking dates...',
      note: 'Dates are locked immediately. No card charged now — our local team sends confirmation and payment details.',
      guestSingle: 'guest',
      guestPlural: 'guests',
      bedrooms: 'bedrooms',
      nights: 'nights',
      errDates: 'Please choose valid check-in and check-out dates (min 2 nights).',
      errConflict: 'This range includes unavailable dates. Please choose open dates.',
      errPast: 'Check-in date cannot be in the past.',
      errConsent: 'Please confirm you are 18+ and accept the Booking Terms & GDPR Privacy Policy.',
      lblAge: 'I confirm I am 18 or older with full legal capacity to contract. *',
      lblPriv: 'I accept the Booking Terms (EU Directive 2011/83/EU Art. 16(l); free cancellation up to 14 days) and GDPR Privacy Policy. *',
      lblLegalLink: 'Read Terms & GDPR',
      lblMkt: 'Optional: I agree to receive news and offers from Poente (revocable anytime).',
      bfCreateAcc: 'Create Account',
      bfPrivLink: 'Privacy (GDPR)',
      bfTermsLink: 'Terms & ADR',
      bfCookiesBtn: 'Cookie Settings',
      bfLreLink: 'Complaints Book ↗',
      rcpTitle: 'Booking Registered',
      rcpBadge: 'Dates Locked',
      copied: 'Code copied!',
      lookupNotFound: 'Booking not found. Check both the code (e.g. PNT-DEMO01) and email.',
      statusLabels: { pending: 'Pending confirmation', confirmed: 'Confirmed', cancelled: 'Cancelled', completed: 'Completed' },
      payLabels: { unpaid: 'Unpaid', deposit_paid: 'Deposit paid', paid: 'Paid', refunded: 'Refunded' }
    }
  };

  function c() { return COPY[state.lang] || COPY.pt; }
  function qs(sel) { return document.querySelector(sel); }
  function qsa(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = String(txt);
    return n;
  }

  function isSafeImageUrl(url) {
    return typeof url === 'string' && /^(assets\/images\/[a-zA-Z0-9._-]+|https:\/\/[a-zA-Z0-9.-]+\/.+)$/.test(url);
  }

  function fmtEUR(n) {
    try {
      return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Number(n || 0));
    } catch (e) {
      return Math.round(Number(n || 0)) + ' €';
    }
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function addDaysIso(iso, days) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function diffNights(inIso, outIso) {
    if (!inIso || !outIso) return 0;
    var a = new Date(inIso + 'T00:00:00Z');
    var b = new Date(outIso + 'T00:00:00Z');
    return Math.round((b - a) / 86400000);
  }

  function fmtDatePt(iso) {
    if (!iso) return '—';
    var d = new Date(iso + 'T00:00:00Z');
    return isNaN(d.getTime()) ? iso : d.toLocaleDateString(state.lang === 'en' ? 'en-GB' : 'pt-PT');
  }

  function generateBookingCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = 'PNT-';
    var arr = new Uint8Array(6);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < 6; i++) out += chars[arr[i] % chars.length];
    } else {
      for (var j = 0; j < 6; j++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function showToast(msg, isErr) {
    var t = qs('#book-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('is-error', Boolean(isErr));
    t.classList.add('is-visible');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('is-visible'); }, 2800);
  }

  function isRangeAvailable(propId, inIso, outIso) {
    if (!inIso || !outIso) return true;
    var nights = diffNights(inIso, outIso);
    if (nights < 1) return false;
    var set = state.availabilityMap[propId];
    if (!set) return true;
    for (var i = 0; i < nights; i++) {
      if (set.has(addDaysIso(inIso, i))) return false;
    }
    return true;
  }

  function cleaningFeeFor(typology) {
    if (typology === 't2') return 95;
    if (typology === 't3') return 120;
    if (typology === 't4') return 150;
    return 185;
  }

  /* ------------------------------------------------------------------------
     Load Live Properties & Availability from Supabase
     ------------------------------------------------------------------------ */
  async function loadCatalogData() {
    if (!SB) {
      qs('#results-count').textContent = 'Supabase indisponível.';
      return;
    }

    var res = await Promise.all([
      SB.from('properties')
        .select('id,slug,name,zone,location_label_pt,location_label_en,typology,bedrooms,max_guests,nightly_rate_eur,has_pool,has_garden,image_url,description_pt,description_en,amenities_pt,amenities_en,is_published')
        .eq('is_published', true)
        .order('id'),
      SB.from('property_availability')
        .select('property_id,unavailable_date')
        .gte('unavailable_date', todayIso())
    ]);

    state.properties = (res[0].data || []);
    state.availabilityMap = {};
    (res[1].data || []).forEach(function (row) {
      if (!state.availabilityMap[row.property_id]) state.availabilityMap[row.property_id] = new Set();
      state.availabilityMap[row.property_id].add(row.unavailable_date);
    });

    renderCatalog();

    // If URL specifies ?casa=<slug>, open detail directly
    var params = new URLSearchParams(window.location.search);
    var slug = params.get('casa');
    if (slug) {
      var found = state.properties.find(function (p) { return p.slug === slug; });
      if (found) openVillaDetail(found);
    }
  }

  /* ------------------------------------------------------------------------
     Catalog Rendering
     ------------------------------------------------------------------------ */
  function renderCatalog() {
    var grid = qs('#catalog-grid');
    grid.textContent = '';

    var f = state.filters;
    var hasDates = Boolean(f.checkIn && f.checkOut && diffNights(f.checkIn, f.checkOut) >= 2);
    var list = state.properties.filter(function (p) {
      if (f.zone !== 'all' && p.zone !== f.zone) return false;
      if (p.max_guests < f.guests) return false;
      if (f.pool && !p.has_pool) return false;
      if (f.garden && !p.has_garden) return false;
      if (f.availOnly && hasDates && !isRangeAvailable(p.id, f.checkIn, f.checkOut)) return false;
      return true;
    });

    list.sort(function (a, b) {
      if (f.sort === 'price_asc') return Number(a.nightly_rate_eur) - Number(b.nightly_rate_eur);
      if (f.sort === 'price_desc') return Number(b.nightly_rate_eur) - Number(a.nightly_rate_eur);
      if (f.sort === 'guests_desc') return b.max_guests - a.max_guests;
      return a.id - b.id;
    });

    qs('#results-count').textContent = list.length + ' ' + (list.length === 1 ? c().villaFound : c().villasFound);

    if (!list.length) {
      grid.appendChild(el('div', 'empty-state', state.lang === 'en' ? 'No villas match these filters. Try adjusting dates or guests.' : 'Nenhuma moradia corresponde a estes filtros. Experimente ajustar datas ou hóspedes.'));
      return;
    }

    var isEn = state.lang === 'en';
    list.forEach(function (p) {
      var avail = !hasDates || isRangeAvailable(p.id, f.checkIn, f.checkOut);
      var card = el('article', 'villa-card' + (avail ? '' : ' is-unavailable'));

      var media = el('div', 'villa-media');
      var img = document.createElement('img');
      img.src = isSafeImageUrl(p.image_url) ? p.image_url : 'assets/images/villa-aroeira.svg';
      img.alt = p.name;
      img.loading = 'lazy';
      media.appendChild(img);

      var tagText = !hasDates ? c().availTag : (avail ? c().availDatesTag : c().busyTag);
      media.appendChild(el('span', 'villa-avail-tag' + (avail ? '' : ' is-busy'), tagText));
      card.appendChild(media);

      var body = el('div', 'villa-body');
      body.appendChild(el('div', 'villa-zone', isEn ? p.location_label_en : p.location_label_pt));
      body.appendChild(el('h2', '', p.name));

      var specBits = [
        p.bedrooms + ' ' + c().bedrooms,
        p.max_guests + ' ' + c().guestPlural
      ];
      if (p.has_pool) specBits.push(isEn ? 'Pool' : 'Piscina');
      if (p.has_garden) specBits.push(isEn ? 'Garden' : 'Jardim');
      body.appendChild(el('div', 'villa-specs', specBits.join(' · ')));
      body.appendChild(el('p', 'villa-desc-short', isEn ? p.description_en : p.description_pt));

      var foot = el('div', 'villa-foot');
      var priceBox = el('div', 'villa-price');
      priceBox.appendChild(el('strong', '', fmtEUR(p.nightly_rate_eur)));
      if (hasDates && avail) {
        var nights = diffNights(f.checkIn, f.checkOut);
        var estTotal = Number(p.nightly_rate_eur) * nights + cleaningFeeFor(p.typology) + (2 * f.guests * Math.min(nights, 7));
        priceBox.appendChild(el('span', '', fmtEUR(estTotal) + ' · ' + nights + ' ' + c().nights));
      } else {
        priceBox.appendChild(el('span', '', c().perNight));
      }

      var btn = el('button', 'btn btn-primary btn-sm', c().viewBook);
      btn.type = 'button';
      btn.addEventListener('click', function () { openVillaDetail(p); });

      foot.appendChild(priceBox);
      foot.appendChild(btn);
      body.appendChild(foot);

      card.appendChild(body);
      grid.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     Villa Detail View + Interactive 2-Month Calendar + Checkout
     ------------------------------------------------------------------------ */
  function openVillaDetail(prop) {
    state.selectedProp = prop;
    state.booking.checkIn = state.filters.checkIn || '';
    state.booking.checkOut = state.filters.checkOut || '';
    state.booking.guests = Math.min(Math.max(1, state.filters.guests || 2), prop.max_guests);

    // Sync URL quietly
    try {
      var u = new URL(window.location.href);
      u.searchParams.set('casa', prop.slug);
      window.history.replaceState({}, '', u.toString());
    } catch (e) { /* ignore */ }

    qs('#catalog-view').classList.add('is-hidden');
    qs('#detail-view').classList.remove('is-hidden');
    qs('#booking-form').classList.remove('is-hidden');
    qs('#booking-receipt').classList.add('is-hidden');
    qs('#checkout-alert').hidden = true;

    renderDetailView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function backToCatalog() {
    state.selectedProp = null;
    try {
      var u = new URL(window.location.href);
      u.searchParams.delete('casa');
      window.history.replaceState({}, '', u.toString());
    } catch (e) { /* ignore */ }
    qs('#detail-view').classList.add('is-hidden');
    qs('#catalog-view').classList.remove('is-hidden');
    renderCatalog();
  }

  function renderDetailView() {
    var p = state.selectedProp;
    if (!p) return;
    var isEn = state.lang === 'en';

    document.title = 'Poente — ' + p.name;
    var img = qs('#d-img');
    img.src = isSafeImageUrl(p.image_url) ? p.image_url : 'assets/images/villa-aroeira.svg';
    img.alt = p.name;

    qs('#d-zone').textContent = isEn ? p.location_label_en : p.location_label_pt;
    qs('#d-name').textContent = p.name;
    qs('#d-desc').textContent = isEn ? p.description_en : p.description_pt;

    var specsWrap = qs('#d-specs');
    specsWrap.textContent = '';
    [
      p.typology.toUpperCase(),
      p.bedrooms + ' ' + c().bedrooms,
      (isEn ? 'Up to ' : 'Até ') + p.max_guests + ' ' + c().guestPlural,
      p.has_pool ? (isEn ? 'Private pool' : 'Piscina privativa') : null,
      p.has_garden ? (isEn ? 'Private garden' : 'Jardim privativo') : null
    ].filter(Boolean).forEach(function (txt) {
      specsWrap.appendChild(el('span', '', txt));
    });

    var amWrap = qs('#d-amenities');
    amWrap.textContent = '';
    var amList = (isEn ? p.amenities_en : p.amenities_pt) || [];
    amList.forEach(function (item) {
      var row = el('div', 'amenity-item');
      row.appendChild(el('span', 'amenity-dot'));
      row.appendChild(el('span', '', item));
      amWrap.appendChild(row);
    });

    qs('#c-rate').textContent = fmtEUR(p.nightly_rate_eur);
    qs('#c-rate-unit').textContent = c().perNight;

    var minDate = todayIso();
    qs('#b-checkin').min = minDate;
    qs('#b-checkout').min = addDaysIso(minDate, 2);
    qs('#b-checkin').value = state.booking.checkIn;
    qs('#b-checkout').value = state.booking.checkOut;

    renderTwoMonthCalendar();
    updateCheckoutSummary();
  }

  function renderTwoMonthCalendar() {
    var m1Year = state.calYear;
    var m1Month = state.calMonth;
    var m2Date = new Date(Date.UTC(m1Year, m1Month + 1, 1));
    var m2Year = m2Date.getUTCFullYear();
    var m2Month = m2Date.getUTCMonth();

    renderOneMonth(qs('#bcal-m1-title'), qs('#bcal-m1-grid'), m1Year, m1Month);
    renderOneMonth(qs('#bcal-m2-title'), qs('#bcal-m2-grid'), m2Year, m2Month);
  }

  function renderOneMonth(titleEl, gridEl, year, month) {
    var namesPt = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    var namesEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var dows = state.lang === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

    titleEl.textContent = (state.lang === 'en' ? namesEn[month] : namesPt[month]) + ' ' + year;
    gridEl.textContent = '';

    dows.forEach(function (d) { gridEl.appendChild(el('div', 'bcal-dow', d)); });

    var first = new Date(Date.UTC(year, month, 1));
    var offset = (first.getUTCDay() + 6) % 7;
    var days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    var today = todayIso();
    var busySet = state.selectedProp ? (state.availabilityMap[state.selectedProp.id] || new Set()) : new Set();

    for (var i = 0; i < offset; i++) {
      gridEl.appendChild(el('div', 'bcal-cell is-empty'));
    }

    for (var day = 1; day <= days; day++) {
      var iso = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var isPast = iso < today;
      var isBusy = busySet.has(iso);
      // Note: allow clicking a busy day ONLY as checkout date if user already picked an earlier valid check-in and every night before it is open!
      var canBeCheckout = Boolean(
        state.booking.checkIn &&
        !state.booking.checkOut &&
        iso > state.booking.checkIn &&
        diffNights(state.booking.checkIn, iso) >= 2 &&
        isRangeAvailable(state.selectedProp.id, state.booking.checkIn, iso)
      );

      var disabled = isPast || (isBusy && !canBeCheckout);
      var btn = el('button', 'bcal-cell', String(day));
      btn.type = 'button';

      if (disabled) {
        btn.className += ' is-disabled';
        btn.disabled = true;
      } else {
        btn.className += ' is-selectable';
      }

      if (state.booking.checkIn && iso === state.booking.checkIn) {
        btn.className += ' is-edge';
      } else if (state.booking.checkOut && iso === state.booking.checkOut) {
        btn.className += ' is-edge';
      } else if (state.booking.checkIn && state.booking.checkOut && iso > state.booking.checkIn && iso < state.booking.checkOut) {
        btn.className += ' is-in-range';
      }

      if (!disabled) {
        (function (dateIso) {
          btn.addEventListener('click', function () { onCalendarDayClick(dateIso); });
        })(iso);
      }

      gridEl.appendChild(btn);
    }
  }

  function onCalendarDayClick(iso) {
    qs('#checkout-alert').hidden = true;
    var p = state.selectedProp;
    if (!p) return;

    if (!state.booking.checkIn || (state.booking.checkIn && state.booking.checkOut) || iso <= state.booking.checkIn) {
      var busy = state.availabilityMap[p.id];
      if (busy && busy.has(iso)) return;
      state.booking.checkIn = iso;
      state.booking.checkOut = '';
    } else {
      var nights = diffNights(state.booking.checkIn, iso);
      if (nights < 2) {
        showCheckoutError(c().errDates);
        return;
      }
      if (!isRangeAvailable(p.id, state.booking.checkIn, iso)) {
        showCheckoutError(c().errConflict);
        return;
      }
      state.booking.checkOut = iso;
    }

    qs('#b-checkin').value = state.booking.checkIn;
    qs('#b-checkout').value = state.booking.checkOut;
    renderTwoMonthCalendar();
    updateCheckoutSummary();
  }

  function showCheckoutError(msg) {
    var box = qs('#checkout-alert');
    if (!msg) { box.hidden = true; box.textContent = ''; return; }
    box.textContent = msg;
    box.hidden = false;
  }

  function updateCheckoutSummary() {
    var p = state.selectedProp;
    if (!p) return;

    var g = state.booking.guests;
    qs('#b-guests-label').textContent = g + ' ' + (g === 1 ? c().guestSingle : c().guestPlural);
    qs('#g-minus').disabled = g <= 1;
    qs('#g-plus').disabled = g >= p.max_guests;

    var pb = qs('#price-breakdown');
    var pill = qs('#c-avail-pill');
    var nights = diffNights(state.booking.checkIn, state.booking.checkOut);

    if (!state.booking.checkIn || !state.booking.checkOut || nights < 2) {
      pb.hidden = true;
      pill.textContent = c().availTag;
      pill.className = 'badge badge-pine';
      return;
    }

    if (!isRangeAvailable(p.id, state.booking.checkIn, state.booking.checkOut)) {
      pb.hidden = true;
      pill.textContent = c().busyTag;
      pill.className = 'badge';
      showCheckoutError(c().errConflict);
      return;
    }

    showCheckoutError('');
    pill.textContent = nights + ' ' + c().nights;
    pill.className = 'badge badge-pine';

    var rate = Number(p.nightly_rate_eur || 0);
    var subtotal = rate * nights;
    var clean = cleaningFeeFor(p.typology);
    var tax = 2 * g * Math.min(nights, 7);
    var total = subtotal + clean + tax;

    qs('#pb-nights-lbl').textContent = fmtEUR(rate) + ' × ' + nights + ' ' + c().nights;
    qs('#pb-subtotal').textContent = fmtEUR(subtotal);
    qs('#pb-clean-lbl').textContent = c().cleaning;
    qs('#pb-clean').textContent = fmtEUR(clean);
    qs('#pb-tax-lbl').textContent = c().touristTax;
    qs('#pb-tax').textContent = fmtEUR(tax);
    qs('#pb-total-lbl').textContent = c().total;
    qs('#pb-total').textContent = fmtEUR(total);
    pb.hidden = false;
  }

  /* ------------------------------------------------------------------------
     Submit Atomic Booking to Supabase
     ------------------------------------------------------------------------ */
  async function handleBookingSubmit(e) {
    e.preventDefault();
    showCheckoutError('');
    var p = state.selectedProp;
    if (!p || !window.supabase || !SB_URL) return;

    // Bot honeypot trap
    var hp = qs('#b-website');
    if (hp && hp.value.trim() !== '') return;

    var inIso = qs('#b-checkin').value;
    var outIso = qs('#b-checkout').value;
    var nights = diffNights(inIso, outIso);
    if (!inIso || !outIso || nights < 2) {
      showCheckoutError(c().errDates);
      return;
    }
    if (inIso < todayIso()) {
      showCheckoutError(c().errPast);
      return;
    }
    if (!isRangeAvailable(p.id, inIso, outIso)) {
      showCheckoutError(c().errConflict);
      return;
    }

    var name = qs('#b-name').value.trim();
    var email = qs('#b-email').value.trim();
    var phone = qs('#b-phone').value.trim();
    var reqs = qs('#b-requests').value.trim();
    var ageChk = qs('#b-age');
    var privChk = qs('#b-privacy');
    var mktChk = qs('#b-marketing');

    if ((ageChk && !ageChk.checked) || (privChk && !privChk.checked)) {
      showCheckoutError(c().errConsent);
      return;
    }

    var code = generateBookingCode();
    var submitBtn = qs('#b-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = c().sending;

    var customHeaders = { 'x-booking-code': code, 'x-booking-email': email };
    if (SB) {
      try {
        var sessRes = await SB.auth.getSession();
        if (sessRes.data && sessRes.data.session && sessRes.data.session.access_token) {
          customHeaders.Authorization = 'Bearer ' + sessRes.data.session.access_token;
        }
      } catch (err) { /* ignore */ }
    }

    // Header-scoped client allows reading back ONLY this newly created booking receipt
    var scopedClient = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: customHeaders }
    });

    var ins = await scopedClient
      .from('bookings')
      .insert([{
        booking_code: code,
        property_id: p.id,
        guest_name: name,
        guest_email: email,
        guest_phone: phone,
        check_in: inIso,
        check_out: outIso,
        guests_count: state.booking.guests,
        special_requests: reqs || null,
        terms_version: '2026.1',
        privacy_accepted: true,
        age_confirmed: true,
        marketing_opt_in: Boolean(mktChk && mktChk.checked),
        status: 'pending',
        payment_status: 'unpaid'
      }])
      .select('booking_code, check_in, check_out, nights, guests_count, subtotal_eur, cleaning_fee_eur, tourist_tax_eur, total_eur, status')
      .single();

    submitBtn.disabled = false;
    submitBtn.textContent = c().confirmBtn;

    if (ins.error || !ins.data) {
      showCheckoutError((ins.error && ins.error.message) || 'Erro ao registar reserva.');
      return;
    }

    var b = ins.data;
    state.lastBookingCode = b.booking_code;

    // Update local availability immediately so calendar reflects locked dates
    if (!state.availabilityMap[p.id]) state.availabilityMap[p.id] = new Set();
    for (var i = 0; i < b.nights; i++) {
      state.availabilityMap[p.id].add(addDaysIso(b.check_in, i));
    }

    qs('#rcp-badge').textContent = c().rcpBadge;
    qs('#rcp-title').textContent = c().rcpTitle;
    qs('#rcp-code').textContent = b.booking_code;

    var rowsWrap = qs('#rcp-rows');
    rowsWrap.textContent = '';
    [
      [state.lang === 'en' ? 'Villa' : 'Moradia', p.name],
      ['Check-in', fmtDatePt(b.check_in)],
      ['Check-out', fmtDatePt(b.check_out)],
      [c().guests, String(b.guests_count)],
      [c().total, fmtEUR(b.total_eur)]
    ].forEach(function (pair) {
      var r = el('div');
      r.appendChild(el('span', '', pair[0]));
      r.appendChild(el('strong', '', pair[1]));
      rowsWrap.appendChild(r);
    });

    var waMsg = 'Olá Poente! Acabei de fazer a reserva ' + b.booking_code + ' para ' + p.name +
      ' (' + fmtDatePt(b.check_in) + ' → ' + fmtDatePt(b.check_out) + ', ' + b.guests_count + ' hóspedes, Total ' + fmtEUR(b.total_eur) + ').';
    qs('#rcp-wa').href = 'https://wa.me/351910000000?text=' + encodeURIComponent(waMsg);

    qs('#booking-form').classList.add('is-hidden');
    qs('#booking-receipt').classList.remove('is-hidden');
    state.booking.checkIn = '';
    state.booking.checkOut = '';
    renderTwoMonthCalendar();
    showToast(c().rcpTitle + ': ' + b.booking_code);
  }

  /* ------------------------------------------------------------------------
     Guest Lookup Modal ("A Minha Reserva")
     ------------------------------------------------------------------------ */
  async function handleLookupSubmit(e) {
    e.preventDefault();
    var alertBox = qs('#lookup-alert');
    var resultBox = qs('#lookup-result');
    alertBox.hidden = true;
    resultBox.classList.add('is-hidden');

    var code = qs('#lk-code').value.trim().toUpperCase();
    var email = qs('#lk-email').value.trim().toLowerCase();

    var lookupClient = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { 'x-booking-code': code, 'x-booking-email': email } }
    });

    var res = await lookupClient
      .from('bookings')
      .select('booking_code, property_id, guest_name, check_in, check_out, nights, guests_count, total_eur, status, payment_status')
      .limit(1)
      .maybeSingle();

    if (res.error || !res.data) {
      alertBox.textContent = c().lookupNotFound;
      alertBox.hidden = false;
      return;
    }

    var bk = res.data;
    var prop = state.properties.find(function (x) { return x.id === bk.property_id; });
    resultBox.textContent = '';
    resultBox.appendChild(el('span', 'badge badge-ocean', c().statusLabels[bk.status] || bk.status));
    resultBox.appendChild(el('div', 'receipt-code', bk.booking_code));
    var rows = el('div', 'receipt-rows');
    [
      [state.lang === 'en' ? 'Villa' : 'Moradia', prop ? prop.name : ('#' + bk.property_id)],
      [state.lang === 'en' ? 'Guest' : 'Hóspede', bk.guest_name],
      ['Check-in', fmtDatePt(bk.check_in)],
      ['Check-out', fmtDatePt(bk.check_out) + ' (' + bk.nights + ' ' + c().nights + ')'],
      [c().guests, String(bk.guests_count)],
      [state.lang === 'en' ? 'Payment' : 'Pagamento', c().payLabels[bk.payment_status] || bk.payment_status],
      [c().total, fmtEUR(bk.total_eur)]
    ].forEach(function (pair) {
      var r = el('div');
      r.appendChild(el('span', '', pair[0]));
      r.appendChild(el('strong', '', pair[1]));
      rows.appendChild(r);
    });
    resultBox.appendChild(rows);
    resultBox.classList.remove('is-hidden');
  }

  /* ------------------------------------------------------------------------
     Bilingual Copy Application & Event Bindings
     ------------------------------------------------------------------------ */
  function setText(id, val) {
    var node = qs(id);
    if (node) node.textContent = val;
  }

  function applyLang(lang) {
    state.lang = lang;
    document.documentElement.lang = lang;
    var t = c();
    setText('#bk-brand-sub', t.brandSub);
    setText('#bk-switch-owners', t.switchOwners);
    setText('#bk-switch-owners-short', t.switchOwnersShort);
    setText('#bk-switch-guests', t.switchGuests);
    setText('#bk-account-link', t.accountLink);
    setText('#open-lookup-btn', t.lookupBtn);
    setText('#lbl-b-age', t.lblAge);
    setText('#lbl-b-priv', t.lblPriv);
    setText('#lbl-b-legal-link', t.lblLegalLink);
    setText('#lbl-b-mkt', t.lblMkt);
    setText('#bf-create-acc', t.bfCreateAcc);
    setText('#bf-priv-link', t.bfPrivLink);
    setText('#bf-terms-link', t.bfTermsLink);
    setText('#bf-cookies-btn', t.bfCookiesBtn);
    setText('#bf-lre-link', t.bfLreLink);
    setText('#bk-eyebrow', t.eyebrow);
    setText('#bk-title', t.title);
    setText('#bk-sub', t.sub);
    setText('#bt-1-t', t.bt1t);
    setText('#bt-1-s', t.bt1s);
    setText('#bt-2-t', t.bt2t);
    setText('#bt-2-s', t.bt2s);
    setText('#bt-3-t', t.bt3t);
    setText('#bt-3-s', t.bt3s);
    setText('#bt-4-t', t.bt4t);
    setText('#bt-4-s', t.bt4s);
    setText('#be-eyebrow', t.beEyebrow);
    setText('#be-title', t.beTitle);
    setText('#be-lead', t.beLead);
    setText('#be-1-t', t.be1t);
    setText('#be-1-d', t.be1d);
    setText('#be-2-t', t.be2t);
    setText('#be-2-d', t.be2d);
    setText('#be-3-t', t.be3t);
    setText('#be-3-d', t.be3d);
    setText('#be-4-t', t.be4t);
    setText('#be-4-d', t.be4d);
    setText('#bf-eyebrow', t.bfEyebrow);
    setText('#bf-title', t.bfTitle);
    setText('#bf-1-q', t.bf1q);
    setText('#bf-1-a', t.bf1a);
    setText('#bf-2-q', t.bf2q);
    setText('#bf-2-a', t.bf2a);
    setText('#bf-3-q', t.bf3q);
    setText('#bf-3-a', t.bf3a);
    setText('#bf-4-q', t.bf4q);
    setText('#bf-4-a', t.bf4a);
    setText('#bo-title', t.boTitle);
    setText('#bo-sub', t.boSub);
    setText('#bo-cta', t.boCta);
    setText('#bf-owner-link', t.bfOwnerLink);
    setText('#lbl-s-zone', t.zone);
    qs('#s-zone').options[0].textContent = t.allZones;
    setText('#lbl-s-in', t.checkin);
    setText('#lbl-s-out', t.checkout);
    setText('#lbl-s-guests', t.guests);
    setText('#btn-s-search', t.searchBtn);
    setText('#chip-pool', t.chipPool);
    setText('#chip-garden', t.chipGarden);
    setText('#chip-avail', t.chipAvail);
    setText('#back-to-catalog', t.backAll);
    setText('#lbl-d-amenities', t.amenities);
    setText('#lbl-d-calendar', t.calendar);
    setText('#lbl-d-cal-sub', t.calSub);
    setText('#leg-selected', t.legSelected);
    setText('#leg-busy', t.legBusy);
    setText('#bcal-clear', t.clearDates);
    setText('#lbl-d-rules', t.rules);
    setText('#r-in-val', t.rInVal);
    setText('#r-out-val', t.rOutVal);
    setText('#r-min-lbl', t.rMinLbl);
    setText('#r-min-val', t.rMinVal);
    setText('#r-cancel-lbl', t.rCancelLbl);
    setText('#r-cancel-val', t.rCancelVal);
    setText('#b-submit', t.confirmBtn);
    setText('#lbl-b-note', t.note);

    qsa('[data-blang]').forEach(function (b) {
      var act = b.getAttribute('data-blang') === lang;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });

    renderCatalog();
    if (state.selectedProp) renderDetailView();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var today = todayIso();
    qs('#s-checkin').min = today;
    qs('#s-checkout').min = addDaysIso(today, 2);

    qsa('[data-blang]').forEach(function (b) {
      b.addEventListener('click', function () { applyLang(b.getAttribute('data-blang')); });
    });

    qs('#search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      state.filters.zone = qs('#s-zone').value;
      state.filters.checkIn = qs('#s-checkin').value;
      state.filters.checkOut = qs('#s-checkout').value;
      state.filters.guests = parseInt(qs('#s-guests').value, 10) || 1;
      renderCatalog();
    });

    ['#s-zone', '#s-guests', '#s-sort'].forEach(function (id) {
      qs(id).addEventListener('change', function () {
        state.filters.zone = qs('#s-zone').value;
        state.filters.guests = parseInt(qs('#s-guests').value, 10) || 1;
        state.filters.sort = qs('#s-sort').value;
        renderCatalog();
      });
    });

    qsa('[data-bfilter]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var key = chip.getAttribute('data-bfilter');
        if (key === 'pool') state.filters.pool = !state.filters.pool;
        if (key === 'garden') state.filters.garden = !state.filters.garden;
        if (key === 'avail_only') state.filters.availOnly = !state.filters.availOnly;
        var active = (key === 'pool' && state.filters.pool) || (key === 'garden' && state.filters.garden) || (key === 'avail_only' && state.filters.availOnly);
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
        renderCatalog();
      });
    });

    qs('#back-to-catalog').addEventListener('click', backToCatalog);

    qs('#bcal-prev').addEventListener('click', function () {
      state.calMonth -= 1;
      if (state.calMonth < 0) { state.calMonth = 11; state.calYear -= 1; }
      renderTwoMonthCalendar();
    });
    qs('#bcal-next').addEventListener('click', function () {
      state.calMonth += 1;
      if (state.calMonth > 11) { state.calMonth = 0; state.calYear += 1; }
      renderTwoMonthCalendar();
    });
    qs('#bcal-clear').addEventListener('click', function () {
      state.booking.checkIn = '';
      state.booking.checkOut = '';
      qs('#b-checkin').value = '';
      qs('#b-checkout').value = '';
      showCheckoutError('');
      renderTwoMonthCalendar();
      updateCheckoutSummary();
    });

    qs('#b-checkin').addEventListener('change', function () {
      state.booking.checkIn = qs('#b-checkin').value;
      if (state.booking.checkOut && diffNights(state.booking.checkIn, state.booking.checkOut) < 2) {
        state.booking.checkOut = addDaysIso(state.booking.checkIn, 2);
        qs('#b-checkout').value = state.booking.checkOut;
      }
      renderTwoMonthCalendar();
      updateCheckoutSummary();
    });
    qs('#b-checkout').addEventListener('change', function () {
      state.booking.checkOut = qs('#b-checkout').value;
      renderTwoMonthCalendar();
      updateCheckoutSummary();
    });

    qs('#g-minus').addEventListener('click', function () {
      if (state.booking.guests > 1) { state.booking.guests -= 1; updateCheckoutSummary(); }
    });
    qs('#g-plus').addEventListener('click', function () {
      if (state.selectedProp && state.booking.guests < state.selectedProp.max_guests) {
        state.booking.guests += 1;
        updateCheckoutSummary();
      }
    });

    qs('#booking-form').addEventListener('submit', handleBookingSubmit);

    qs('#rcp-copy').addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(state.lastBookingCode).then(function () { showToast(c().copied); });
      }
    });
    qs('#rcp-new').addEventListener('click', function () {
      qs('#booking-form').reset();
      qs('#booking-receipt').classList.add('is-hidden');
      qs('#booking-form').classList.remove('is-hidden');
      updateCheckoutSummary();
    });

    // Lookup Modal
    var lkModal = qs('#lookup-modal');
    function closeLookup() {
      lkModal.classList.remove('is-open');
      lkModal.setAttribute('aria-hidden', 'true');
    }
    qs('#open-lookup-btn').addEventListener('click', function () {
      lkModal.classList.add('is-open');
      lkModal.setAttribute('aria-hidden', 'false');
    });
    qs('#lookup-close').addEventListener('click', closeLookup);
    lkModal.addEventListener('click', function (e) { if (e.target === lkModal) closeLookup(); });
    qs('#lookup-form').addEventListener('submit', handleLookupSubmit);

    applyLang('pt');
    loadCatalogData();
  });
})();
