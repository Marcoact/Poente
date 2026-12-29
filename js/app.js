/* ==========================================================================
   POENTE — Interactive Application Logic
   Plain JS (no ES modules) for full compatibility with file:// & HTTP
   ========================================================================== */

(function () {
  'use strict';

  var DATA = window.POENTE_DATA;
  var I18N = window.POENTE_I18N;
  var SB = window.POENTE_SB && window.POENTE_SB.client;

  var state = {
    lang: 'pt',
    properties: DATA.PROPERTIES.slice(),
    sim: {
      zone: 'aroeira',
      typology: 't3',
      extras: ['pool', 'garden'],
      strategy: 'year_round'
    },
    portfolioFilter: 'all',
    portalTab: 'revenue',
    ownerBlockedDays: {},
    formMode: 'owner',
    contextNote: '',
    lastSummary: ''
  };

  // Load saved language safely
  try {
    var savedLang = window.localStorage.getItem('poente_lang');
    if (savedLang === 'pt' || savedLang === 'en') {
      state.lang = savedLang;
    }
  } catch (e) {
    // ignore storage errors
  }

  // Copy initial owner-blocked days from data
  Object.keys(DATA.PORTAL.defaultStatuses).forEach(function (day) {
    if (DATA.PORTAL.defaultStatuses[day] === 'owner') {
      state.ownerBlockedDays[day] = true;
    }
  });

  function t(key) {
    var pack = I18N[state.lang] || I18N.pt;
    return pack[key] !== undefined ? pack[key] : (I18N.pt[key] || key);
  }

  function formatEUR(num) {
    try {
      return new Intl.NumberFormat('pt-PT', {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: 0
      }).format(num);
    } catch (e) {
      return Math.round(num).toLocaleString() + ' €';
    }
  }

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  function qsa(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function isSafeImageUrl(url) {
    if (typeof url !== 'string') return false;
    return /^(assets\/images\/[a-zA-Z0-9._-]+|https:\/\/[a-zA-Z0-9.-]+\/.+)$/.test(url);
  }

  function renderSafeEmText(el, val) {
    el.textContent = '';
    var parts = String(val).split(/(<em>.*?<\/em>)/i);
    parts.forEach(function (part) {
      var emMatch = /^<em>(.*)<\/em>$/i.exec(part);
      if (emMatch) {
        var em = document.createElement('em');
        em.textContent = emMatch[1];
        el.appendChild(em);
      } else if (part) {
        el.appendChild(document.createTextNode(part));
      }
    });
  }

  /* ------------------------------------------------------------------------
     i18n Translation Application
     ------------------------------------------------------------------------ */
  function applyLanguage(lang) {
    state.lang = lang;
    document.documentElement.lang = lang;
    document.title = t('meta.title');

    try {
      window.localStorage.setItem('poente_lang', lang);
    } catch (e) {
      // ignore
    }

    qsa('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var val = t(key);
      if (el.getAttribute('data-i18n-html') === 'true') {
        renderSafeEmText(el, val);
      } else {
        el.textContent = val;
      }
    });

    qsa('[data-i18n-placeholder]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-placeholder');
      el.setAttribute('placeholder', t(key));
    });

    qsa('.lang-btn').forEach(function (btn) {
      var isMatch = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });

    renderSimulator();
    renderPortalRevenue();
    renderPortalInspections();
    renderPortalCalendar();
    renderPortfolio();
    renderFaq();
  }

  /* ------------------------------------------------------------------------
     Header & Mobile Drawer
     ------------------------------------------------------------------------ */
  function initHeader() {
    var header = qs('.site-header');
    var toggle = qs('.menu-toggle');
    var drawer = qs('#mobile-drawer');
    var closeBtn = qs('.drawer-close');
    var backdrop = qs('.mobile-drawer-backdrop');

    function onScroll() {
      if (!header) return;
      header.classList.toggle('is-scrolled', window.scrollY > 24);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    function openDrawer() {
      if (!drawer) return;
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
      document.body.style.overflow = 'hidden';
    }

    function closeDrawer() {
      if (!drawer) return;
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }

    if (toggle) toggle.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    if (backdrop) backdrop.addEventListener('click', closeDrawer);

    qsa('.mobile-nav a, .mobile-drawer-footer a').forEach(function (link) {
      link.addEventListener('click', closeDrawer);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeDrawer();
        closePropertyModal();
      }
    });

    qsa('.lang-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyLanguage(btn.getAttribute('data-lang'));
      });
    });
  }

  /* ------------------------------------------------------------------------
     Revenue Simulator
     ------------------------------------------------------------------------ */
  function renderSimulator() {
    var res = DATA.calculateEstimate(state.sim);

    var rangeEl = qs('#sim-range');
    var netEl = qs('#sim-net');
    var rateEl = qs('#sim-rate');
    var occEl = qs('#sim-occ');
    var barSummer = qs('#bar-summer');
    var barShoulder = qs('#bar-shoulder');
    var barWinter = qs('#bar-winter');
    var valSummer = qs('#val-summer');
    var valShoulder = qs('#val-shoulder');
    var valWinter = qs('#val-winter');

    if (rangeEl) rangeEl.textContent = formatEUR(res.lowGross) + ' – ' + formatEUR(res.highGross);
    if (netEl) netEl.textContent = formatEUR(res.netOwner) + ' ' + t('js.perYear');
    if (rateEl) rateEl.textContent = formatEUR(res.highRate);
    if (occEl) occEl.textContent = res.occupancyPct + ' %';

    var maxPart = Math.max(res.summerGross, res.shoulderGross, res.winterGross, 1);
    if (barSummer) barSummer.style.width = Math.round((res.summerGross / maxPart) * 100) + '%';
    if (barShoulder) barShoulder.style.width = Math.round((res.shoulderGross / maxPart) * 100) + '%';
    if (barWinter) barWinter.style.width = Math.round((res.winterGross / maxPart) * 100) + '%';

    if (valSummer) valSummer.textContent = formatEUR(res.summerGross);
    if (valShoulder) valShoulder.textContent = formatEUR(res.shoulderGross);
    if (valWinter) valWinter.textContent = formatEUR(res.winterGross);
  }

  function initSimulator() {
    var zoneSelect = qs('#sim-zone');
    if (zoneSelect) {
      zoneSelect.addEventListener('change', function () {
        state.sim.zone = zoneSelect.value;
        renderSimulator();
      });
    }

    qsa('[data-sim-typo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.sim.typology = btn.getAttribute('data-sim-typo');
        qsa('[data-sim-typo]').forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderSimulator();
      });
    });

    qsa('[data-sim-extra]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var extra = chip.getAttribute('data-sim-extra');
        var idx = state.sim.extras.indexOf(extra);
        if (idx >= 0) {
          state.sim.extras.splice(idx, 1);
          chip.classList.remove('is-active');
          chip.setAttribute('aria-pressed', 'false');
        } else {
          state.sim.extras.push(extra);
          chip.classList.add('is-active');
          chip.setAttribute('aria-pressed', 'true');
        }
        renderSimulator();
      });
    });

    qsa('[data-sim-strategy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.sim.strategy = btn.getAttribute('data-sim-strategy');
        qsa('[data-sim-strategy]').forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderSimulator();
      });
    });

    var ctaBtn = qs('#sim-cta');
    if (ctaBtn) {
      ctaBtn.addEventListener('click', function () {
        var res = DATA.calculateEstimate(state.sim);
        var zoneLabel = zoneSelect ? zoneSelect.options[zoneSelect.selectedIndex].text : state.sim.zone;
        var summary = t('js.contextSim') + ': ' + zoneLabel + ' · ' + state.sim.typology.toUpperCase() +
          ' · ' + formatEUR(res.lowGross) + '–' + formatEUR(res.highGross) + ' ' + t('js.perYear');

        setFormMode('owner');
        setContextBanner(summary);

        var fZone = qs('#f-zone');
        var fTypo = qs('#f-typo');
        if (fZone) fZone.value = state.sim.zone;
        if (fTypo) fTypo.value = state.sim.typology;

        scrollToContact();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Plan Buttons -> Contact Form Pre-fill
     ------------------------------------------------------------------------ */
  function initPlans() {
    qsa('[data-select-plan]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var plan = btn.getAttribute('data-select-plan');
        setFormMode('owner');
        var planSelect = qs('#f-plan');
        if (planSelect) {
          planSelect.value = plan;
          var label = planSelect.options[planSelect.selectedIndex].text;
          setContextBanner(t('js.contextPlan') + ': ' + label);
        }
        scrollToContact();
      });
    });
  }

  /* ------------------------------------------------------------------------
     Owner Portal Preview
     ------------------------------------------------------------------------ */
  function renderPortalRevenue() {
    var container = qs('#portal-monthly-bars');
    if (!container) return;
    var items = DATA.PORTAL.monthly;
    var maxVal = 0;
    items.forEach(function (m) {
      if (m.val > maxVal) maxVal = m.val;
    });

    container.textContent = '';
    items.forEach(function (m) {
      var col = document.createElement('div');
      col.className = 'm-bar-col';

      var val = document.createElement('span');
      val.className = 'm-bar-value';
      val.textContent = (m.val / 1000).toFixed(1).replace('.', ',') + 'k';

      var fill = document.createElement('div');
      fill.className = 'm-bar-fill' + (m.peak ? ' peak' : '');
      fill.style.height = Math.max(14, Math.round((m.val / maxVal) * 112)) + 'px';
      fill.setAttribute('title', m[state.lang] + ': ' + formatEUR(m.val));

      var label = document.createElement('span');
      label.className = 'm-bar-label';
      label.textContent = m[state.lang];

      col.appendChild(val);
      col.appendChild(fill);
      col.appendChild(label);
      container.appendChild(col);
    });
  }

  function renderPortalInspections() {
    var list = qs('#portal-inspection-list');
    if (!list) return;
    list.textContent = '';

    DATA.PORTAL.inspections.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'inspection-row';

      var dateEl = document.createElement('div');
      dateEl.className = 'insp-date';
      dateEl.textContent = item.date[state.lang];

      var textWrap = document.createElement('div');
      var titleEl = document.createElement('div');
      titleEl.className = 'insp-title';
      titleEl.textContent = item.title[state.lang];
      var descEl = document.createElement('div');
      descEl.className = 'insp-desc';
      descEl.textContent = item.desc[state.lang];
      textWrap.appendChild(titleEl);
      textWrap.appendChild(descEl);

      var badge = document.createElement('span');
      badge.className = 'status-pill status-' + item.status;
      badge.textContent = item.statusLabel[state.lang];

      row.appendChild(dateEl);
      row.appendChild(textWrap);
      row.appendChild(badge);
      list.appendChild(row);
    });
  }

  function renderPortalCalendar() {
    var grid = qs('#portal-cal-grid');
    if (!grid) return;
    grid.textContent = '';

    var dows = state.lang === 'en'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

    dows.forEach(function (d) {
      var el = document.createElement('div');
      el.className = 'cal-dow';
      el.textContent = d;
      grid.appendChild(el);
    });

    for (var i = 0; i < DATA.PORTAL.calendarOffset; i++) {
      var empty = document.createElement('div');
      empty.className = 'cal-day is-empty';
      grid.appendChild(empty);
    }

    for (var day = 1; day <= DATA.PORTAL.calendarDays; day++) {
      var baseStatus = DATA.PORTAL.defaultStatuses[day];
      var isOwner = !!state.ownerBlockedDays[day];
      var isLocked = baseStatus === 'booked' || baseStatus === 'clean';

      var btn = document.createElement(isLocked ? 'div' : 'button');
      if (!isLocked) btn.type = 'button';

      var cls = 'cal-day';
      var smallText = '';
      if (baseStatus === 'booked') {
        cls += ' is-booked';
        smallText = t('js.bookedShort');
      } else if (baseStatus === 'clean') {
        cls += ' is-clean';
        smallText = t('js.cleanShort');
      } else if (isOwner) {
        cls += ' is-owner is-interactive';
        smallText = t('js.ownerShort');
      } else {
        cls += ' is-interactive';
      }

      btn.className = cls;
      var numSpan = document.createElement('span');
      numSpan.textContent = String(day);
      btn.appendChild(numSpan);

      if (smallText) {
        var sm = document.createElement('small');
        sm.textContent = smallText;
        btn.appendChild(sm);
      }

      if (!isLocked) {
        (function (dNum) {
          btn.setAttribute('aria-pressed', isOwner ? 'true' : 'false');
          btn.addEventListener('click', function () {
            if (state.ownerBlockedDays[dNum]) {
              delete state.ownerBlockedDays[dNum];
            } else {
              state.ownerBlockedDays[dNum] = true;
            }
            renderPortalCalendar();
          });
        })(day);
      }

      grid.appendChild(btn);
    }
  }

  function initPortal() {
    qsa('.portal-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var target = tab.getAttribute('data-portal-tab');
        state.portalTab = target;

        qsa('.portal-tab').forEach(function (tb) {
          var active = tb === tab;
          tb.classList.toggle('is-active', active);
          tb.setAttribute('aria-selected', active ? 'true' : 'false');
        });

        qsa('.portal-panel').forEach(function (panel) {
          panel.classList.toggle('is-active', panel.id === 'portal-panel-' + target);
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Portfolio & Property Modal
     ------------------------------------------------------------------------ */
  function renderPortfolio() {
    var grid = qs('#portfolio-grid');
    if (!grid) return;
    grid.textContent = '';

    var items = state.properties.filter(function (p) {
      return state.portfolioFilter === 'all' || p.zone === state.portfolioFilter;
    });

    items.forEach(function (prop) {
      var card = document.createElement('article');
      card.className = 'property-card';

      var media = document.createElement('div');
      media.className = 'property-media';
      var img = document.createElement('img');
      img.src = prop.image;
      img.alt = prop.title[state.lang] + ' — ' + prop.location[state.lang];
      img.loading = 'lazy';
      var tag = document.createElement('span');
      tag.className = 'property-tag';
      tag.textContent = prop.badge[state.lang];
      media.appendChild(img);
      media.appendChild(tag);

      var body = document.createElement('div');
      body.className = 'property-body';

      var loc = document.createElement('div');
      loc.className = 'property-loc';
      loc.textContent = prop.location[state.lang];

      var h3 = document.createElement('h3');
      h3.textContent = prop.title[state.lang];

      var specs = document.createElement('div');
      specs.className = 'property-specs';
      specs.textContent = prop.bedrooms + ' ' + t('js.bedrooms') + ' · ' + prop.guests + ' ' + t('js.guests');

      var footer = document.createElement('div');
      footer.className = 'property-footer';

      var rate = document.createElement('div');
      rate.className = 'property-rate';
      var strong = document.createElement('strong');
      strong.textContent = formatEUR(prop.rate);
      var unit = document.createElement('span');
      unit.textContent = ' ' + t('modal.rateUnit').split('(')[0].trim();
      rate.appendChild(strong);
      rate.appendChild(unit);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.textContent = t('js.details');
      btn.addEventListener('click', function () {
        openPropertyModal(prop);
      });

      footer.appendChild(rate);
      footer.appendChild(btn);

      body.appendChild(loc);
      body.appendChild(h3);
      body.appendChild(specs);
      body.appendChild(footer);

      card.appendChild(media);
      card.appendChild(body);
      grid.appendChild(card);
    });
  }

  function initPortfolioFilters() {
    qsa('.filter-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.portfolioFilter = btn.getAttribute('data-filter');
        qsa('.filter-btn').forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderPortfolio();
      });
    });
  }

  function openPropertyModal(prop) {
    var overlay = qs('#property-modal');
    if (!overlay) return;

    qs('#modal-img').src = prop.image;
    qs('#modal-img').alt = prop.title[state.lang];
    qs('#modal-loc').textContent = prop.location[state.lang];
    qs('#modal-title').textContent = prop.title[state.lang];
    qs('#modal-desc').textContent = prop.description[state.lang];
    qs('#modal-rate').textContent = formatEUR(prop.rate);
    qs('#modal-specs').textContent = prop.bedrooms + ' ' + t('js.bedrooms') + ' · ' + prop.guests + ' ' + t('js.guests');

    var amWrap = qs('#modal-amenities');
    amWrap.textContent = '';
    prop.amenities[state.lang].forEach(function (am) {
      var span = document.createElement('span');
      span.textContent = am;
      amWrap.appendChild(span);
    });

    var modalCta = qs('#modal-cta');
    modalCta.onclick = function () {
      closePropertyModal();
      window.location.href = 'reservar.html?casa=' + encodeURIComponent(prop.id);
    };

    overlay.classList.add('is-open');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closePropertyModal() {
    var overlay = qs('#property-modal');
    if (!overlay || !overlay.classList.contains('is-open')) return;
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function initModal() {
    var overlay = qs('#property-modal');
    var closeBtn = qs('#modal-close');
    if (closeBtn) closeBtn.addEventListener('click', closePropertyModal);
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closePropertyModal();
      });
    }
  }

  /* ------------------------------------------------------------------------
     FAQ Accordion
     ------------------------------------------------------------------------ */
  function renderFaq() {
    var list = qs('#faq-list');
    if (!list) return;
    list.textContent = '';

    DATA.FAQS.forEach(function (item, idx) {
      var wrap = document.createElement('div');
      wrap.className = 'faq-item' + (idx === 0 ? ' is-open' : '');

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'faq-trigger';
      btn.setAttribute('aria-expanded', idx === 0 ? 'true' : 'false');
      btn.setAttribute('aria-controls', 'faq-panel-' + idx);

      var qSpan = document.createElement('span');
      qSpan.textContent = item.q[state.lang];

      var chev = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      chev.setAttribute('viewBox', '0 0 24 24');
      chev.setAttribute('fill', 'none');
      chev.setAttribute('stroke', 'currentColor');
      chev.setAttribute('stroke-width', '2');
      chev.setAttribute('stroke-linecap', 'round');
      chev.setAttribute('stroke-linejoin', 'round');
      chev.setAttribute('class', 'faq-chevron');
      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'm6 9 6 6 6-6');
      chev.appendChild(path);

      btn.appendChild(qSpan);
      btn.appendChild(chev);

      var panel = document.createElement('div');
      panel.className = 'faq-panel';
      panel.id = 'faq-panel-' + idx;
      var inner = document.createElement('div');
      inner.className = 'faq-panel-inner';
      inner.textContent = item.a[state.lang];
      panel.appendChild(inner);

      btn.addEventListener('click', function () {
        var isOpen = wrap.classList.contains('is-open');
        qsa('.faq-item', list).forEach(function (other) {
          other.classList.remove('is-open');
          qs('.faq-trigger', other).setAttribute('aria-expanded', 'false');
          qs('.faq-panel', other).style.maxHeight = '0px';
        });
        if (!isOpen) {
          wrap.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
          panel.style.maxHeight = inner.scrollHeight + 'px';
        }
      });

      wrap.appendChild(btn);
      wrap.appendChild(panel);
      list.appendChild(wrap);

      if (idx === 0) {
        panel.style.maxHeight = inner.scrollHeight + 24 + 'px';
      }
    });
  }

  /* ------------------------------------------------------------------------
     Owner Evaluation Contact Form
     ------------------------------------------------------------------------ */
  function scrollToContact() {
    var sec = qs('#contacto');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function setFormMode() {
    state.formMode = 'owner';
  }

  function setContextBanner(text) {
    state.contextNote = text;
    var banner = qs('#context-banner');
    var label = qs('#context-banner-text');
    if (!banner || !label) return;
    if (text) {
      label.textContent = text;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function initContactForm() {
    var form = qs('#contact-form');
    var successBox = qs('#form-success');
    var clearBtn = qs('#context-clear');
    var copyBtn = qs('#copy-summary-btn');
    var waLink = qs('#summary-wa-link');
    var resetBtn = qs('#new-inquiry-btn');

    qsa('.mode-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setFormMode(btn.getAttribute('data-form-mode'));
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        setContextBanner('');
      });
    }

    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var nameInput = qs('#f-name');
        var emailInput = qs('#f-email');
        var phoneInput = qs('#f-phone');
        var msgInput = qs('#f-message');
        var submitBtn = qs('button[type="submit"]', form);

        var valid = true;
        var nameWrap = nameInput.closest('.form-field');
        var emailWrap = emailInput.closest('.form-field');

        if (!nameInput.value.trim()) {
          nameWrap.classList.add('has-error');
          qs('.field-error', nameWrap).textContent = t('js.errName');
          valid = false;
        } else {
          nameWrap.classList.remove('has-error');
          qs('.field-error', nameWrap).textContent = '';
        }

        var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim());
        if (!emailOk) {
          emailWrap.classList.add('has-error');
          qs('.field-error', emailWrap).textContent = t('js.errEmail');
          valid = false;
        } else {
          emailWrap.classList.remove('has-error');
          qs('.field-error', emailWrap).textContent = '';
        }

        var privChk = qs('#f-privacy');
        var mktChk = qs('#f-marketing');
        var privErr = qs('#f-privacy-err');
        if (privChk && !privChk.checked) {
          if (privErr) privErr.textContent = t('js.errPrivacy');
          valid = false;
        } else if (privErr) {
          privErr.textContent = '';
        }

        if (!valid) return;

        // Bot honeypot trap: if hidden field is filled, silently fake success without touching DB
        var hp = qs('#f-website');
        if (hp && hp.value.trim() !== '') {
          form.classList.add('is-hidden');
          successBox.hidden = false;
          return;
        }

        var lines = [];
        lines.push('Poente — ' + t('form.ownerTitle'));
        lines.push('Nome: ' + nameInput.value.trim());
        lines.push('E-mail: ' + emailInput.value.trim());
        if (phoneInput.value.trim()) lines.push('Telefone: ' + phoneInput.value.trim());

        var z = qs('#f-zone');
        var ty = qs('#f-typo');
        var pl = qs('#f-plan');
        var al = qs('#f-al');
        lines.push('Zona: ' + z.options[z.selectedIndex].text);
        lines.push('Tipologia: ' + ty.value.toUpperCase());
        lines.push('Plano: ' + pl.options[pl.selectedIndex].text);
        lines.push('AL: ' + al.options[al.selectedIndex].text);

        var dbPayload = {
          inquiry_type: 'owner',
          full_name: nameInput.value.trim(),
          email: emailInput.value.trim(),
          phone: phoneInput.value.trim() || null,
          zone: z.value,
          typology: ty.value,
          plan_interest: pl.value,
          al_status: al.value,
          simulator_summary: state.contextNote || null,
          message: msgInput.value.trim() || null,
          terms_version: '2026.1',
          privacy_accepted: true,
          marketing_opt_in: Boolean(mktChk && mktChk.checked),
          status: 'new',
          converted_client_id: null
        };

        if (state.contextNote) lines.push(state.contextNote);
        if (msgInput.value.trim()) lines.push('Mensagem: ' + msgInput.value.trim());

        // Write-only INSERT to Supabase (NO .select() because anon has no SELECT policy on inquiries)
        var savedToDb = false;
        if (SB) {
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = t('js.sending');
          }
          try {
            var dbRes = await SB.from('inquiries').insert([dbPayload]);
            if (!dbRes.error) {
              savedToDb = true;
            }
          } catch (err) {
            savedToDb = false;
          }
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = t('form.submit');
          }
        }

        var subEl = qs('[data-i18n="form.success.sub"]', successBox);
        if (subEl) {
          subEl.textContent = savedToDb ? t('form.success.sub') : t('js.formFallbackLocal');
        }

        var summaryText = lines.join('\n');
        state.lastSummary = summaryText;

        qs('#summary-output').textContent = summaryText;
        if (waLink) {
          waLink.href = 'https://wa.me/' + DATA.CONFIG.whatsappNumber + '?text=' + encodeURIComponent(summaryText);
        }

        form.classList.add('is-hidden');
        successBox.hidden = false;
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = state.lastSummary;
        function markCopied() {
          var old = t('form.copy');
          copyBtn.textContent = t('form.copied');
          setTimeout(function () {
            copyBtn.textContent = old;
          }, 1800);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markCopied).catch(markCopied);
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (err) { /* ignore */ }
          document.body.removeChild(ta);
          markCopied();
        }
      });
    }

    if (resetBtn && form && successBox) {
      resetBtn.addEventListener('click', function () {
        form.reset();
        setContextBanner('');
        successBox.hidden = true;
        form.classList.remove('is-hidden');
      });
    }

    // Update floating WhatsApp link with config number
    var waFloat = qs('.wa-float');
    if (waFloat) {
      waFloat.href = 'https://wa.me/' + DATA.CONFIG.whatsappNumber + '?text=' + encodeURIComponent('Olá Poente! Gostaria de falar sobre gestão de uma moradia.');
    }
  }

  /* ------------------------------------------------------------------------
     Scroll Reveal
     ------------------------------------------------------------------------ */
  function initReveal() {
    var nodes = qsa('.reveal');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window)) {
      nodes.forEach(function (n) { n.classList.add('is-visible'); });
      return;
    }

    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });

    nodes.forEach(function (n) { obs.observe(n); });
  }

  /* ------------------------------------------------------------------------
     Load Published Properties from Supabase (graceful fallback to data.js)
     ------------------------------------------------------------------------ */
  async function loadPublishedProperties() {
    if (!SB) return;
    try {
      var res = await SB
        .from('properties')
        .select('id,slug,name,zone,location_label_pt,location_label_en,typology,bedrooms,max_guests,nightly_rate_eur,image_url,description_pt,description_en,amenities_pt,amenities_en,is_sample')
        .eq('is_published', true)
        .order('id');

      if (!res.error && res.data && res.data.length > 0) {
        state.properties = res.data.map(function (row) {
          return {
            id: row.slug,
            zone: row.zone === 'fonte_telha' ? 'caparica' : row.zone,
            image: isSafeImageUrl(row.image_url) ? row.image_url : 'assets/images/villa-aroeira.svg',
            rate: Number(row.nightly_rate_eur || 0),
            bedrooms: row.bedrooms,
            guests: row.max_guests,
            title: { pt: row.name, en: row.name },
            location: { pt: row.location_label_pt, en: row.location_label_en },
            badge: {
              pt: row.is_sample ? 'Exemplo · Portfólio' : 'Disponível · Direta',
              en: row.is_sample ? 'Sample · Portfolio' : 'Available · Direct'
            },
            description: { pt: row.description_pt, en: row.description_en },
            amenities: {
              pt: Array.isArray(row.amenities_pt) ? row.amenities_pt : [],
              en: Array.isArray(row.amenities_en) ? row.amenities_en : []
            }
          };
        });

        renderPortfolio();
      }
    } catch (err) {
      // Keep local fallback silently
    }
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.addEventListener('DOMContentLoaded', function () {
    initHeader();
    initSimulator();
    initPlans();
    initPortal();
    initPortfolioFilters();
    initModal();
    initContactForm();
    applyLanguage(state.lang);
    initReveal();
    loadPublishedProperties();
  });
})();
