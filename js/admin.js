/* ==========================================================================
   POENTE — Team Backoffice Logic (Supabase Auth + Full CRUD + First-Admin Bootstrap)
   Safe DOM construction with textContent everywhere (zero innerHTML XSS)
   ========================================================================== */

(function () {
  'use strict';

  var sb = window.POENTE_SB && window.POENTE_SB.client;

  var state = {
    failedLogins: 0,
    lockoutUntil: 0,
    user: null,
    member: null,
    clients: [],
    bookings: [],
    inquiries: [],
    properties: [],
    inspections: [],
    calendarEntries: [],
    guides: [],
    editingClientId: null,
    editingPropertyId: null,
    editingInspectionId: null
  };

  var PLAN_LABELS = { full: 'Gestão 360°', homecare: 'Home Care', mid: 'Média Duração', none: 'Sem plano' };
  var STATUS_LABELS = {
    active: 'Ativo', lead: 'Lead', inactive: 'Inativo',
    new: 'Novo', contacted: 'Contactado', visit_scheduled: 'Visita agendada', converted: 'Convertido', archived: 'Arquivado',
    ok: 'Aprovado', done: 'Concluído', progress: 'Agendado',
    booked: 'Reservado', owner: 'Uso próprio', clean: 'Limpeza'
  };
  var ZONE_LABELS = {
    aroeira: 'Herdade da Aroeira',
    marisol: 'Marisol',
    caparica: 'Charneca · Caparica',
    fonte_telha: 'Fonte da Telha'
  };

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function showToast(msg, isError) {
    var toast = qs('#admin-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.toggle('is-error', Boolean(isError));
    toast.classList.add('is-visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { toast.classList.remove('is-visible'); }, 3200);
  }

  function fmtEUR(val) {
    var num = Number(val || 0);
    try {
      return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(num);
    } catch (e) {
      return Math.round(num) + ' €';
    }
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var str = String(iso).length === 10 ? iso + 'T00:00:00Z' : iso;
    var d = new Date(str);
    if (isNaN(d.getTime())) return String(iso);
    try { return d.toLocaleDateString('pt-PT'); } catch (e) { return String(iso).slice(0, 10); }
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || ('moradia-' + Date.now());
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function showView(viewId) {
    ['#admin-login-view', '#admin-denied-view', '#admin-app-view'].forEach(function (id) {
      var v = qs(id);
      if (v) v.classList.toggle('is-hidden', id !== viewId);
    });
    var isLogin = viewId === '#admin-login-view';
    qs('#admin-logout-btn').classList.toggle('is-hidden', isLogin);
    qs('#admin-pw-btn').classList.toggle('is-hidden', isLogin);
  }

  function showAuthAlert(msg, type) {
    var box = qs('#admin-auth-alert');
    if (!box) return;
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.className = 'auth-alert ' + (type === 'success' ? 'is-success' : (type === 'info' ? 'is-info' : 'is-error'));
    box.textContent = msg;
    box.hidden = false;
  }

  /* ------------------------------------------------------------------------
     Authentication, One-Time Admin Bootstrap & Data Loading
     ------------------------------------------------------------------------ */
  async function checkSession() {
    if (!sb) {
      showView('#admin-login-view');
      showAuthAlert('SDK Supabase indisponível. Verifique a ligação à internet.');
      return;
    }

    var res = await sb.auth.getSession();
    var session = res.data && res.data.session;
    if (!session || !session.user) {
      state.user = null;
      state.member = null;
      qs('#admin-user-email').textContent = '';
      showView('#admin-login-view');
      return;
    }

    state.user = session.user;
    qs('#admin-user-email').textContent = session.user.email || '';

    var tmRes = await sb
      .from('team_members')
      .select('user_id, full_name, role')
      .eq('user_id', session.user.id)
      .maybeSingle();

    if (tmRes.data) {
      state.member = tmRes.data;
      qs('#admin-welcome-sub').textContent =
        'Sessão ativa: ' + tmRes.data.full_name + ' (' + tmRes.data.role + ') · RLS ativo no Supabase (eu-west-3)';
      showView('#admin-app-view');
      await loadAllData();
      return;
    }

    qs('#denied-user-id').textContent = session.user.id;
    showView('#admin-denied-view');
  }

  async function loadAllData() {
    if (!sb) return;
    try {
      var results = await Promise.all([
        sb.from('clients').select('*').order('created_at', { ascending: false }),
        sb.from('inquiries').select('*').order('created_at', { ascending: false }),
        sb.from('properties').select('*').order('id', { ascending: false }),
        sb.from('inspections').select('*').order('inspection_date', { ascending: false }).limit(80),
        sb.from('calendar_entries').select('*').order('entry_date', { ascending: true }).limit(120),
        sb.from('property_guides').select('*').order('id', { ascending: true }),
        sb.from('bookings').select('*').order('created_at', { ascending: false }).limit(100)
      ]);

      state.clients = results[0].data || [];
      state.inquiries = results[1].data || [];
      state.properties = results[2].data || [];
      state.inspections = results[3].data || [];
      state.calendarEntries = results[4].data || [];
      state.guides = results[5].data || [];
      state.bookings = results[6].data || [];

      updateKPIs();
      populateSelects();
      renderClients();
      renderBookings();
      renderInquiries();
      renderProperties();
      renderInspections();
      renderCalendarTable();
      loadSelectedGuideToForm();
    } catch (err) {
      showToast('Erro ao carregar dados: ' + err.message, true);
    }
  }

  function updateKPIs() {
    qs('#kpi-clients').textContent = String(state.clients.filter(function (c) { return c.status === 'active'; }).length);
    qs('#kpi-inquiries').textContent = String(state.inquiries.filter(function (i) { return i.status === 'new'; }).length);
    qs('#kpi-properties').textContent = String(state.properties.length);
    qs('#kpi-inspections').textContent = String(state.inspections.length);
  }

  function populateSelects() {
    var owners = state.clients.filter(function (c) { return c.client_type === 'owner'; });

    var ownerSel = qs('#p-owner');
    if (ownerSel) {
      var prevOwner = ownerSel.value;
      clearNode(ownerSel);
      var emptyOpt = el('option', '', '— Nenhum por agora —');
      emptyOpt.value = '';
      ownerSel.appendChild(emptyOpt);
      owners.forEach(function (o) {
        var opt = el('option', '', o.full_name + ' (' + o.email + ')');
        opt.value = String(o.id);
        ownerSel.appendChild(opt);
      });
      ownerSel.value = prevOwner;
    }

    ['#i-property', '#cal-property', '#g-property'].forEach(function (selId) {
      var sel = qs(selId);
      if (!sel) return;
      var prev = sel.value;
      clearNode(sel);
      if (!state.properties.length) {
        var opt0 = el('option', '', 'Sem moradias registadas');
        opt0.value = '';
        sel.appendChild(opt0);
        return;
      }
      state.properties.forEach(function (p) {
        var opt = el('option', '', p.name + ' (' + p.zone + ')');
        opt.value = String(p.id);
        sel.appendChild(opt);
      });
      if (prev) sel.value = prev;
    });

    ['#insp-filter-property', '#cal-filter-property'].forEach(function (selId) {
      var sel = qs(selId);
      if (!sel) return;
      var prev = sel.value || 'all';
      clearNode(sel);
      var allOpt = el('option', '', 'Todas as moradias');
      allOpt.value = 'all';
      sel.appendChild(allOpt);
      state.properties.forEach(function (p) {
        var opt = el('option', '', p.name);
        opt.value = String(p.id);
        sel.appendChild(opt);
      });
      sel.value = prev;
    });
  }

  /* ------------------------------------------------------------------------
     Clients CRUD
     ------------------------------------------------------------------------ */
  function resetClientForm() {
    state.editingClientId = null;
    qs('#client-form').reset();
    qs('#client-form-title').textContent = 'Novo Cliente';
    qs('#client-submit-btn').textContent = 'Guardar Cliente';
    qs('#client-edit-banner').hidden = true;
  }

  function startEditClient(c) {
    state.editingClientId = c.id;
    qs('#c-type').value = c.client_type;
    qs('#c-lang').value = c.preferred_language || 'pt';
    qs('#c-name').value = c.full_name || '';
    qs('#c-email').value = c.email || '';
    qs('#c-phone').value = c.phone || '';
    qs('#c-nif').value = c.nif || '';
    qs('#c-plan').value = c.plan || 'none';
    qs('#c-status').value = c.status || 'active';
    qs('#c-notes').value = c.notes || '';
    qs('#client-form-title').textContent = 'Editar Cliente';
    qs('#client-submit-btn').textContent = 'Guardar Alterações';
    qs('#client-edit-text').textContent = 'A editar: ' + c.full_name;
    qs('#client-edit-banner').hidden = false;
    qs('#c-name').focus();
  }

  function renderClients() {
    var tbody = qs('#clients-tbody');
    if (!tbody) return;
    clearNode(tbody);

    var q = (qs('#clients-search').value || '').trim().toLowerCase();
    var typeFilter = qs('#clients-filter-type').value;
    var statusFilter = qs('#clients-filter-status').value;

    var rows = state.clients.filter(function (c) {
      var okType = typeFilter === 'all' || c.client_type === typeFilter;
      var okStatus = statusFilter === 'all' || c.status === statusFilter;
      var okQ = !q || (c.full_name || '').toLowerCase().indexOf(q) !== -1 || (c.email || '').toLowerCase().indexOf(q) !== -1;
      return okType && okStatus && okQ;
    });

    if (!rows.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'Ainda não existem clientes neste filtro.');
      tdE.colSpan = 5;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }

    rows.forEach(function (c) {
      var tr = el('tr');

      var tdName = el('td');
      tdName.appendChild(el('span', 'cell-title', c.full_name));
      if (c.nif) tdName.appendChild(el('span', 'cell-sub', 'NIF: ' + c.nif));
      if (c.notes) tdName.appendChild(el('span', 'cell-sub', c.notes.slice(0, 75)));

      var tdType = el('td');
      tdType.appendChild(el('span', 'cell-title', c.client_type === 'owner' ? 'Proprietário' : 'Hóspede'));
      tdType.appendChild(el('span', 'cell-sub', PLAN_LABELS[c.plan] || c.plan));

      var tdContact = el('td');
      tdContact.appendChild(el('span', 'cell-title', c.email));
      if (c.phone) tdContact.appendChild(el('span', 'cell-sub', c.phone));

      var tdStatus = el('td');
      var statusSel = el('select', 'inline-select');
      ['active', 'lead', 'inactive'].forEach(function (st) {
        var opt = el('option', '', STATUS_LABELS[st]);
        opt.value = st;
        if (st === c.status) opt.selected = true;
        statusSel.appendChild(opt);
      });
      statusSel.addEventListener('change', async function () {
        var up = await sb.from('clients').update({ status: statusSel.value }).eq('id', c.id);
        if (up.error) return showToast('Erro ao atualizar: ' + up.error.message, true);
        showToast('Estado do cliente atualizado.');
        await loadAllData();
      });
      tdStatus.appendChild(statusSel);

      var tdAct = el('td');
      var acts = el('div', 'action-group');
      var editBtn = el('button', 'btn-edit-ghost', 'Editar');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { startEditClient(c); });

      var delBtn = el('button', 'btn-danger-ghost', 'Remover');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Remover o cliente "' + c.full_name + '"?')) return;
        var del = await sb.from('clients').delete().eq('id', c.id);
        if (del.error) return showToast('Erro ao remover: ' + del.error.message, true);
        if (state.editingClientId === c.id) resetClientForm();
        showToast('Cliente removido.');
        await loadAllData();
      });

      acts.appendChild(editBtn);
      acts.appendChild(delBtn);
      tdAct.appendChild(acts);

      tr.appendChild(tdName);
      tr.appendChild(tdType);
      tr.appendChild(tdContact);
      tr.appendChild(tdStatus);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Direct Bookings CRUD (confirm / cancel auto-frees calendar / payment)
     ------------------------------------------------------------------------ */
  function renderBookings() {
    var tbody = qs('#bookings-tbody');
    if (!tbody) return;
    clearNode(tbody);

    var stFilter = qs('#bookings-filter-status').value;
    var q = (qs('#bookings-search').value || '').trim().toLowerCase();
    var propMap = {};
    state.properties.forEach(function (p) { propMap[p.id] = p.name; });

    var rows = state.bookings.filter(function (b) {
      var okSt = stFilter === 'all' || b.status === stFilter;
      var okQ = !q ||
        (b.booking_code || '').toLowerCase().indexOf(q) !== -1 ||
        (b.guest_name || '').toLowerCase().indexOf(q) !== -1 ||
        (b.guest_email || '').toLowerCase().indexOf(q) !== -1;
      return okSt && okQ;
    });

    if (!rows.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'Sem reservas neste filtro.');
      tdE.colSpan = 6;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }

    var bkStLabels = { pending: 'Pendente', confirmed: 'Confirmada', completed: 'Concluída', cancelled: 'Cancelada' };
    var payLabels = { unpaid: 'Por pagar', deposit_paid: 'Sinal pago', paid: 'Pago', refunded: 'Reembolsado' };

    rows.forEach(function (bk) {
      var tr = el('tr');

      var tdCode = el('td');
      tdCode.appendChild(el('span', 'cell-title', bk.booking_code));
      tdCode.appendChild(el('span', 'cell-sub', propMap[bk.property_id] || 'Moradia #' + bk.property_id));

      var tdDates = el('td');
      tdDates.appendChild(el('span', 'cell-title', fmtDate(bk.check_in) + ' → ' + fmtDate(bk.check_out)));
      tdDates.appendChild(el('span', 'cell-sub', bk.nights + ' noites · ' + bk.guests_count + ' hóspedes'));

      var tdGuest = el('td');
      tdGuest.appendChild(el('span', 'cell-title', bk.guest_name));
      tdGuest.appendChild(el('span', 'cell-sub', bk.guest_email + ' · ' + bk.guest_phone));
      if (bk.special_requests) tdGuest.appendChild(el('span', 'cell-sub', '“' + bk.special_requests.slice(0, 75) + '”'));

      var tdTotal = el('td');
      tdTotal.appendChild(el('span', 'cell-title', fmtEUR(bk.total_eur)));
      tdTotal.appendChild(el('span', 'cell-sub', 'Limp. ' + fmtEUR(bk.cleaning_fee_eur) + ' · Taxa ' + fmtEUR(bk.tourist_tax_eur)));

      var tdSt = el('td');
      var stStack = el('div', 'action-group');
      var stSel = el('select', 'inline-select');
      ['pending', 'confirmed', 'completed', 'cancelled'].forEach(function (s) {
        var opt = el('option', '', bkStLabels[s]);
        opt.value = s;
        if (s === bk.status) opt.selected = true;
        stSel.appendChild(opt);
      });
      stSel.addEventListener('change', async function () {
        var up = await sb.from('bookings').update({ status: stSel.value }).eq('id', bk.id);
        if (up.error) return showToast('Erro ao atualizar reserva: ' + up.error.message, true);
        showToast(stSel.value === 'cancelled' ? 'Reserva cancelada e datas libertadas!' : 'Estado da reserva atualizado.');
        await loadAllData();
      });

      var paySel = el('select', 'inline-select');
      ['unpaid', 'deposit_paid', 'paid', 'refunded'].forEach(function (p) {
        var opt = el('option', '', payLabels[p]);
        opt.value = p;
        if (p === bk.payment_status) opt.selected = true;
        paySel.appendChild(opt);
      });
      paySel.addEventListener('change', async function () {
        var up = await sb.from('bookings').update({ payment_status: paySel.value }).eq('id', bk.id);
        if (up.error) return showToast('Erro ao atualizar pagamento: ' + up.error.message, true);
        showToast('Estado de pagamento atualizado.');
        await loadAllData();
      });
      stStack.appendChild(stSel);
      stStack.appendChild(paySel);
      tdSt.appendChild(stStack);

      var tdAct = el('td');
      var acts = el('div', 'action-group');
      var convBtn = el('button', 'btn-edit-ghost', '+ Cliente');
      convBtn.type = 'button';
      convBtn.addEventListener('click', async function () {
        var ins = await sb.from('clients').insert([{
          client_type: 'guest',
          full_name: bk.guest_name,
          email: bk.guest_email,
          phone: bk.guest_phone,
          plan: 'none',
          status: 'active',
          notes: 'Reserva ' + bk.booking_code + (bk.special_requests ? ' · ' + bk.special_requests : '')
        }]);
        if (ins.error) return showToast('Erro ao criar cliente: ' + ins.error.message, true);
        showToast('Hóspede adicionado à base de clientes!');
        await loadAllData();
      });

      var delBtn = el('button', 'btn-danger-ghost', 'Apagar');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Apagar reserva ' + bk.booking_code + ' e libertar datas?')) return;
        var del = await sb.from('bookings').delete().eq('id', bk.id);
        if (del.error) return showToast('Erro ao apagar: ' + del.error.message, true);
        showToast('Reserva removida e datas libertadas.');
        await loadAllData();
      });
      acts.appendChild(convBtn);
      acts.appendChild(delBtn);
      tdAct.appendChild(acts);

      tr.appendChild(tdCode);
      tr.appendChild(tdDates);
      tr.appendChild(tdGuest);
      tr.appendChild(tdTotal);
      tr.appendChild(tdSt);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Inquiries CRM CRUD
     ------------------------------------------------------------------------ */
  function renderInquiries() {
    var tbody = qs('#inquiries-tbody');
    if (!tbody) return;
    clearNode(tbody);

    var stFilter = qs('#inquiries-filter-status').value;
    var q = (qs('#inquiries-search').value || '').trim().toLowerCase();

    var rows = state.inquiries.filter(function (i) {
      var okSt = stFilter === 'all' || i.status === stFilter;
      var okQ = !q ||
        (i.full_name || '').toLowerCase().indexOf(q) !== -1 ||
        (i.email || '').toLowerCase().indexOf(q) !== -1 ||
        (i.message || '').toLowerCase().indexOf(q) !== -1;
      return okSt && okQ;
    });

    if (!rows.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'Sem pedidos neste filtro.');
      tdE.colSpan = 5;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }

    rows.forEach(function (inq) {
      var tr = el('tr');

      var tdDate = el('td');
      tdDate.appendChild(el('span', 'cell-title', fmtDate(inq.created_at)));
      tdDate.appendChild(el('span', 'badge ' + (inq.inquiry_type === 'owner' ? 'badge-ocean' : ''), inq.inquiry_type === 'owner' ? 'Proprietário' : 'Hóspede'));

      var tdContact = el('td');
      tdContact.appendChild(el('span', 'cell-title', inq.full_name));
      tdContact.appendChild(el('span', 'cell-sub', inq.email));
      if (inq.phone) tdContact.appendChild(el('span', 'cell-sub', inq.phone));

      var tdDet = el('td');
      var bits = [];
      if (inq.zone) bits.push('Zona: ' + inq.zone);
      if (inq.typology) bits.push(inq.typology.toUpperCase());
      if (inq.plan_interest) bits.push('Plano: ' + (PLAN_LABELS[inq.plan_interest] || inq.plan_interest));
      if (inq.preferred_dates) bits.push('Datas: ' + inq.preferred_dates);
      if (inq.property_interest) bits.push('Casa: ' + inq.property_interest);
      if (bits.length) tdDet.appendChild(el('span', 'cell-title', bits.join(' · ')));
      if (inq.simulator_summary) tdDet.appendChild(el('span', 'cell-sub', inq.simulator_summary));
      if (inq.message) tdDet.appendChild(el('span', 'cell-sub', '“' + inq.message + '”'));

      var tdSt = el('td');
      var sel = el('select', 'inline-select');
      ['new', 'contacted', 'visit_scheduled', 'converted', 'archived'].forEach(function (st) {
        var opt = el('option', '', STATUS_LABELS[st]);
        opt.value = st;
        if (st === inq.status) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', async function () {
        var up = await sb.from('inquiries').update({ status: sel.value }).eq('id', inq.id);
        if (up.error) return showToast('Erro ao atualizar pedido: ' + up.error.message, true);
        showToast('Estado do pedido atualizado.');
        await loadAllData();
      });
      tdSt.appendChild(sel);

      var tdAct = el('td');
      var group = el('div', 'action-group');
      if (inq.status !== 'converted' && !inq.converted_client_id) {
        var convBtn = el('button', 'btn btn-sun btn-sm', 'Converter');
        convBtn.type = 'button';
        convBtn.addEventListener('click', async function () {
          var planVal = (inq.plan_interest === 'homecare' || inq.plan_interest === 'full' || inq.plan_interest === 'mid') ? inq.plan_interest : 'none';
          var ins = await sb.from('clients').insert([{
            client_type: inq.inquiry_type,
            full_name: inq.full_name,
            email: inq.email,
            phone: inq.phone || null,
            plan: planVal,
            status: 'lead',
            notes: [inq.simulator_summary, inq.message].filter(Boolean).join(' | ').slice(0, 1900) || null
          }]).select('id').single();

          if (ins.error) return showToast('Erro ao converter: ' + ins.error.message, true);

          await sb.from('inquiries').update({ status: 'converted', converted_client_id: ins.data.id }).eq('id', inq.id);
          showToast('Pedido convertido em cliente!');
          await loadAllData();
        });
        group.appendChild(convBtn);
      } else {
        group.appendChild(el('span', 'status-pill pill-converted', 'Convertido'));
      }

      var delBtn = el('button', 'btn-danger-ghost', 'Apagar');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Apagar o pedido de "' + inq.full_name + '"?')) return;
        var del = await sb.from('inquiries').delete().eq('id', inq.id);
        if (del.error) return showToast('Erro ao apagar: ' + del.error.message, true);
        showToast('Pedido removido.');
        await loadAllData();
      });
      group.appendChild(delBtn);

      tdAct.appendChild(group);

      tr.appendChild(tdDate);
      tr.appendChild(tdContact);
      tr.appendChild(tdDet);
      tr.appendChild(tdSt);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Properties CRUD
     ------------------------------------------------------------------------ */
  function resetPropertyForm() {
    state.editingPropertyId = null;
    qs('#property-form').reset();
    qs('#property-form-title').textContent = 'Nova Moradia';
    qs('#property-submit-btn').textContent = 'Guardar Moradia';
    qs('#property-edit-banner').hidden = true;
  }

  function startEditProperty(p) {
    state.editingPropertyId = p.id;
    qs('#p-name').value = p.name || '';
    qs('#p-zone').value = p.zone || 'aroeira';
    qs('#p-typo').value = p.typology || 't3';
    qs('#p-bedrooms').value = p.bedrooms || 3;
    qs('#p-guests').value = p.max_guests || 6;
    qs('#p-rate').value = p.nightly_rate_eur || 0;
    qs('#p-al').value = p.al_license_number || '';
    qs('#p-owner').value = p.owner_client_id ? String(p.owner_client_id) : '';
    qs('#p-image').value = p.image_url || 'assets/images/villa-aroeira.svg';
    qs('#p-desc').value = p.description_pt || '';
    qs('#p-pool').checked = Boolean(p.has_pool);
    qs('#p-garden').checked = Boolean(p.has_garden);
    qs('#p-published').checked = Boolean(p.is_published);
    qs('#property-form-title').textContent = 'Editar Moradia';
    qs('#property-submit-btn').textContent = 'Guardar Alterações';
    qs('#property-edit-text').textContent = 'A editar: ' + p.name;
    qs('#property-edit-banner').hidden = false;
    qs('#p-name').focus();
  }

  function renderProperties() {
    var tbody = qs('#properties-tbody');
    if (!tbody) return;
    clearNode(tbody);

    var zFilter = qs('#properties-filter-zone').value;
    var rows = state.properties.filter(function (p) {
      return zFilter === 'all' || p.zone === zFilter;
    });

    if (!rows.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'Sem moradias neste filtro.');
      tdE.colSpan = 5;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }

    var clientMap = {};
    state.clients.forEach(function (c) { clientMap[c.id] = c.full_name; });

    rows.forEach(function (p) {
      var tr = el('tr');

      var tdName = el('td');
      tdName.appendChild(el('span', 'cell-title', p.name));
      tdName.appendChild(el('span', 'cell-sub', p.location_label_pt + ' · ' + p.typology.toUpperCase() + (p.al_license_number ? ' · AL ' + p.al_license_number : '')));

      var tdOwner = el('td', '', p.owner_client_id ? (clientMap[p.owner_client_id] || 'ID #' + p.owner_client_id) : '—');
      var tdRate = el('td', '', fmtEUR(p.nightly_rate_eur) + '/noite');

      var tdPub = el('td');
      var pubBtn = el('button', 'btn btn-sm ' + (p.is_published ? 'btn-primary' : 'btn-secondary'), p.is_published ? 'Publicada' : 'Oculta');
      pubBtn.type = 'button';
      pubBtn.addEventListener('click', async function () {
        var up = await sb.from('properties').update({ is_published: !p.is_published }).eq('id', p.id);
        if (up.error) return showToast('Erro: ' + up.error.message, true);
        showToast(!p.is_published ? 'Moradia publicada no site.' : 'Moradia ocultada do site.');
        await loadAllData();
      });
      tdPub.appendChild(pubBtn);

      var tdAct = el('td');
      var acts = el('div', 'action-group');
      var stmtLink = el('a', 'btn-edit-ghost', 'Extrato PDF');
      stmtLink.href = 'extrato.html?property=' + encodeURIComponent(String(p.id));

      var editBtn = el('button', 'btn-edit-ghost', 'Editar');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { startEditProperty(p); });

      var delBtn = el('button', 'btn-danger-ghost', 'Apagar');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Apagar "' + p.name + '" e todos os seus registos associados?')) return;
        var del = await sb.from('properties').delete().eq('id', p.id);
        if (del.error) return showToast('Erro ao apagar: ' + del.error.message, true);
        if (state.editingPropertyId === p.id) resetPropertyForm();
        showToast('Moradia removida.');
        await loadAllData();
      });

      acts.appendChild(stmtLink);
      acts.appendChild(editBtn);
      acts.appendChild(delBtn);
      tdAct.appendChild(acts);

      tr.appendChild(tdName);
      tr.appendChild(tdOwner);
      tr.appendChild(tdRate);
      tr.appendChild(tdPub);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Inspections & Calendar CRUD
     ------------------------------------------------------------------------ */
  function resetInspectionForm() {
    state.editingInspectionId = null;
    qs('#inspection-form').reset();
    qs('#i-date').value = new Date().toISOString().slice(0, 10);
    qs('#insp-form-title').textContent = 'Registar Vistoria / Manutenção';
    qs('#insp-submit-btn').textContent = 'Registar Vistoria';
    qs('#insp-edit-banner').hidden = true;
  }

  function startEditInspection(insp) {
    state.editingInspectionId = insp.id;
    qs('#i-property').value = String(insp.property_id);
    qs('#i-date').value = insp.inspection_date;
    qs('#i-status').value = insp.status;
    qs('#i-title').value = insp.title;
    qs('#i-desc').value = insp.description;
    qs('#i-cost').value = insp.cost_eur || 0;
    qs('#i-photos').value = insp.photos_count || 0;
    qs('#insp-form-title').textContent = 'Editar Vistoria';
    qs('#insp-submit-btn').textContent = 'Guardar Alterações';
    qs('#insp-edit-text').textContent = 'A editar: ' + insp.title;
    qs('#insp-edit-banner').hidden = false;
    qs('#i-title').focus();
  }

  function renderInspections() {
    var tbody = qs('#inspections-tbody');
    if (!tbody) return;
    clearNode(tbody);

    var pFilter = qs('#insp-filter-property').value;
    var rows = state.inspections.filter(function (i) {
      return pFilter === 'all' || String(i.property_id) === pFilter;
    });

    if (!rows.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'Ainda não existem vistorias neste filtro.');
      tdE.colSpan = 5;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }

    var propMap = {};
    state.properties.forEach(function (p) { propMap[p.id] = p.name; });

    rows.forEach(function (insp) {
      var tr = el('tr');
      tr.appendChild(el('td', '', fmtDate(insp.inspection_date)));

      var tdInfo = el('td');
      tdInfo.appendChild(el('span', 'cell-title', (propMap[insp.property_id] || 'Moradia #' + insp.property_id) + ' — ' + insp.title));
      tdInfo.appendChild(el('span', 'cell-sub', insp.description + (insp.photos_count ? ' (' + insp.photos_count + ' fotos)' : '')));

      tr.appendChild(el('td', '', fmtEUR(insp.cost_eur)));

      var tdSt = el('td');
      tdSt.appendChild(el('span', 'status-pill pill-' + insp.status, STATUS_LABELS[insp.status] || insp.status));

      var tdAct = el('td');
      var acts = el('div', 'action-group');
      var paths = Array.isArray(insp.photo_paths) ? insp.photo_paths : [];
      if (paths.length > 0) {
        var photosBtn = el('button', 'btn btn-sun btn-sm', 'Fotos (' + paths.length + ')');
        photosBtn.type = 'button';
        photosBtn.addEventListener('click', function () { openInspectionGallery(insp); });
        acts.appendChild(photosBtn);
      }

      var editBtn = el('button', 'btn-edit-ghost', 'Editar');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { startEditInspection(insp); });

      var delBtn = el('button', 'btn-danger-ghost', 'Apagar');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Remover esta vistoria e as respetivas fotos?')) return;
        if (paths.length > 0) {
          await sb.storage.from('inspection-photos').remove(paths);
        }
        var del = await sb.from('inspections').delete().eq('id', insp.id);
        if (del.error) return showToast('Erro: ' + del.error.message, true);
        if (state.editingInspectionId === insp.id) resetInspectionForm();
        showToast('Vistoria removida.');
        await loadAllData();
      });
      acts.appendChild(editBtn);
      acts.appendChild(delBtn);
      tdAct.appendChild(acts);

      tr.appendChild(tdInfo);
      tr.appendChild(tdSt);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  function renderCalendarTable() {
    var tbody = qs('#calendar-tbody');
    if (!tbody) return;
    clearNode(tbody);

    var pFilter = qs('#cal-filter-property').value;
    var rows = state.calendarEntries.filter(function (c) {
      return pFilter === 'all' || String(c.property_id) === pFilter;
    });

    if (!rows.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'Sem entradas de calendário neste filtro.');
      tdE.colSpan = 5;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }

    var propMap = {};
    state.properties.forEach(function (p) { propMap[p.id] = p.name; });

    rows.forEach(function (entry) {
      var tr = el('tr');
      tr.appendChild(el('td', '', fmtDate(entry.entry_date)));

      var tdProp = el('td');
      tdProp.appendChild(el('span', 'cell-title', propMap[entry.property_id] || 'Moradia #' + entry.property_id));
      if (entry.notes) tdProp.appendChild(el('span', 'cell-sub', entry.notes));

      var pillClass = entry.entry_type === 'booked' ? 'pill-contacted' : (entry.entry_type === 'owner' ? 'pill-new' : 'pill-ok');
      var tdType = el('td');
      tdType.appendChild(el('span', 'status-pill ' + pillClass, STATUS_LABELS[entry.entry_type] || entry.entry_type));

      tr.appendChild(tdProp);
      tr.appendChild(tdType);
      tr.appendChild(el('td', '', entry.entry_type === 'booked' ? fmtEUR(entry.nightly_gross_eur) : '—'));

      var tdAct = el('td');
      var acts = el('div', 'action-group');
      var editBtn = el('button', 'btn-edit-ghost', 'Editar');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () {
        qs('#cal-property').value = String(entry.property_id);
        qs('#cal-start').value = entry.entry_date;
        qs('#cal-end').value = entry.entry_date;
        qs('#cal-type').value = entry.entry_type;
        qs('#cal-rate').value = entry.nightly_gross_eur || 0;
        qs('#cal-notes').value = entry.notes || '';
        qs('#cal-start').focus();
      });

      var delBtn = el('button', 'btn-danger-ghost', 'Remover');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Remover o registo de ' + fmtDate(entry.entry_date) + '?')) return;
        var del = await sb.from('calendar_entries').delete().eq('id', entry.id);
        if (del.error) return showToast('Erro ao remover: ' + del.error.message, true);
        showToast('Entrada removida.');
        await loadAllData();
      });
      acts.appendChild(editBtn);
      acts.appendChild(delBtn);
      tdAct.appendChild(acts);
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Event Bindings
     ------------------------------------------------------------------------ */
  function initBindings() {
    // Login submit (team-only, with local brute-force cooldown after 3 failures)
    qs('#admin-login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAuthAlert('');
      var btn = qs('#admin-login-submit');
      var nowMs = Date.now();
      if (state.lockoutUntil > nowMs) {
        var secs = Math.ceil((state.lockoutUntil - nowMs) / 1000);
        showAuthAlert('Demasiadas tentativas. Aguarde ' + secs + 's antes de tentar novamente.', 'error');
        return;
      }

      btn.disabled = true;
      var rawUser = qs('#login-email').value.trim();
      var password = qs('#login-password').value;

      // Allow short username "admin" mapped to admin@poente.pt
      var email = rawUser.toLowerCase() === 'admin' ? 'admin@poente.pt' : rawUser;
      var res = await sb.auth.signInWithPassword({ email: email, password: password });
      btn.disabled = false;
      if (res.error) {
        state.failedLogins += 1;
        if (state.failedLogins >= 3) {
          state.lockoutUntil = Date.now() + 15000;
          state.failedLogins = 0;
          showAuthAlert('Demasiadas tentativas falhadas. Aguarde 15 segundos antes de tentar novamente.', 'error');
        } else {
          showAuthAlert('Credenciais inválidas ou acesso não autorizado.', 'error');
        }
        return;
      }
      state.failedLogins = 0;
      state.lockoutUntil = 0;
      await checkSession();
    });

    // Logout buttons
    async function doLogout() {
      if (sb) await sb.auth.signOut();
      await checkSession();
    }
    qs('#admin-logout-btn').addEventListener('click', doLogout);
    qs('#denied-logout-btn').addEventListener('click', doLogout);

    // Copy UID
    qs('#copy-uid-btn').addEventListener('click', function () {
      var uid = qs('#denied-user-id').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(uid).then(function () { showToast('User ID copiado!'); });
      }
    });

    // Password modal
    var pwModal = qs('#pw-modal');
    function closePwModal() {
      pwModal.classList.remove('is-open');
      pwModal.setAttribute('aria-hidden', 'true');
      qs('#pw-alert').hidden = true;
      qs('#pw-form').reset();
    }
    qs('#admin-pw-btn').addEventListener('click', function () {
      pwModal.classList.add('is-open');
      pwModal.setAttribute('aria-hidden', 'false');
    });
    qs('#pw-modal-close').addEventListener('click', closePwModal);
    pwModal.addEventListener('click', function (e) { if (e.target === pwModal) closePwModal(); });
    qs('#pw-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var p1 = qs('#pw-new').value;
      var p2 = qs('#pw-confirm').value;
      var alertBox = qs('#pw-alert');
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
      closePwModal();
      showToast('Palavra-passe atualizada com sucesso!');
    });

    qs('#admin-refresh-btn').addEventListener('click', loadAllData);

    // Tabs
    qsa('[data-admin-tab]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var target = tab.getAttribute('data-admin-tab');
        qsa('[data-admin-tab]').forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        qsa('.app-panel').forEach(function (p) {
          p.classList.toggle('is-active', p.id === 'admin-panel-' + target);
        });
      });
    });

    // Filters
    qs('#clients-search').addEventListener('input', renderClients);
    qs('#clients-filter-type').addEventListener('change', renderClients);
    qs('#clients-filter-status').addEventListener('change', renderClients);
    qs('#bookings-search').addEventListener('input', renderBookings);
    qs('#bookings-filter-status').addEventListener('change', renderBookings);
    qs('#inquiries-filter-status').addEventListener('change', renderInquiries);
    qs('#inquiries-search').addEventListener('input', renderInquiries);
    qs('#properties-filter-zone').addEventListener('change', renderProperties);
    qs('#insp-filter-property').addEventListener('change', renderInspections);
    qs('#cal-filter-property').addEventListener('change', renderCalendarTable);

    // Manual inquiry toggle & submit
    var inqDrawer = qs('#inquiry-drawer');
    qs('#toggle-inquiry-form-btn').addEventListener('click', function () { inqDrawer.hidden = !inqDrawer.hidden; });
    qs('#cancel-inquiry-btn').addEventListener('click', function () { inqDrawer.hidden = true; });
    qs('#inquiry-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var payload = {
        inquiry_type: qs('#inq-type').value,
        zone: qs('#inq-zone').value,
        full_name: qs('#inq-name').value.trim(),
        email: qs('#inq-email').value.trim(),
        phone: qs('#inq-phone').value.trim() || null,
        plan_interest: qs('#inq-plan').value.trim() || null,
        message: qs('#inq-msg').value.trim() || null,
        status: 'new'
      };
      var res = await sb.from('inquiries').insert([payload]);
      if (res.error) return showToast('Erro ao criar pedido: ' + res.error.message, true);
      qs('#inquiry-form').reset();
      inqDrawer.hidden = true;
      showToast('Pedido manual registado!');
      await loadAllData();
    });

    // Client create / update
    qs('#client-cancel-edit').addEventListener('click', resetClientForm);
    qs('#client-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var payload = {
        client_type: qs('#c-type').value,
        preferred_language: qs('#c-lang').value,
        full_name: qs('#c-name').value.trim(),
        email: qs('#c-email').value.trim(),
        phone: qs('#c-phone').value.trim() || null,
        nif: qs('#c-nif').value.trim() || null,
        plan: qs('#c-plan').value,
        status: qs('#c-status').value,
        notes: qs('#c-notes').value.trim() || null
      };
      var res = state.editingClientId
        ? await sb.from('clients').update(payload).eq('id', state.editingClientId)
        : await sb.from('clients').insert([payload]);

      if (res.error) return showToast('Erro ao guardar cliente: ' + res.error.message, true);
      showToast(state.editingClientId ? 'Cliente atualizado!' : 'Novo cliente inserido!');
      resetClientForm();
      await loadAllData();
    });

    // Property create / update
    qs('#property-cancel-edit').addEventListener('click', resetPropertyForm);
    qs('#property-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var name = qs('#p-name').value.trim();
      var zone = qs('#p-zone').value;
      var desc = qs('#p-desc').value.trim();
      var ownerVal = qs('#p-owner').value;
      var hasPool = qs('#p-pool').checked;
      var hasGarden = qs('#p-garden').checked;

      var payload = {
        owner_client_id: ownerVal ? Number(ownerVal) : null,
        name: name,
        zone: zone === 'fonte_telha' ? 'caparica' : zone,
        location_label_pt: ZONE_LABELS[zone] || zone,
        location_label_en: ZONE_LABELS[zone] || zone,
        typology: qs('#p-typo').value,
        bedrooms: parseInt(qs('#p-bedrooms').value, 10) || 3,
        max_guests: parseInt(qs('#p-guests').value, 10) || 6,
        nightly_rate_eur: parseFloat(qs('#p-rate').value) || 0,
        al_license_number: qs('#p-al').value.trim() || null,
        image_url: qs('#p-image').value,
        description_pt: desc,
        description_en: desc,
        has_pool: hasPool,
        has_garden: hasGarden,
        is_published: qs('#p-published').checked
      };

      var res;
      if (state.editingPropertyId) {
        res = await sb.from('properties').update(payload).eq('id', state.editingPropertyId);
      } else {
        payload.slug = slugify(name) + '-' + String(Date.now()).slice(-4);
        payload.is_sample = false;
        payload.amenities_pt = [hasPool ? 'Piscina privativa' : null, hasGarden ? 'Jardim cuidado' : null, 'Check-in presencial'].filter(Boolean);
        payload.amenities_en = [hasPool ? 'Private pool' : null, hasGarden ? 'Landscaped garden' : null, 'In-person check-in'].filter(Boolean);
        res = await sb.from('properties').insert([payload]);
      }

      if (res.error) return showToast('Erro ao guardar moradia: ' + res.error.message, true);
      showToast(state.editingPropertyId ? 'Moradia atualizada!' : 'Moradia registada!');
      resetPropertyForm();
      await loadAllData();
    });

    // Inspection create / update
    var today = new Date().toISOString().slice(0, 10);
    qs('#i-date').value = today;
    qs('#cal-start').value = today;
    qs('#cal-end').value = today;

    qs('#insp-cancel-edit').addEventListener('click', resetInspectionForm);
    qs('#inspection-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var propId = Number(qs('#i-property').value || 0);
      if (!propId) return showToast('Crie uma moradia primeiro.', true);

      var fileInput = qs('#i-files');
      var files = fileInput && fileInput.files ? Array.prototype.slice.call(fileInput.files) : [];
      var allowedTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
      if (files.length > 10) return showToast('Máximo de 10 fotos por envio.', true);
      for (var fi = 0; fi < files.length; fi++) {
        if (!allowedTypes[files[fi].type]) return showToast('Formato não suportado: use JPEG, PNG ou WEBP.', true);
        if (files[fi].size > 5 * 1024 * 1024) return showToast('Cada foto deve ter no máximo 5 MB.', true);
      }

      var manualCount = parseInt(qs('#i-photos').value, 10) || 0;
      var payload = {
        property_id: propId,
        inspection_date: qs('#i-date').value,
        status: qs('#i-status').value,
        title: qs('#i-title').value.trim(),
        description: qs('#i-desc').value.trim(),
        cost_eur: parseFloat(qs('#i-cost').value) || 0,
        photos_count: manualCount
      };

      var savedRow = null;
      if (state.editingInspectionId) {
        var upRes = await sb.from('inspections').update(payload).eq('id', state.editingInspectionId).select('id, photo_paths').single();
        if (upRes.error) return showToast('Erro ao atualizar vistoria: ' + upRes.error.message, true);
        savedRow = upRes.data;
      } else {
        var insRes = await sb.from('inspections').insert([payload]).select('id, photo_paths').single();
        if (insRes.error) return showToast('Erro ao guardar vistoria: ' + insRes.error.message, true);
        savedRow = insRes.data;
      }

      if (files.length > 0 && savedRow) {
        var existingPaths = Array.isArray(savedRow.photo_paths) ? savedRow.photo_paths.slice() : [];
        var uploaded = [];
        for (var u = 0; u < files.length; u++) {
          var ext = allowedTypes[files[u].type] || 'jpg';
          var storagePath = propId + '/' + savedRow.id + '/' + Date.now() + '-' + u + '.' + ext;
          var upFile = await sb.storage.from('inspection-photos').upload(storagePath, files[u], {
            contentType: files[u].type,
            upsert: false
          });
          if (!upFile.error) uploaded.push(storagePath);
        }
        if (uploaded.length > 0) {
          var merged = existingPaths.concat(uploaded).slice(0, 20);
          await sb.from('inspections').update({
            photo_paths: merged,
            photos_count: Math.max(manualCount, merged.length)
          }).eq('id', savedRow.id);
        }
      }

      showToast(state.editingInspectionId ? 'Vistoria atualizada!' : 'Vistoria registada!');
      resetInspectionForm();
      await loadAllData();
    });

    // Gallery Modal close
    var galModal = qs('#gallery-modal');
    function closeGallery() {
      galModal.classList.remove('is-open');
      galModal.setAttribute('aria-hidden', 'true');
      clearNode(qs('#gallery-grid'));
    }
    qs('#gallery-close').addEventListener('click', closeGallery);
    galModal.addEventListener('click', function (e) { if (e.target === galModal) closeGallery(); });

    // Guide & QR bindings
    qs('#g-property').addEventListener('change', loadSelectedGuideToForm);
    qs('#g-code').addEventListener('input', renderQrPreview);
    qs('#g-rotate-code').addEventListener('click', function () {
      var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      var out = '';
      var arr = new Uint8Array(8);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
        for (var k = 0; k < 8; k++) out += chars[arr[k] % chars.length];
      } else {
        for (var k2 = 0; k2 < 8; k2++) out += chars[Math.floor(Math.random() * chars.length)];
      }
      qs('#g-code').value = out;
      renderQrPreview();
    });

    qs('#guide-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var propId = Number(qs('#g-property').value || 0);
      if (!propId) return showToast('Selecione uma moradia.', true);
      var code = qs('#g-code').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 6) return showToast('O código deve ter entre 6 e 24 caracteres A-Z / 0-9.', true);
      qs('#g-code').value = code;

      var existing = state.guides.find(function (g) { return g.property_id === propId; });
      var payload = {
        property_id: propId,
        access_code: code,
        wifi_ssid: qs('#g-wifi-ssid').value.trim(),
        wifi_password: qs('#g-wifi-pass').value,
        checkin_time: qs('#g-checkin').value.trim() || '16:00',
        checkout_time: qs('#g-checkout').value.trim() || '11:00',
        emergency_phone: qs('#g-phone').value.trim() || '+351 910 000 000',
        house_notes_pt: qs('#g-notes-pt').value.trim(),
        house_notes_en: qs('#g-notes-en').value.trim(),
        is_active: qs('#g-active').checked
      };

      var res = existing
        ? await sb.from('property_guides').update(payload).eq('id', existing.id)
        : await sb.from('property_guides').insert([payload]);

      if (res.error) return showToast('Erro ao guardar guia: ' + res.error.message, true);
      showToast('Guia Digital guardado!');
      await loadAllData();
    });

    qs('#qr-copy-link').addEventListener('click', function () {
      var url = qs('#qr-open-link').href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { showToast('Link do Guia copiado!'); });
      }
    });

    qs('#qr-print-btn').addEventListener('click', function () {
      document.body.classList.add('printing-qr');
      window.print();
      setTimeout(function () { document.body.classList.remove('printing-qr'); }, 500);
    });

    // Calendar upsert range
    qs('#calendar-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var propId = qs('#cal-property').value;
      if (!propId) return showToast('Crie uma moradia primeiro.', true);
      var start = new Date(qs('#cal-start').value + 'T00:00:00Z');
      var end = new Date(qs('#cal-end').value + 'T00:00:00Z');
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
        return showToast('Intervalo de datas inválido.', true);
      }
      var rows = [];
      var cur = new Date(start.getTime());
      var typeVal = qs('#cal-type').value;
      var rateVal = typeVal === 'booked' ? (parseFloat(qs('#cal-rate').value) || 0) : 0;
      var notesVal = qs('#cal-notes').value.trim() || null;

      while (cur <= end && rows.length < 180) {
        rows.push({
          property_id: Number(propId),
          entry_date: cur.toISOString().slice(0, 10),
          entry_type: typeVal,
          nightly_gross_eur: rateVal,
          notes: notesVal
        });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }

      var res = await sb.from('calendar_entries').upsert(rows, { onConflict: 'property_id,entry_date' });
      if (res.error) return showToast('Erro ao gravar datas: ' + res.error.message, true);
      showToast(rows.length + ' dia(s) gravado(s) no calendário!');
      await loadAllData();
    });
  }

  /* ------------------------------------------------------------------------
     Inspection Photo Gallery (Signed URLs) & Digital Guide / QR Preview
     ------------------------------------------------------------------------ */
  async function openInspectionGallery(insp) {
    var modal = qs('#gallery-modal');
    var grid = qs('#gallery-grid');
    qs('#gallery-title').textContent = insp.title + ' (' + fmtDate(insp.inspection_date) + ')';
    clearNode(grid);
    grid.appendChild(el('div', 'empty-state', 'A carregar fotos seguras...'));
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');

    var paths = Array.isArray(insp.photo_paths) ? insp.photo_paths : [];
    var signed = await sb.storage.from('inspection-photos').createSignedUrls(paths, 3600);
    clearNode(grid);

    if (signed.error || !signed.data || !signed.data.length) {
      grid.appendChild(el('div', 'empty-state', 'Não foi possível gerar links seguros para as fotos.'));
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
      var delBtn = el('button', 'btn-danger-ghost', 'Apagar');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (!window.confirm('Apagar esta foto permanentemente?')) return;
        var pathToRemove = paths[idx];
        await sb.storage.from('inspection-photos').remove([pathToRemove]);
        var remaining = paths.filter(function (p) { return p !== pathToRemove; });
        await sb.from('inspections').update({ photo_paths: remaining, photos_count: remaining.length }).eq('id', insp.id);
        showToast('Foto removida.');
        await loadAllData();
        var updated = state.inspections.find(function (x) { return x.id === insp.id; });
        if (updated && updated.photo_paths && updated.photo_paths.length) {
          openInspectionGallery(updated);
        } else {
          modal.classList.remove('is-open');
          modal.setAttribute('aria-hidden', 'true');
        }
      });
      foot.appendChild(delBtn);
      card.appendChild(foot);
      grid.appendChild(card);
    });
  }

  function loadSelectedGuideToForm() {
    var sel = qs('#g-property');
    if (!sel || !sel.value) return;
    var propId = Number(sel.value);
    var guide = state.guides.find(function (g) { return g.property_id === propId; });
    if (guide) {
      qs('#g-code').value = guide.access_code || '';
      qs('#g-wifi-ssid').value = guide.wifi_ssid || '';
      qs('#g-wifi-pass').value = guide.wifi_password || '';
      qs('#g-checkin').value = guide.checkin_time || '16:00';
      qs('#g-checkout').value = guide.checkout_time || '11:00';
      qs('#g-phone').value = guide.emergency_phone || '+351 910 000 000';
      qs('#g-notes-pt').value = guide.house_notes_pt || '';
      qs('#g-notes-en').value = guide.house_notes_en || '';
      qs('#g-active').checked = Boolean(guide.is_active);
    } else {
      qs('#g-code').value = 'POENTE' + String(propId).padStart(2, '0');
      qs('#g-wifi-ssid').value = '';
      qs('#g-wifi-pass').value = '';
      qs('#g-checkin').value = '16:00';
      qs('#g-checkout').value = '11:00';
      qs('#g-phone').value = '+351 910 000 000';
      qs('#g-notes-pt').value = '';
      qs('#g-notes-en').value = '';
      qs('#g-active').checked = true;
    }
    renderQrPreview();
  }

  function renderQrPreview() {
    var sel = qs('#g-property');
    var box = qs('#qr-svg-box');
    if (!sel || !sel.value || !box) return;
    var prop = state.properties.find(function (p) { return p.id === Number(sel.value); });
    if (!prop) return;

    var code = (qs('#g-code').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    var baseOrigin = (window.location.protocol === 'https:' || window.location.protocol === 'http:')
      ? window.location.origin
      : 'https://poente-book.netlify.app';
    var url = baseOrigin + '/guia.html?casa=' + encodeURIComponent(prop.slug) + '&codigo=' + encodeURIComponent(code || 'CODIGO');

    qs('#qr-villa-name').textContent = prop.name;
    qs('#qr-code-pill').textContent = 'CÓDIGO: ' + (code || '—');
    qs('#qr-url-caption').textContent = url;
    qs('#qr-open-link').href = 'guia.html?casa=' + encodeURIComponent(prop.slug) + '&codigo=' + encodeURIComponent(code);

    clearNode(box);
    if (window.POENTE_QR && code.length >= 6) {
      box.appendChild(window.POENTE_QR.createSvgElement(url, { size: 220, fg: '#163A4A', bg: '#FFFFFF' }));
    } else {
      box.appendChild(el('span', 'cell-sub', 'Indique um código (6+ caracteres)'));
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initBindings();
    checkSession();
  });
})();
