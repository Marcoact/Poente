/* ==========================================================================
   POENTE — Guest Digital Welcome Book (QR Code Access)
   Uses header-gated RLS (`x-guide-code`) so scrapers cannot enumerate Wi-Fi.
   100% safe DOM construction via textContent (zero innerHTML).
   ========================================================================== */

(function () {
  'use strict';

  var SUPABASE_URL = window.POENTE_SB && window.POENTE_SB.url;
  var SUPABASE_KEY = window.POENTE_SB && window.POENTE_SB.publishableKey;

  var state = {
    lang: 'pt',
    code: '',
    slug: '',
    guide: null,
    property: null,
    wifiVisible: false
  };

  var COPY = {
    pt: {
      brandSub: 'Guia da Casa',
      gateTitle: 'Guia Digital da Casa',
      gateSub: 'Digitalize o QR Code na moldura da sala ou introduza o código de acesso que recebeu no check-in.',
      gateLabel: 'Código do Guia',
      gateBtn: 'Abrir Guia da Casa',
      checkin: 'Check-in',
      checkout: 'Check-out',
      wifiPass: 'Password:',
      show: 'Mostrar',
      hide: 'Ocultar',
      copyPass: 'Copiar Password',
      copied: 'Password copiada!',
      manual: 'Manual Rápido da Casa',
      manualSub: 'Tudo o que precisa para uma estadia tranquila.',
      supportEye: 'Equipa Local · 10 min',
      supportTitle: 'Precisa de ajuda?',
      supportSub: 'A nossa equipa familiar vive na zona e responde rapidamente.',
      waBtn: 'Falar por WhatsApp',
      tips: 'Curadoria Poente · O Melhor da Margem Sul',
      tipsSub: 'As nossas recomendações locais de praias, peixe fresco e compras.',
      concierge: 'Experiências & Concierge Local',
      conciergeSub: 'Reserve em 1 clique diretamente com a equipa Poente.',
      bookExtra: 'Pedir por WhatsApp',
      errInvalid: 'Código inválido ou guia inativo. Verifique o código na moldura da casa.',
      extras: [
        { title: 'Aula de Surf na Fonte da Telha', desc: 'Professor local, pranchas e fatos incluídos.' },
        { title: 'Tee Time · Golfe na Aroeira', desc: 'Marcação nos campos Pines Classic ou Challenge.' },
        { title: 'Chef em Casa & Churrasco', desc: 'Peixe fresco da Costa ou jantar familiar junto à piscina.' },
        { title: 'Transfer Aeroporto de Lisboa', desc: 'Motorista privado porta-a-porta (30 min).' }
      ]
    },
    en: {
      brandSub: 'House Guide',
      gateTitle: 'Digital Welcome Book',
      gateSub: 'Scan the QR Code in the living room frame or enter the access code received at check-in.',
      gateLabel: 'Guide Code',
      gateBtn: 'Open House Guide',
      checkin: 'Check-in',
      checkout: 'Check-out',
      wifiPass: 'Password:',
      show: 'Show',
      hide: 'Hide',
      copyPass: 'Copy Password',
      copied: 'Password copied!',
      manual: 'Quick House Manual',
      manualSub: 'Everything you need for a smooth, relaxing stay.',
      supportEye: 'Local Team · 10 min away',
      supportTitle: 'Need anything?',
      supportSub: 'Our family team lives right in the neighborhood and replies fast.',
      waBtn: 'Chat on WhatsApp',
      tips: 'Poente Picks · Best of the Coast',
      tipsSub: 'Our favorite quiet beaches, grilled fish spots, and local bakeries.',
      concierge: 'Local Experiences & Concierge',
      conciergeSub: 'Request in 1 click directly with the Poente team.',
      bookExtra: 'Request via WhatsApp',
      errInvalid: 'Invalid code or inactive guide. Please check the code on the house frame.',
      extras: [
        { title: 'Surf Lesson at Fonte da Telha', desc: 'Local instructor, boards, and wetsuits included.' },
        { title: 'Tee Time · Aroeira Golf', desc: 'Bookings on Pines Classic or Challenge courses.' },
        { title: 'Private Chef & Poolside BBQ', desc: 'Fresh Atlantic seafood dinner cooked at the villa.' },
        { title: 'Lisbon Airport Transfer', desc: 'Private door-to-door driver (30 min).' }
      ]
    }
  };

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

  function showToast(msg) {
    var t = qs('#guide-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-visible');
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove('is-visible'); }, 2400);
  }

  function showGateError(msg) {
    var box = qs('#guide-gate-alert');
    if (!msg) { box.hidden = true; box.textContent = ''; return; }
    box.textContent = msg;
    box.hidden = false;
  }

  function applyStaticCopy() {
    var c = COPY[state.lang] || COPY.pt;
    document.documentElement.lang = state.lang;
    qs('#g-brand-sub').textContent = c.brandSub;
    qs('#gate-title').textContent = c.gateTitle;
    qs('#gate-sub').textContent = c.gateSub;
    qs('#gate-code-label').textContent = c.gateLabel;
    qs('#gate-submit-btn').textContent = c.gateBtn;
    qs('#lbl-checkin').textContent = c.checkin;
    qs('#lbl-checkout').textContent = c.checkout;
    qs('#lbl-wifi-pass').textContent = c.wifiPass;
    qs('#g-wifi-toggle').textContent = state.wifiVisible ? c.hide : c.show;
    qs('#g-wifi-copy').textContent = c.copyPass;
    qs('#lbl-manual').textContent = c.manual;
    qs('#lbl-manual-sub').textContent = c.manualSub;
    qs('#lbl-support-eye').textContent = c.supportEye;
    qs('#lbl-support-title').textContent = c.supportTitle;
    qs('#lbl-support-sub').textContent = c.supportSub;
    qs('#g-wa-help').textContent = c.waBtn;
    qs('#lbl-tips').textContent = c.tips;
    qs('#lbl-tips-sub').textContent = c.tipsSub;
    qs('#lbl-concierge').textContent = c.concierge;
    qs('#lbl-concierge-sub').textContent = c.conciergeSub;

    qsa('[data-glang]').forEach(function (b) {
      var active = b.getAttribute('data-glang') === state.lang;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (state.guide && state.property) renderGuide();
  }

  async function loadGuideByCode(codeRaw, slugRaw) {
    showGateError('');
    var code = String(codeRaw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6 || !window.supabase || !SUPABASE_URL) {
      showGateError(COPY[state.lang].errInvalid);
      return;
    }

    // Dedicated client carrying x-guide-code header for header-gated RLS
    var guideClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { 'x-guide-code': code } }
    });

    var gRes = await guideClient
      .from('property_guides')
      .select('id, property_id, access_code, wifi_ssid, wifi_password, checkin_time, checkout_time, house_notes_pt, house_notes_en, emergency_phone, local_tips')
      .limit(1)
      .maybeSingle();

    if (gRes.error || !gRes.data) {
      showGateError(COPY[state.lang].errInvalid);
      return;
    }

    var pRes = await guideClient
      .from('properties')
      .select('id, slug, name, location_label_pt, location_label_en, description_pt, description_en, image_url')
      .eq('id', gRes.data.property_id)
      .maybeSingle();

    if (pRes.error || !pRes.data) {
      showGateError(COPY[state.lang].errInvalid);
      return;
    }

    if (slugRaw && pRes.data.slug !== slugRaw) {
      showGateError(COPY[state.lang].errInvalid);
      return;
    }

    state.code = code;
    state.slug = pRes.data.slug;
    state.guide = gRes.data;
    state.property = pRes.data;

    qs('#guide-gate-view').classList.add('is-hidden');
    qs('#guide-content-view').classList.remove('is-hidden');
    renderGuide();
  }

  function renderGuide() {
    var g = state.guide;
    var p = state.property;
    var c = COPY[state.lang] || COPY.pt;
    var isEn = state.lang === 'en';

    document.title = 'Poente — ' + p.name;
    var imgEl = qs('#g-img');
    imgEl.src = isSafeImageUrl(p.image_url) ? p.image_url : 'assets/images/villa-aroeira.svg';
    imgEl.alt = p.name;

    qs('#g-loc').textContent = isEn ? p.location_label_en : p.location_label_pt;
    qs('#g-name').textContent = p.name;
    qs('#g-desc').textContent = isEn ? p.description_en : p.description_pt;
    qs('#g-checkin').textContent = g.checkin_time || '16:00';
    qs('#g-checkout').textContent = g.checkout_time || '11:00';

    qs('#g-wifi-ssid').textContent = g.wifi_ssid;
    qs('#g-wifi-pass').textContent = state.wifiVisible ? g.wifi_password : '••••••••••••';
    qs('#g-wifi-toggle').textContent = state.wifiVisible ? c.hide : c.show;

    var notesWrap = qs('#g-notes');
    notesWrap.textContent = '';
    var rawNotes = isEn ? g.house_notes_en : g.house_notes_pt;
    String(rawNotes || '').split('\n').forEach(function (line) {
      var trimmed = line.trim();
      if (trimmed) notesWrap.appendChild(el('p', '', trimmed));
    });

    var digits = String(g.emergency_phone || '+351910000000').replace(/[^0-9]/g, '');
    qs('#g-tel-help').textContent = g.emergency_phone || '+351 910 000 000';
    qs('#g-tel-help').href = 'tel:+' + digits;
    qs('#g-wa-help').href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent('Olá Poente! Estou hospedado em ' + p.name + ' e preciso de ajuda.');

    // Local tips
    var tipsGrid = qs('#g-tips-grid');
    tipsGrid.textContent = '';
    var tips = Array.isArray(g.local_tips) ? g.local_tips : [];
    tips.forEach(function (tip) {
      var card = el('article', 'guide-tip-card');
      var top = el('div', 'guide-tip-top');
      top.appendChild(el('span', 'badge badge-ocean', tip.category || 'Local'));
      if (tip.distance) top.appendChild(el('span', 'cell-sub', tip.distance));
      card.appendChild(top);
      card.appendChild(el('h3', '', tip.title || ''));
      card.appendChild(el('p', '', isEn ? (tip.desc_en || tip.desc_pt || '') : (tip.desc_pt || '')));
      tipsGrid.appendChild(card);
    });

    // Concierge extras
    var conGrid = qs('#g-concierge-grid');
    conGrid.textContent = '';
    c.extras.forEach(function (ex) {
      var card = el('article', 'guide-tip-card');
      card.appendChild(el('h3', '', ex.title));
      card.appendChild(el('p', '', ex.desc));
      var link = el('a', 'btn btn-secondary btn-sm', c.bookExtra);
      link.href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent('Olá Poente! Estou em ' + p.name + ' e gostaria de saber mais sobre: ' + ex.title);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      card.appendChild(link);
      conGrid.appendChild(card);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    qsa('[data-glang]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.lang = b.getAttribute('data-glang');
        applyStaticCopy();
      });
    });

    qs('#g-wifi-toggle').addEventListener('click', function () {
      state.wifiVisible = !state.wifiVisible;
      if (state.guide) renderGuide();
    });

    qs('#g-wifi-copy').addEventListener('click', function () {
      if (!state.guide) return;
      var pass = state.guide.wifi_password;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pass).then(function () { showToast(COPY[state.lang].copied); });
      }
    });

    qs('#guide-code-form').addEventListener('submit', function (e) {
      e.preventDefault();
      loadGuideByCode(qs('#gate-code').value, '');
    });

    applyStaticCopy();

    var params = new URLSearchParams(window.location.search);
    var casa = params.get('casa') || '';
    var codigo = params.get('codigo') || '';
    if (codigo) {
      qs('#gate-code').value = codigo;
      loadGuideByCode(codigo, casa);
    }
  });
})();
