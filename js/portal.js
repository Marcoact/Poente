/* ==========================================================================
   POENTE — Real Owner Portal (Supabase Auth + RLS Owner Isolation)
   Safe DOM construction with textContent everywhere
   ========================================================================== */

(function () {
  'use strict';

  var sb = window.POENTE_SB && window.POENTE_SB.client;

  var now = new Date();
  var state = {
    failedLogins: 0,
    lockoutUntil: 0,
    user: null,
    clientRow: null,
    properties: [],
    selectedPropId: null,
    year: now.getFullYear(),
    month: now.getMonth(), // 0-11
    calendarEntries: [],
    inspections: []
  };

  function qs(sel, root) { return (root || document).querySelector(sel); }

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

  function showToast(msg, isError) {
    var toast = qs('#portal-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.toggle('is-error', Boolean(isError));
    toast.classList.add('is-visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2800);
  }

  function showView(isApp) {
    qs('#portal-login-view').classList.toggle('is-hidden', isApp);
    qs('#portal-app-view').classList.toggle('is-hidden', !isApp);
    qs('#portal-logout-btn').classList.toggle('is-hidden', !isApp);
    qs('#portal-pw-btn').classList.toggle('is-hidden', !isApp);
  }

  function showAuthError(msg) {
    var box = qs('#portal-auth-alert');
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
    } else {
      box.textContent = msg;
      box.hidden = false;
    }
  }

  async function checkSession() {
    if (!sb) {
      showView(false);
      showAuthError('SDK Supabase indisponível. Verifique a ligação à internet.');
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
    // RLS returns only this owner's client row & linked properties (unless user is team member)
    var clRes = await sb.from('clients').select('id, full_name').eq('auth_user_id', state.user.id).maybeSingle();
    state.clientRow = clRes.data || null;

    if (state.clientRow) {
      qs('#owner-greeting').textContent = 'Olá, ' + state.clientRow.full_name;
    }

    var pQuery = sb.from('properties').select('id, name, location_label_pt, owner_client_id').order('id');
    if (state.clientRow) {
      pQuery = pQuery.eq('owner_client_id', state.clientRow.id);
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

  function initBindings() {
    qs('#portal-login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAuthError('');
      var nowMs = Date.now();
      if (state.lockoutUntil > nowMs) {
        var secs = Math.ceil((state.lockoutUntil - nowMs) / 1000);
        showAuthError('Demasiadas tentativas. Aguarde ' + secs + 's antes de tentar novamente.');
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
          showAuthError('Demasiadas tentativas falhadas. Aguarde 15 segundos.');
        } else {
          showAuthError('Credenciais inválidas ou acesso não autorizado.');
        }
        return;
      }
      state.failedLogins = 0;
      state.lockoutUntil = 0;
      await checkSession();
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
      if (p1.length < 10) {
        alertBox.textContent = 'Use pelo menos 10 caracteres.';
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
