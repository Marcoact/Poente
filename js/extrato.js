/* ==========================================================================
   POENTE — Printable Monthly Owner Statement (PDF via window.print())
   Protected by Supabase Auth + RLS (works for both Team and Property Owners).
   100% safe DOM construction via textContent.
   ========================================================================== */

(function () {
  'use strict';

  var sb = window.POENTE_SB && window.POENTE_SB.client;

  var PLAN_RATES = {
    full: { label: 'Gestão Total 360°', desc: 'Comissão 22% + IVA sobre receita bruta', pct: 0.22, fixed: 0 },
    mid: { label: 'Média Duração', desc: 'Comissão 12% + IVA sobre receita bruta', pct: 0.12, fixed: 0 },
    homecare: { label: 'Home Care · Guardião', desc: 'Avença fixa mensal (190 € + IVA)', pct: 0, fixed: 190 },
    none: { label: 'Padrão (22%)', desc: 'Comissão referência 22% + IVA', pct: 0.22, fixed: 0 }
  };

  var state = {
    isTeam: false,
    properties: [],
    selectedPropId: null,
    monthStr: ''
  };

  function qs(sel) { return document.querySelector(sel); }
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = String(txt);
    return n;
  }

  function fmtEUR(num) {
    try {
      return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(num || 0));
    } catch (e) {
      return Number(num || 0).toFixed(2) + ' €';
    }
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
    return isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-PT');
  }

  function monthLabel(ym) {
    var parts = ym.split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10) - 1;
    var names = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    return (names[m] || ym) + ' ' + y;
  }

  function monthRange(ym) {
    var parts = ym.split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      start: ym + '-01',
      end: ym + '-' + String(lastDay).padStart(2, '0')
    };
  }

  async function init() {
    if (!sb) {
      qs('#stmt-denied-view').classList.remove('is-hidden');
      return;
    }

    var sess = await sb.auth.getSession();
    var user = sess.data && sess.data.session && sess.data.session.user;
    if (!user) {
      qs('#stmt-denied-view').classList.remove('is-hidden');
      return;
    }

    var tm = await sb.from('team_members').select('user_id').eq('user_id', user.id).maybeSingle();
    state.isTeam = Boolean(tm.data);
    qs('#stmt-back-link').href = state.isTeam ? 'admin.html' : 'portal.html';

    // Fetch allowed properties
    var propsQuery = sb.from('properties').select('id, name, location_label_pt, al_license_number, owner_client_id').order('id');
    if (!state.isTeam) {
      var cl = await sb.from('clients').select('id').eq('auth_user_id', user.id).maybeSingle();
      if (!cl.data) {
        qs('#stmt-denied-view').classList.remove('is-hidden');
        return;
      }
      propsQuery = propsQuery.eq('owner_client_id', cl.data.id);
    }

    var pRes = await propsQuery;
    state.properties = pRes.data || [];
    if (!state.properties.length) {
      qs('#stmt-denied-view').classList.remove('is-hidden');
      return;
    }

    var params = new URLSearchParams(window.location.search);
    var reqProp = Number(params.get('property') || 0);
    var now = new Date();
    var defMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    state.monthStr = /^\d{4}-\d{2}$/.test(params.get('month') || '') ? params.get('month') : defMonth;

    var propSel = qs('#stmt-prop-select');
    propSel.textContent = '';
    state.properties.forEach(function (p) {
      var opt = el('option', '', p.name);
      opt.value = String(p.id);
      propSel.appendChild(opt);
    });

    state.selectedPropId = state.properties.some(function (p) { return p.id === reqProp; }) ? reqProp : state.properties[0].id;
    propSel.value = String(state.selectedPropId);
    qs('#stmt-month-input').value = state.monthStr;

    propSel.addEventListener('change', function () {
      state.selectedPropId = Number(propSel.value);
      loadStatement();
    });
    qs('#stmt-month-input').addEventListener('change', function () {
      if (/^\d{4}-\d{2}$/.test(qs('#stmt-month-input').value)) {
        state.monthStr = qs('#stmt-month-input').value;
        loadStatement();
      }
    });
    qs('#stmt-print-btn').addEventListener('click', function () { window.print(); });

    qs('#stmt-sheet-wrap').classList.remove('is-hidden');
    await loadStatement();
  }

  async function loadStatement() {
    var prop = state.properties.find(function (p) { return p.id === state.selectedPropId; });
    if (!prop) return;

    var rng = monthRange(state.monthStr);

    var promises = [
      sb.from('calendar_entries')
        .select('entry_date, entry_type, nightly_gross_eur, notes')
        .eq('property_id', prop.id)
        .gte('entry_date', rng.start)
        .lte('entry_date', rng.end)
        .order('entry_date'),
      sb.from('inspections')
        .select('inspection_date, title, description, cost_eur, photos_count')
        .eq('property_id', prop.id)
        .gte('inspection_date', rng.start)
        .lte('inspection_date', rng.end)
        .order('inspection_date')
    ];

    if (prop.owner_client_id) {
      promises.push(sb.from('clients').select('full_name, email, nif, plan').eq('id', prop.owner_client_id).maybeSingle());
    }

    var results = await Promise.all(promises);
    var calRows = results[0].data || [];
    var inspRows = results[1].data || [];
    var owner = results[2] && results[2].data ? results[2].data : null;

    var planKey = (owner && owner.plan && PLAN_RATES[owner.plan]) ? owner.plan : 'full';
    var plan = PLAN_RATES[planKey];

    var bookedCount = 0;
    var ownerCount = 0;
    var cleanCount = 0;
    var grossTotal = 0;

    calRows.forEach(function (r) {
      if (r.entry_type === 'booked') {
        bookedCount += 1;
        grossTotal += Number(r.nightly_gross_eur || 0);
      } else if (r.entry_type === 'owner') {
        ownerCount += 1;
      } else if (r.entry_type === 'clean') {
        cleanCount += 1;
      }
    });

    var maintTotal = 0;
    inspRows.forEach(function (i) { maintTotal += Number(i.cost_eur || 0); });

    var feeBase = plan.fixed > 0 ? plan.fixed : (grossTotal * plan.pct);
    var feeVat = feeBase * 0.23;
    var netPayout = grossTotal - feeBase - feeVat - maintTotal;

    var mLabel = monthLabel(state.monthStr);
    document.title = 'Poente — Extrato ' + prop.name + ' (' + mLabel + ')';
    qs('#st-period-title').textContent = 'Extrato Mensal · ' + mLabel;
    qs('#st-generated-date').textContent = 'Emitido em ' + new Date().toLocaleDateString('pt-PT');

    qs('#st-prop-name').textContent = prop.name;
    qs('#st-prop-sub').textContent = prop.location_label_pt + (prop.al_license_number ? ' · AL ' + prop.al_license_number : '');

    qs('#st-owner-name').textContent = owner ? owner.full_name : 'Proprietário não associado';
    qs('#st-owner-sub').textContent = owner ? (owner.email + (owner.nif ? ' · NIF ' + owner.nif : '')) : '—';

    qs('#st-plan-name').textContent = plan.label;
    qs('#st-plan-sub').textContent = plan.desc;

    qs('#st-nights-booked').textContent = String(bookedCount);
    qs('#st-nights-other').textContent = ownerCount + ' / ' + cleanCount;
    qs('#st-gross').textContent = fmtEUR(grossTotal);
    qs('#st-net').textContent = fmtEUR(netPayout);

    // Finance table
    var finBody = qs('#st-finance-tbody');
    finBody.textContent = '';
    var finLines = [
      ['Receita bruta de reservas (' + bookedCount + ' noites)', fmtEUR(grossTotal), false],
      ['Comissão de gestão Poente (' + plan.label + ')', '− ' + fmtEUR(feeBase), false],
      ['IVA sobre gestão (23%)', '− ' + fmtEUR(feeVat), false],
      ['Despesas de manutenção aprovadas (' + inspRows.length + ' registos)', '− ' + fmtEUR(maintTotal), false],
      ['Total Líquido a Transferir ao Proprietário', fmtEUR(netPayout), true]
    ];
    finLines.forEach(function (line) {
      var tr = el('tr', line[2] ? 'stmt-total-row' : '');
      tr.appendChild(el('td', '', line[0]));
      var tdVal = el('td', '', line[1]);
      tdVal.style.textAlign = 'right';
      tr.appendChild(tdVal);
      finBody.appendChild(tr);
    });

    // Calendar table
    var calBody = qs('#st-cal-tbody');
    calBody.textContent = '';
    var typeNames = { booked: 'Reserva', owner: 'Uso próprio', clean: 'Limpeza / Troca' };
    if (!calRows.length) {
      var tr0 = el('tr');
      var td0 = el('td', 'empty-state', 'Sem movimentos de calendário neste mês.');
      td0.colSpan = 4;
      tr0.appendChild(td0);
      calBody.appendChild(tr0);
    } else {
      calRows.forEach(function (r) {
        var tr = el('tr');
        tr.appendChild(el('td', '', fmtDate(r.entry_date)));
        tr.appendChild(el('td', '', typeNames[r.entry_type] || r.entry_type));
        tr.appendChild(el('td', '', r.notes || '—'));
        var tdAmt = el('td', '', r.entry_type === 'booked' ? fmtEUR(r.nightly_gross_eur) : '—');
        tdAmt.style.textAlign = 'right';
        tr.appendChild(tdAmt);
        calBody.appendChild(tr);
      });
    }

    // Inspections table
    var inspBody = qs('#st-insp-tbody');
    inspBody.textContent = '';
    if (!inspRows.length) {
      var trI0 = el('tr');
      var tdI0 = el('td', 'empty-state', 'Sem vistorias ou manutenções registadas neste mês.');
      tdI0.colSpan = 4;
      trI0.appendChild(tdI0);
      inspBody.appendChild(trI0);
    } else {
      inspRows.forEach(function (i) {
        var tr = el('tr');
        tr.appendChild(el('td', '', fmtDate(i.inspection_date)));
        var tdD = el('td');
        tdD.appendChild(el('span', 'cell-title', i.title));
        tdD.appendChild(el('span', 'cell-sub', i.description));
        tr.appendChild(tdD);
        tr.appendChild(el('td', '', String(i.photos_count || 0)));
        var tdC = el('td', '', fmtEUR(i.cost_eur));
        tdC.style.textAlign = 'right';
        tr.appendChild(tdC);
        inspBody.appendChild(tr);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
