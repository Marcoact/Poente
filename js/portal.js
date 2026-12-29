/* ==========================================================================
   POENTE — EU Account Registration, Owner Portal & GDPR Self-Service Center
   Compliant with Regulation (EU) 2016/679 (GDPR / RGPD) & Lei n.º 58/2019:
   * Granular unchecked signup consents (18+, Terms/Privacy, optional Marketing)
   * Strong password policy (Art. 32 GDPR: >=10 chars, upper, lower, digit)
   * Art. 15 & 20: Instant machine-readable JSON personal data export
   * Art. 16 & 7(3): Self-service profile rectification & 1-click marketing opt-out
   * Art. 17: Permanent self-service account & PII erasure
   * 100% safe DOM construction via textContent (zero innerHTML)
   ========================================================================== */

(function () {
  'use strict';

  var sb = window.POENTE_SB && window.POENTE_SB.client;

  var now = new Date();
  var state = {
    authMode: 'login',
    activeTab: 'dashboard',
    failedLogins: 0,
    lockoutUntil: 0,
    user: null,
    clientRow: null,
    consents: [],
    myBookings: [],
    properties: [],
    selectedPropId: null,
    year: now.getFullYear(),
    month: now.getMonth(), // 0-11
    calendarEntries: [],
    inspections: []
  };

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function fmtEUR(val) {
    var num = Number(val || 0);
    try {
      return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(num);
    } catch (e) {
      return Math.round(num) + ' €';
    }
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? iso : d.toLocaleString('pt-PT');
  }

  function isStrongEuPassword(pw) {
    return typeof pw === 'string' && pw.length >= 10 && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw);
  }

  function showToast(msg, isError) {
    var toast = qs('#portal-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.toggle('is-error', Boolean(isError));
    toast.classList.add('is-visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { toast.classList.remove('is-visible'); }, 3200);
  }

  function showView(isApp) {
    qs('#portal-login-view').classList.toggle('is-hidden', isApp);
    qs('#portal-app-view').classList.toggle('is-hidden', !isApp);
    qs('#portal-logout-btn').classList.toggle('is-hidden', !isApp);
    qs('#portal-pw-btn').classList.toggle('is-hidden', !isApp);
  }

  function showAuthAlert(msg, kind) {
    var box = qs('#portal-auth-alert');
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
    } else {
      box.className = 'auth-alert ' + (kind === 'success' ? 'is-success' : (kind === 'info' ? 'is-info' : 'is-error'));
      box.textContent = msg;
      box.hidden = false;
    }
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    showAuthAlert('');
    qsa('[data-auth-mode]').forEach(function (b) {
      var act = b.getAttribute('data-auth-mode') === mode;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    qs('#portal-login-form').classList.toggle('is-hidden', mode !== 'login');
    qs('#portal-signup-form').classList.toggle('is-hidden', mode !== 'signup');
    qs('#auth-heading').textContent = mode === 'signup' ? 'Criar Conta Poente (UE)' : 'Aceda à sua Conta Poente';
  }

  function setPortalTab(tab) {
    state.activeTab = tab;
    qsa('[data-ptab]').forEach(function (b) {
      var act = b.getAttribute('data-ptab') === tab;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    qs('#portal-tab-dashboard').classList.toggle('is-active', tab === 'dashboard');
    qs('#portal-tab-gdpr').classList.toggle('is-active', tab === 'gdpr');
  }

  async function checkSession() {
    if (!sb) {
      showView(false);
      showAuthAlert('SDK Supabase indisponível. Verifique a ligação à internet.');
      return;
    }

    var res = await sb.auth.getSession();
    var session = res.data && res.data.session;
    if (!session || !session.user) {
      state.user = null;
      qs('#portal-user-email').textContent = '';
      showView(false);
      return;
    }

    state.user = session.user;
    qs('#portal-user-email').textContent = session.user.email || '';
    showView(true);
    await loadOwnerData();
  }

  async function loadOwnerData() {
    var results = await Promise.all([
      sb.from('clients').select('id, client_type, full_name, email, phone, nif, preferred_language, terms_version, privacy_accepted_at, age_confirmed, marketing_opt_in, marketing_updated_at').eq('auth_user_id', state.user.id).maybeSingle(),
      sb.from('legal_consents').select('id, consent_context, terms_version, privacy_accepted, age_confirmed, marketing_opt_in, recorded_at').eq('user_id', state.user.id).order('recorded_at', { ascending: false }),
      sb.from('bookings').select('id, booking_code, property_id, check_in, check_out, nights, guests_count, total_eur, status, payment_status, created_at').order('check_in', { ascending: false })
    ]);

    state.clientRow = results[0].data || null;
    state.consents = results[1].data || [];
    state.myBookings = results[2].data || [];

    if (state.clientRow) {
      qs('#owner-greeting').textContent = 'Olá, ' + state.clientRow.full_name;
    } else {
      qs('#owner-greeting').textContent = 'Bem-vindo à sua Conta';
    }

    populateGdprCenter();
    renderMyBookings();

    var pQuery = sb.from('properties').select('id, name, location_label_pt, owner_client_id').order('id');
    if (state.clientRow) {
      pQuery = pQuery.eq('owner_client_id', state.clientRow.id);
    } else {
      pQuery = pQuery.eq('owner_client_id', -1);
    }
    var propRes = await pQuery;
    state.properties = propRes.data || [];

    var sel = qs('#owner-prop-select');
    clearNode(sel);

    if (!state.properties.length) {
      qs('#owner-no-props').classList.remove('is-hidden');
      qs('#owner-dashboard-content').classList.add('is-hidden');
      qs('#owner-prop-selector-wrap').classList.add('is-hidden');
      return;
    }

    qs('#owner-no-props').classList.add('is-hidden');
    qs('#owner-dashboard-content').classList.remove('is-hidden');
    qs('#owner-prop-selector-wrap').classList.remove('is-hidden');

    state.properties.forEach(function (p) {
      var opt = el('option', '', p.name + ' (' + p.location_label_pt + ')');
      opt.value = String(p.id);
      sel.appendChild(opt);
    });

    if (!state.selectedPropId || !state.properties.some(function (p) { return p.id === state.selectedPropId; })) {
      state.selectedPropId = state.properties[0].id;
    }
    sel.value = String(state.selectedPropId);

    await loadPropertyDetails();
  }

  function renderMyBookings() {
    var card = qs('#my-bookings-card');
    var tbody = qs('#my-bookings-tbody');
    clearNode(tbody);

    if (!state.myBookings.length) {
      card.classList.add('is-hidden');
      return;
    }
    card.classList.remove('is-hidden');

    var stMap = { pending: 'Pendente', confirmed: 'Confirmada', cancelled: 'Cancelada', completed: 'Concluída' };
    state.myBookings.forEach(function (b) {
      var tr = el('tr');
      tr.appendChild(el('td', 'cell-title', b.booking_code));
      tr.appendChild(el('td', '', b.check_in + ' → ' + b.check_out + ' (' + b.nights + ' noites)'));
      tr.appendChild(el('td', '', String(b.guests_count)));
      tr.appendChild(el('td', '', fmtEUR(b.total_eur)));
      var tdSt = el('td');
      tdSt.appendChild(el('span', 'status-pill pill-' + (b.status === 'confirmed' ? 'converted' : (b.status === 'cancelled' ? 'archived' : 'new')), stMap[b.status] || b.status));
      tr.appendChild(tdSt);
      tbody.appendChild(tr);
    });
  }

  function populateGdprCenter() {
    qs('#gdpr-email').value = (state.user && state.user.email) || '';
    var c = state.clientRow;
    qs('#gdpr-name').value = c ? c.full_name : '';
    qs('#gdpr-phone').value = (c && c.phone) ? c.phone : '';
    qs('#gdpr-nif').value = (c && c.nif) ? c.nif : '';
    qs('#gdpr-lang').value = (c && c.preferred_language) ? c.preferred_language : 'pt';
    qs('#gdpr-marketing').checked = Boolean(c && c.marketing_opt_in);
    qs('#gdpr-save-btn').disabled = !c;

    var meta = qs('#gdpr-consent-meta');
    if (c) {
      var parts = ['Termos v' + (c.terms_version || '2026.1')];
      if (c.privacy_accepted_at) parts.push('Privacidade aceite em ' + fmtDateTime(c.privacy_accepted_at));
      if (c.marketing_updated_at) parts.push('Preferência marketing atualizada em ' + fmtDateTime(c.marketing_updated_at));
      meta.textContent = parts.join(' · ');
    } else {
      meta.textContent = 'Conta de equipa interna — gerida no Backoffice.';
    }

    var tbody = qs('#gdpr-consents-tbody');
    clearNode(tbody);
    if (!state.consents.length) {
      var trEmpty = el('tr');
      var tdEmpty = el('td', 'cell-sub', 'Sem eventos registados.');
      tdEmpty.colSpan = 4;
      trEmpty.appendChild(tdEmpty);
      tbody.appendChild(trEmpty);
      return;
    }

    var ctxLabels = {
      account_signup: 'Criação de Conta UE',
      account_update: 'Atualização Marketing',
      inquiry: 'Pedido de Contacto',
      booking: 'Reserva Direta'
    };
    state.consents.forEach(function (item) {
      var tr = el('tr');
      tr.appendChild(el('td', '', fmtDateTime(item.recorded_at)));
      tr.appendChild(el('td', 'cell-title', ctxLabels[item.consent_context] || item.consent_context));
      tr.appendChild(el('td', '', 'v' + item.terms_version));
      tr.appendChild(el('td', '', item.marketing_opt_in ? 'Autorizado' : 'Não autorizado'));
      tbody.appendChild(tr);
    });
  }

  async function loadPropertyDetails() {
    if (!state.selectedPropId) return;
    var ym = state.year + '-' + String(state.month + 1).padStart(2, '0');
    var stmtLink = qs('#owner-stmt-link');
    if (stmtLink) stmtLink.href = 'extrato.html?property=' + encodeURIComponent(String(state.selectedPropId)) + '&month=' + encodeURIComponent(ym);

    var results = await Promise.all([
      sb.from('calendar_entries').select('id, entry_date, entry_type, nightly_gross_eur').eq('property_id', state.selectedPropId).order('entry_date'),
      sb.from('inspections').select('id, inspection_date, title, description, status, cost_eur, photos_count, photo_paths').eq('property_id', state.selectedPropId).order('inspection_date', { ascending: false })
    ]);

    state.calendarEntries = results[0].data || [];
    state.inspections = results[1].data || [];

    renderKPIs();
    renderCalendar();
    renderInspections();
  }

  function renderKPIs() {
    var gross = 0;
    var booked = 0;
    state.calendarEntries.forEach(function (e) {
      if (e.entry_type === 'booked') {
        booked += 1;
        gross += Number(e.nightly_gross_eur || 0);
      }
    });
    qs('#o-kpi-gross').textContent = fmtEUR(gross);
    qs('#o-kpi-net').textContent = fmtEUR(gross * 0.78);
    qs('#o-kpi-booked').textContent = String(booked);
    qs('#o-kpi-insp').textContent = String(state.inspections.length);
  }

  function renderCalendar() {
    var grid = qs('#owner-cal-grid');
    clearNode(grid);

    var monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    qs('#cal-month-label').textContent = monthNames[state.month] + ' ' + state.year;

    ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].forEach(function (d) {
      grid.appendChild(el('div', 'cal-dow', d));
    });

    var firstDay = new Date(Date.UTC(state.year, state.month, 1));
    var dowMonFirst = (firstDay.getUTCDay() + 6) % 7;
    var daysInMonth = new Date(Date.UTC(state.year, state.month + 1, 0)).getUTCDate();

    for (var i = 0; i < dowMonFirst; i++) {
      grid.appendChild(el('div', 'cal-day is-empty'));
    }

    var map = {};
    state.calendarEntries.forEach(function (e) { map[e.entry_date] = e; });

    for (var day = 1; day <= daysInMonth; day++) {
      var iso = state.year + '-' + String(state.month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var entry = map[iso];
      var isLocked = entry && (entry.entry_type === 'booked' || entry.entry_type === 'clean');
      var isOwner = entry && entry.entry_type === 'owner';

      var cell = el(isLocked ? 'div' : 'button', 'cal-day');
      if (!isLocked) cell.type = 'button';

      if (entry && entry.entry_type === 'booked') {
        cell.className += ' is-booked';
        cell.appendChild(el('span', '', String(day)));
        cell.appendChild(el('small', '', 'Res.'));
      } else if (entry && entry.entry_type === 'clean') {
        cell.className += ' is-clean';
        cell.appendChild(el('span', '', String(day)));
        cell.appendChild(el('small', '', 'Limp.'));
      } else if (isOwner) {
        cell.className += ' is-owner is-interactive';
        cell.appendChild(el('span', '', String(day)));
        cell.appendChild(el('small', '', 'Dono'));
      } else {
        cell.className += ' is-interactive';
        cell.appendChild(el('span', '', String(day)));
      }

      if (!isLocked) {
        (function (dateIso, existingEntry) {
          cell.addEventListener('click', async function () {
            cell.disabled = true;
            if (existingEntry && existingEntry.entry_type === 'owner') {
              var del = await sb.from('calendar_entries').delete().eq('id', existingEntry.id);
              if (del.error) {
                showToast('Não foi possível desbloquear: ' + del.error.message, true);
              } else {
                showToast('Data libertada (' + dateIso + ').');
              }
            } else {
              var ins = await sb.from('calendar_entries').insert([{
                property_id: state.selectedPropId,
                entry_date: dateIso,
                entry_type: 'owner',
                nightly_gross_eur: 0
              }]);
              if (ins.error) {
                showToast('Não foi possível bloquear: ' + ins.error.message, true);
              } else {
                showToast('Data bloqueada para uso próprio (' + dateIso + ').');
              }
            }
            await loadPropertyDetails();
          });
        })(iso, entry);
      }

      grid.appendChild(cell);
    }
  }

  function renderInspections() {
    var list = qs('#owner-inspections-list');
    clearNode(list);

    if (!state.inspections.length) {
      list.appendChild(el('div', 'empty-state', 'Ainda não há vistorias registadas para esta moradia.'));
      return;
    }

    var statusLabels = { ok: 'Aprovado', done: 'Concluído', progress: 'Agendado' };
    state.inspections.forEach(function (insp) {
      var row = el('div', 'inspection-row');
      var dStr = insp.inspection_date ? new Date(insp.inspection_date + 'T00:00:00Z').toLocaleDateString('pt-PT') : '—';
      row.appendChild(el('div', 'insp-date', dStr));

      var mid = el('div');
      mid.appendChild(el('div', 'insp-title', insp.title));
      mid.appendChild(el('div', 'insp-desc', insp.description + (Number(insp.cost_eur) > 0 ? ' · ' + fmtEUR(insp.cost_eur) : '') + (insp.photos_count ? ' · ' + insp.photos_count + ' fotos' : '')));
      row.appendChild(mid);

      var right = el('div', 'action-group');
      right.appendChild(el('span', 'status-pill status-' + insp.status, statusLabels[insp.status] || insp.status));
      var paths = Array.isArray(insp.photo_paths) ? insp.photo_paths : [];
      if (paths.length > 0) {
        var btn = el('button', 'btn btn-sun btn-sm', 'Ver Fotos (' + paths.length + ')');
        btn.type = 'button';
        btn.addEventListener('click', function () { openOwnerGallery(insp); });
        right.appendChild(btn);
      }
      row.appendChild(right);
      list.appendChild(row);
    });
  }

  async function openOwnerGallery(insp) {
    var modal = qs('#portal-gallery-modal');
    var grid = qs('#portal-gallery-grid');
    qs('#portal-gallery-title').textContent = insp.title;
    clearNode(grid);
    grid.appendChild(el('div', 'empty-state', 'A carregar fotos...'));
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');

    var paths = Array.isArray(insp.photo_paths) ? insp.photo_paths : [];
    var signed = await sb.storage.from('inspection-photos').createSignedUrls(paths, 3600);
    clearNode(grid);
    if (signed.error || !signed.data || !signed.data.length) {
      grid.appendChild(el('div', 'empty-state', 'Não foi possível carregar as fotos.'));
      return;
    }
    signed.data.forEach(function (item, idx) {
      if (!item.signedUrl) return;
      var card = el('div', 'gallery-item');
      var img = document.createElement('img');
      img.src = item.signedUrl;
      img.alt = 'Foto ' + (idx + 1) + ' — ' + insp.title;
      img.loading = 'lazy';
      card.appendChild(img);
      var foot = el('div', 'gallery-item-foot');
      foot.appendChild(el('span', '', 'Foto #' + (idx + 1)));
      card.appendChild(foot);
      grid.appendChild(card);
    });
  }

  function exportGdprJson() {
    var pkg = {
      schema: 'poente.gdpr.portability.v1',
      legal_basis: 'Artigos 15.º e 20.º do Regulamento (UE) 2016/679 (RGPD)',
      exported_at: new Date().toISOString(),
      data_residency: 'EU (eu-west-3 · Paris)',
      account: {
        user_id: state.user ? state.user.id : null,
        email: state.user ? state.user.email : null,
        created_at: state.user ? state.user.created_at : null,
        last_sign_in_at: state.user ? state.user.last_sign_in_at : null
      },
      profile: state.clientRow,
      consent_history: state.consents,
      properties: state.properties,
      bookings: state.myBookings
    };

    var blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'poente-dados-rgpd-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('Ficheiro JSON RGPD exportado com sucesso.');
  }

  function initBindings() {
    qsa('[data-auth-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        setAuthMode(b.getAttribute('data-auth-mode'));
      });
    });

    qsa('[data-ptab]').forEach(function (b) {
      b.addEventListener('click', function () {
        setPortalTab(b.getAttribute('data-ptab'));
      });
    });

    // Check URL query `?criar=1` to open signup tab directly when linked from "Criar Conta"
    if (window.location.search.indexOf('criar=1') !== -1) {
      setAuthMode('signup');
    }

    qs('#portal-login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAuthAlert('');
      var nowMs = Date.now();
      if (state.lockoutUntil > nowMs) {
        var secs = Math.ceil((state.lockoutUntil - nowMs) / 1000);
        showAuthAlert('Demasiadas tentativas. Aguarde ' + secs + 's antes de tentar novamente.');
        return;
      }
      var btn = qs('#portal-login-submit');
      btn.disabled = true;
      var res = await sb.auth.signInWithPassword({
        email: qs('#owner-email').value.trim(),
        password: qs('#owner-password').value
      });
      btn.disabled = false;
      if (res.error) {
        state.failedLogins += 1;
        if (state.failedLogins >= 3) {
          state.lockoutUntil = Date.now() + 15000;
          state.failedLogins = 0;
          showAuthAlert('Demasiadas tentativas falhadas. Aguarde 15 segundos.');
        } else {
          showAuthAlert('Credenciais inválidas ou e-mail ainda por confirmar.');
        }
        return;
      }
      state.failedLogins = 0;
      state.lockoutUntil = 0;
      await checkSession();
    });

    // EU GDPR Account Registration
    qs('#portal-signup-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAuthAlert('');

      var hp = qs('#reg-website');
      if (hp && hp.value.trim() !== '') return;

      var fullName = qs('#reg-name').value.trim();
      var email = qs('#reg-email').value.trim();
      var phone = qs('#reg-phone').value.trim();
      var accType = qs('#reg-type').value;
      var pw1 = qs('#reg-password').value;
      var pw2 = qs('#reg-password-confirm').value;
      var ageOk = qs('#reg-age').checked;
      var privOk = qs('#reg-privacy').checked;
      var mktOk = qs('#reg-marketing').checked;

      if (fullName.length < 2) {
        showAuthAlert('Indique o seu nome completo (mínimo 2 caracteres).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAuthAlert('Indique um endereço de e-mail válido.');
        return;
      }
      if (!isStrongEuPassword(pw1)) {
        showAuthAlert('A palavra-passe deve ter pelo menos 10 caracteres, incluindo letra maiúscula, minúscula e número (Art. 32.º RGPD).');
        return;
      }
      if (pw1 !== pw2) {
        showAuthAlert('As palavras-passe não coincidem.');
        return;
      }
      if (!ageOk) {
        showAuthAlert('É obrigatório confirmar que tem 18 ou mais anos.');
        return;
      }
      if (!privOk) {
        showAuthAlert('É obrigatório aceitar os Termos de Conta e a Política de Privacidade (RGPD).');
        return;
      }

      var btn = qs('#portal-signup-submit');
      btn.disabled = true;

      var redirectUrl = window.location.origin && window.location.origin !== 'null'
        ? (window.location.origin + '/portal.html')
        : undefined;

      var res = await sb.auth.signUp({
        email: email,
        password: pw1,
        options: {
          emailRedirectTo: redirectUrl,
          data: {
            eu_signup: true,
            full_name: fullName,
            account_type: accType === 'guest' ? 'guest' : 'owner',
            phone: phone || null,
            preferred_language: 'pt',
            terms_version: '2026.1',
            privacy_accepted: true,
            age_confirmed: true,
            marketing_opt_in: Boolean(mktOk)
          }
        }
      });

      btn.disabled = false;

      if (res.error) {
        showAuthAlert(res.error.message || 'Não foi possível criar a conta.');
        return;
      }

      qs('#portal-signup-form').reset();

      if (res.data && res.data.session) {
        showToast('Conta criada com sucesso!');
        await checkSession();
      } else {
        setAuthMode('login');
        qs('#owner-email').value = email;
        showAuthAlert('Conta registada na UE! Enviámos um link de confirmação para ' + email + '. Confirme o seu e-mail para ativar o acesso seguro.', 'success');
      }
    });

    // GDPR Self-Service Profile & Marketing Opt-Out
    qs('#gdpr-profile-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!state.clientRow) return;
      var btn = qs('#gdpr-save-btn');
      btn.disabled = true;
      var up = await sb.from('clients').update({
        full_name: qs('#gdpr-name').value.trim(),
        phone: qs('#gdpr-phone').value.trim() || null,
        nif: qs('#gdpr-nif').value.trim() || null,
        preferred_language: qs('#gdpr-lang').value,
        marketing_opt_in: Boolean(qs('#gdpr-marketing').checked)
      }).eq('id', state.clientRow.id);
      btn.disabled = false;

      if (up.error) {
        showToast(up.error.message || 'Erro ao guardar alterações.', true);
        return;
      }
      showToast('Dados pessoais e preferências RGPD atualizados.');
      await loadOwnerData();
    });

    qs('#gdpr-export-btn').addEventListener('click', exportGdprJson);

    // GDPR Art. 17 Permanent Account Erasure
    qs('#gdpr-delete-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!state.user) return;
      var phrase = qs('#gdpr-delete-confirm').value.trim().toUpperCase();
      if (phrase !== 'ELIMINAR CONTA' && phrase !== 'DELETE ACCOUNT') {
        showToast('Escreva exatamente ELIMINAR CONTA para confirmar.', true);
        return;
      }
      var btn = qs('#gdpr-delete-btn');
      btn.disabled = true;
      var ins = await sb.from('account_deletion_requests').insert([{
        user_id: state.user.id,
        confirmation_phrase: phrase,
        reason: qs('#gdpr-delete-reason').value.trim() || null
      }]);
      btn.disabled = false;

      if (ins.error) {
        showToast(ins.error.message || 'Não foi possível eliminar a conta.', true);
        return;
      }

      try { await sb.auth.signOut(); } catch (err) { /* session already deleted */ }
      state.user = null;
      state.clientRow = null;
      qs('#gdpr-delete-form').reset();
      await checkSession();
      showAuthAlert('A sua conta e dados pessoais foram eliminados permanentemente nos termos do Art. 17.º do RGPD.', 'success');
    });

    qs('#portal-logout-btn').addEventListener('click', async function () {
      if (sb) await sb.auth.signOut();
      await checkSession();
    });

    qs('#owner-prop-select').addEventListener('change', async function () {
      state.selectedPropId = Number(qs('#owner-prop-select').value);
      await loadPropertyDetails();
    });

    qs('#cal-prev-btn').addEventListener('click', function () {
      state.month -= 1;
      if (state.month < 0) { state.month = 11; state.year -= 1; }
      var ymPrev = state.year + '-' + String(state.month + 1).padStart(2, '0');
      var sl1 = qs('#owner-stmt-link');
      if (sl1 && state.selectedPropId) sl1.href = 'extrato.html?property=' + encodeURIComponent(String(state.selectedPropId)) + '&month=' + encodeURIComponent(ymPrev);
      renderCalendar();
    });

    qs('#cal-next-btn').addEventListener('click', function () {
      state.month += 1;
      if (state.month > 11) { state.month = 0; state.year += 1; }
      var ymNext = state.year + '-' + String(state.month + 1).padStart(2, '0');
      var sl2 = qs('#owner-stmt-link');
      if (sl2 && state.selectedPropId) sl2.href = 'extrato.html?property=' + encodeURIComponent(String(state.selectedPropId)) + '&month=' + encodeURIComponent(ymNext);
      renderCalendar();
    });

    var galModal = qs('#portal-gallery-modal');
    function closeGal() {
      galModal.classList.remove('is-open');
      galModal.setAttribute('aria-hidden', 'true');
      clearNode(qs('#portal-gallery-grid'));
    }
    qs('#portal-gallery-close').addEventListener('click', closeGal);
    galModal.addEventListener('click', function (e) { if (e.target === galModal) closeGal(); });

    var pwModal = qs('#portal-pw-modal');
    function closePw() {
      pwModal.classList.remove('is-open');
      pwModal.setAttribute('aria-hidden', 'true');
      qs('#portal-pw-alert').hidden = true;
      qs('#portal-pw-form').reset();
    }
    qs('#portal-pw-btn').addEventListener('click', function () {
      pwModal.classList.add('is-open');
      pwModal.setAttribute('aria-hidden', 'false');
    });
    qs('#portal-pw-close').addEventListener('click', closePw);
    pwModal.addEventListener('click', function (e) { if (e.target === pwModal) closePw(); });
    qs('#portal-pw-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var p1 = qs('#portal-pw-new').value;
      var p2 = qs('#portal-pw-confirm').value;
      var alertBox = qs('#portal-pw-alert');
      if (!isStrongEuPassword(p1)) {
        alertBox.textContent = 'Mínimo 10 caracteres, incluindo letra maiúscula, minúscula e número.';
        alertBox.hidden = false;
        return;
      }
      if (p1 !== p2) {
        alertBox.textContent = 'As palavras-passe não coincidem.';
        alertBox.hidden = false;
        return;
      }
      var up = await sb.auth.updateUser({ password: p1 });
      if (up.error) {
        alertBox.textContent = up.error.message;
        alertBox.hidden = false;
        return;
      }
      closePw();
      showToast('Palavra-passe atualizada com sucesso!');
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initBindings();
    checkSession();
  });
})();
