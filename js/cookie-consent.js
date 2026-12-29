/* ==========================================================================
   POENTE — EU ePrivacy & GDPR Cookie / LocalStorage Consent Manager
   Compliant with:
   * Directive 2002/58/EC (ePrivacy) & Portuguese Lei n.º 41/2004
   * GDPR Art. 7 & DSA Art. 25 (Zero dark patterns: equal visual prominence
     for "Apenas Essenciais" and "Aceitar Todos", granular opt-in, 1-click reopen)
   * 100% safe DOM construction (createElement + textContent, zero innerHTML)
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'poente_eu_cookie_v1';
  var MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000; // 6 months

  var COPY = {
    pt: {
      title: 'Privacidade & Cookies (UE)',
      desc: 'Não usamos cookies publicitários nem rastreadores de terceiros. Utilizamos apenas armazenamento técnico essencial para autenticação/segurança e, se autorizar, para memorizar preferências de idioma.',
      policyLink: 'Política de Privacidade & Cookies',
      essentialOnly: 'Apenas Essenciais',
      acceptAll: 'Aceitar Todos',
      customize: 'Configurar',
      modalTitle: 'Preferências de Privacidade e Armazenamento',
      modalSub: 'Pode alterar ou retirar o seu consentimento a qualquer momento (Art. 7.º, n.º 3 do RGPD).',
      cat1Title: 'Estritamente Necessários (Sempre Ativos)',
      cat1Desc: 'Indispensáveis para manter a sessão segura na sua conta (JWT) e guardar esta escolha de privacidade. Isentos de consentimento nos termos da Lei n.º 41/2004.',
      cat2Title: 'Preferências Funcionais (Opcional)',
      cat2Desc: 'Permite memorizar o seu idioma preferido (PT/EN) entre visitas.',
      savePrefs: 'Guardar Preferências',
      alwaysOn: 'Sempre ativo'
    },
    en: {
      title: 'EU Privacy & Cookies',
      desc: 'We use zero advertising cookies or third-party trackers. We only use strictly necessary technical storage for authentication/security and, if you opt in, to remember language preferences.',
      policyLink: 'Privacy & Cookie Policy',
      essentialOnly: 'Essential Only',
      acceptAll: 'Accept All',
      customize: 'Customize',
      modalTitle: 'Privacy & Local Storage Preferences',
      modalSub: 'You may change or withdraw your consent at any time (GDPR Art. 7(3)).',
      cat1Title: 'Strictly Necessary (Always Active)',
      cat1Desc: 'Required to maintain secure account authentication (JWT) and save this privacy choice.',
      cat2Title: 'Functional Preferences (Optional)',
      cat2Desc: 'Allows remembering your preferred language (PT/EN) across visits.',
      savePrefs: 'Save Preferences',
      alwaysOn: 'Always active'
    }
  };

  function getLang() {
    var l = (document.documentElement.lang || 'pt').toLowerCase();
    return l.indexOf('en') === 0 ? 'en' : 'pt';
  }

  function t(key) {
    var dict = COPY[getLang()] || COPY.pt;
    return dict[key] || COPY.pt[key] || '';
  }

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = String(txt);
    return n;
  }

  function readConsent() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.savedAt || (Date.now() - parsed.savedAt) > MAX_AGE_MS) {
        window.localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function writeConsent(functionalAllowed) {
    var payload = {
      version: '2026.1',
      essential: true,
      functional: Boolean(functionalAllowed),
      savedAt: Date.now()
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      if (!functionalAllowed) {
        window.localStorage.removeItem('poente_pref_lang');
      }
    } catch (e) {
      // Ignore storage quota / private mode errors
    }
    return payload;
  }

  var bannerEl = null;
  var modalEl = null;
  var funcCheckbox = null;

  function hideBanner() {
    if (bannerEl) bannerEl.classList.add('is-hidden');
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove('is-open');
    modalEl.setAttribute('aria-hidden', 'true');
  }

  function openModal() {
    if (!modalEl) buildModal();
    var current = readConsent();
    if (funcCheckbox) {
      funcCheckbox.checked = Boolean(current && current.functional);
    }
    modalEl.classList.add('is-open');
    modalEl.setAttribute('aria-hidden', 'false');
  }

  function buildBanner() {
    bannerEl = el('aside', 'eu-cookie-banner');
    bannerEl.setAttribute('role', 'region');
    bannerEl.setAttribute('aria-label', t('title'));

    var inner = el('div', 'eu-cookie-inner');
    var copyWrap = el('div', 'eu-cookie-copy');
    var heading = el('strong', 'eu-cookie-title', t('title'));
    var p = el('p', 'eu-cookie-text', t('desc') + ' ');
    var link = el('a', 'eu-cookie-link', t('policyLink'));
    link.href = 'legal.html#cookies';
    p.appendChild(link);
    copyWrap.appendChild(heading);
    copyWrap.appendChild(p);

    // Equal-prominence buttons (CNPD / EDPB / DSA Art. 25 compliance)
    var actions = el('div', 'eu-cookie-actions');
    var btnConfig = el('button', 'btn btn-ghost btn-sm', t('customize'));
    btnConfig.type = 'button';
    btnConfig.addEventListener('click', openModal);

    var btnEssential = el('button', 'btn btn-secondary btn-sm', t('essentialOnly'));
    btnEssential.type = 'button';
    btnEssential.addEventListener('click', function () {
      writeConsent(false);
      hideBanner();
    });

    var btnAll = el('button', 'btn btn-secondary btn-sm eu-cookie-accept', t('acceptAll'));
    btnAll.type = 'button';
    btnAll.addEventListener('click', function () {
      writeConsent(true);
      hideBanner();
    });

    actions.appendChild(btnConfig);
    actions.appendChild(btnEssential);
    actions.appendChild(btnAll);

    inner.appendChild(copyWrap);
    inner.appendChild(actions);
    bannerEl.appendChild(inner);
    document.body.appendChild(bannerEl);
  }

  function buildModal() {
    modalEl = el('div', 'modal-overlay');
    modalEl.setAttribute('aria-hidden', 'true');

    var dialog = el('div', 'modal-dialog pw-modal-card');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    var closeBtn = el('button', 'modal-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.addEventListener('click', closeModal);

    var h2 = el('h2', '', t('modalTitle'));
    h2.style.marginTop = '0';
    var sub = el('p', 'card-sub', t('modalSub'));

    var box1 = el('div', 'cookie-pref-row');
    var b1Head = el('div', 'cookie-pref-head');
    b1Head.appendChild(el('strong', '', t('cat1Title')));
    b1Head.appendChild(el('span', 'badge badge-pine', t('alwaysOn')));
    box1.appendChild(b1Head);
    box1.appendChild(el('p', '', t('cat1Desc')));

    var box2 = el('div', 'cookie-pref-row');
    var b2Head = el('label', 'cookie-pref-head');
    b2Head.setAttribute('for', 'eu-cookie-func-chk');
    b2Head.appendChild(el('strong', '', t('cat2Title')));
    funcCheckbox = document.createElement('input');
    funcCheckbox.type = 'checkbox';
    funcCheckbox.id = 'eu-cookie-func-chk';
    b2Head.appendChild(funcCheckbox);
    box2.appendChild(b2Head);
    box2.appendChild(el('p', '', t('cat2Desc')));

    var btnRow = el('div', 'eu-cookie-modal-btns');
    var btnSave = el('button', 'btn btn-primary btn-sm', t('savePrefs'));
    btnSave.type = 'button';
    btnSave.addEventListener('click', function () {
      writeConsent(Boolean(funcCheckbox && funcCheckbox.checked));
      closeModal();
      hideBanner();
    });

    var btnOnlyEss = el('button', 'btn btn-secondary btn-sm', t('essentialOnly'));
    btnOnlyEss.type = 'button';
    btnOnlyEss.addEventListener('click', function () {
      writeConsent(false);
      closeModal();
      hideBanner();
    });

    btnRow.appendChild(btnOnlyEss);
    btnRow.appendChild(btnSave);

    dialog.appendChild(closeBtn);
    dialog.appendChild(h2);
    dialog.appendChild(sub);
    dialog.appendChild(box1);
    dialog.appendChild(box2);
    dialog.appendChild(btnRow);
    modalEl.appendChild(dialog);

    modalEl.addEventListener('click', function (e) {
      if (e.target === modalEl) closeModal();
    });

    document.body.appendChild(modalEl);
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!readConsent()) {
      buildBanner();
    }

    document.addEventListener('click', function (e) {
      var trg = e.target && e.target.closest && e.target.closest('[data-open-cookies]');
      if (trg) {
        e.preventDefault();
        openModal();
      }
    });
  });

  window.POENTE_COOKIES = {
    openPreferences: openModal,
    getConsent: readConsent
  };
})();
