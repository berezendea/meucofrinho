/* Meu Cofrinho 4 — interface.
   Depende de data.js (window.CF). Tudo que vem do armazenamento passa por CF.sanitize antes de ser usado. */
(function () {
  'use strict';
  var D = window.CF;
  var KEY = 'cofrinho-dados-v3', LEGACY_KEY = 'meu-cofrinho-v1';
  var CORRUPT_KEY = 'cofrinho-dados-ilegiveis', PREV_KEY = 'cofrinho-antes-da-ultima-troca';
  var SINGLE = !!window.COFRINHO_SINGLE;
  var VERSION = '4.0';

  /* ---------- utilidades de tela ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var money = D.fmt;
  function today() { return D.ymd(new Date()); }
  function curKey() { return D.keyOf(new Date()); }
  function dayLabel(s) {
    var p = s.split('-').map(Number), dt = new Date(p[0], p[1] - 1, p[2]);
    if (s === today()) return 'Hoje';
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (s === D.ymd(y)) return 'Ontem';
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
  }
  function dayLong(s) {
    var p = s.split('-').map(Number), dt = new Date(p[0], p[1] - 1, p[2]);
    return (s === today() ? 'Hoje · ' : '') + dt.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function daysLeft() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1; }
  function dot(color) { return '<i class="dot" style="--c:' + esc(color) + '"></i>'; }
  function svgIcon(p, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  var I = {
    home: svgIcon('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>'),
    list: svgIcon('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
    goal: svgIcon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
    plan: svgIcon('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'),
    more: svgIcon('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
    plus: svgIcon('<path d="M12 5v14M5 12h14"/>', 26).replace('stroke-width="1.8"', 'stroke-width="2.4"'),
    l: svgIcon('<path d="M15 6l-6 6 6 6"/>'), r: svgIcon('<path d="M9 6l6 6-6 6"/>')
  };

  /* ---------- armazenamento ---------- */
  var storageOK = true;
  function readRaw(k) { try { return localStorage.getItem(k); } catch (e) { storageOK = false; return null; } }
  function writeRaw(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { storageOK = false; return false; } }
  function removeRaw(k) { try { localStorage.removeItem(k); } catch (e) { storageOK = false; } }

  var S, notice = { recovered: false, migrated: false, posted: 0 };
  function loadState() {
    var raw = readRaw(KEY);
    if (raw) {
      try { return D.sanitize(JSON.parse(raw)).data; }
      catch (e) { writeRaw(CORRUPT_KEY, raw); notice.recovered = true; return D.blank(); }
    }
    var legacy = readRaw(LEGACY_KEY);
    if (legacy) {
      try { var r = D.sanitize(JSON.parse(legacy)); notice.migrated = true; return r.data; }
      catch (e) { writeRaw(CORRUPT_KEY, legacy); notice.recovered = true; return D.blank(); }
    }
    return D.seedDemo(new Date());
  }
  function persist() { return writeRaw(KEY, JSON.stringify(S)); }
  function commit() { persist(); render(); }

  /* ---------- estado da tela ---------- */
  var V = {
    tab: 'home', key: curKey(), pkey: D.addMonths(curKey(), 1), filter: 'all', open: null, confirm: null, anim: true,
    undo: null, recOpen: null, rf: null, gf: null, cf: null, pdraft: null, restore: null, restoreErr: '', rsText: '', simHTML: ''
  };
  var F = null, lastFocus = null, sheetPushed = false, dismissedBackup = false;

  /* ---------- cálculos auxiliares ---------- */
  function goalName(id) { for (var i = 0; i < S.goals.length; i++) if (S.goals[i].id === id) return S.goals[i].name; return ''; }
  function sortTx(l) { return l.slice().sort(function (a, b) { return b.date.localeCompare(a.date) || b.ts - a.ts; }); }
  function monthTx(key) { return S.tx.filter(function (t) { return t.date.slice(0, 7) === key; }); }
  function streak() {
    var days = {}; S.tx.forEach(function (t) { days[t.date] = 1; });
    var d = new Date(); if (!days[D.ymd(d)]) d.setDate(d.getDate() - 1);
    var n = 0; while (days[D.ymd(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  // Primeiro dia em que o saldo do cofrinho (de uma meta, ou o de "sem meta") fica negativo, ou null.
  function negativeAt(list, goalId) {
    var l = list.filter(function (t) { return (t.type === 'save' || t.type === 'withdraw') && (t.goalId || null) === (goalId || null); })
      .sort(function (a, b) { return a.date.localeCompare(b.date) || a.ts - b.ts; });
    var run = 0;
    for (var i = 0; i < l.length; i++) { run += l[i].type === 'save' ? l[i].amount : -l[i].amount; if (run < 0) return l[i].date; }
    return null;
  }
  function catUsage(type, name) {
    var n = 0;
    S.tx.forEach(function (t) { if (t.type === type && t.cat === name) n++; });
    S.rec.forEach(function (r) { if (r.type === type && r.cat === name) n++; });
    if (type === 'out') Object.keys(S.plans).forEach(function (k) { if (D.own(S.plans[k].cats, name)) n++; });
    return n;
  }
  function addCategory(type, name, color) {
    name = D.str(name, 24);
    if (!name) return 'Dê um nome para a categoria.';
    var list = S.cats[type];
    for (var i = 0; i < list.length; i++) if (list[i].name.toLowerCase() === name.toLowerCase()) return 'Já existe uma categoria com esse nome.';
    list.push({ name: name, color: color });
    return '';
  }

  /* ---------- tema ---------- */
  function applyTheme() {
    var t = S.settings.theme, root = document.documentElement;
    if (t === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t);
    var light = t === 'light' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', light ? '#EEF2FA' : '#0B1220');
  }

  /* ---------- peças de tela ---------- */
  function monthBar(kind, label) {
    return '<div class="monthbar"><button data-act="prev" data-v="' + kind + '" aria-label="Mês anterior">' + I.l + '</button><h1>' + esc(label) + '</h1><button data-act="next" data-v="' + kind + '" aria-label="Próximo mês">' + I.r + '</button></div>';
  }
  function plainBar(title) { return '<div class="monthbar"><h1>' + esc(title) + '</h1></div>'; }
  function moneyField(id, label, value, extra) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><div class="amt' + (extra || '') + '"><span>R$</span><input id="' + id + '" inputmode="decimal" placeholder="0,00" autocomplete="off" value="' + esc(value) + '"></div></div>';
  }
  function textField(id, label, value, attrs) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="text" autocomplete="off" value="' + esc(value) + '" ' + (attrs || '') + '></div>';
  }
  function swatches(sel, act) {
    return '<div class="swatches" role="group" aria-label="Cor">' + D.PALETTE.map(function (c) {
      return '<button type="button" class="swatch" data-act="' + act + '" data-v="' + c[0] + '" style="--c:' + c[0] + '" aria-label="' + c[1] + '" aria-pressed="' + (sel === c[0]) + '"></button>';
    }).join('') + '</div>';
  }
  function banners() {
    var h = '';
    if (notice.recovered) h += '<div class="banner alert"><span>Não consegui ler os dados salvos. Guardei uma cópia do que estava lá.</span><button data-act="dl-corrupt">Baixar cópia</button><button data-act="dismiss-recovered">Dispensar</button></div>';
    if (!storageOK) h += '<div class="banner alert"><span>Este navegador não deixou salvar os dados. Faça um backup antes de fechar.</span><button data-act="dl-backup">Baixar backup</button></div>';
    if (S.demo) h += '<div class="banner"><span>Você está vendo dados de exemplo.</span><button data-act="demo-clear">Começar do zero</button></div>';
    else if (!dismissedBackup && S.tx.length >= 10) {
      var lb = S.settings.lastBackup, days = lb ? Math.floor((Date.now() - Date.parse(lb)) / 864e5) : null;
      if (days === null || days > 30) h += '<div class="banner"><span>' + (days === null ? 'Você ainda não fez backup.' : 'Faz ' + days + ' dias desde o último backup.') + '</span><button data-act="dl-backup">Baixar backup</button><button data-act="dismiss-backup">Depois</button></div>';
    }
    return h;
  }
  function txRow(t) {
    var goal = t.goalId ? goalName(t.goalId) : '';
    var title = t.note || (t.type === 'save' ? (goal || 'Guardado') : t.type === 'withdraw' ? (goal || 'Resgate') : t.cat);
    var sub = t.type === 'save' ? 'Guardado' + (goal && t.note ? ' · ' + goal : '') : t.type === 'withdraw' ? 'Resgate' + (goal && t.note ? ' · ' + goal : '') : t.cat;
    sub += (t.recId ? ' · programada' : '') + ' · ' + dayLabel(t.date);
    var sign = { out: '−', in: '+', save: '↓ ', withdraw: '↑ ' }[t.type], cls = { out: 'neg', in: 'pos', save: 'sv', withdraw: 'sv' }[t.type];
    var open = V.open === t.id;
    return '<li><button class="row" data-act="row" data-id="' + esc(t.id) + '" aria-expanded="' + open + '">' + dot(D.catColor(S, t.type, t.cat)) +
      '<span class="t"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span><span class="v num ' + cls + '">' + sign + money(t.amount) + '</span></button>' +
      (open ? '<div class="acts"><button class="btn sm" data-act="edit" data-id="' + esc(t.id) + '">Editar</button><button class="btn danger sm" data-act="del" data-id="' + esc(t.id) + '">Apagar</button></div>' : '') + '</li>';
  }
  function bar(pct, color, over) {
    return '<div class="bar' + (over ? ' over' : '') + '"><i' + (color ? ' class="cat" style="--c:' + esc(color) + ';width:' : ' style="width:') + Math.max(2, Math.min(100, Math.round(pct))) + '%"></i></div>';
  }

  /* ---------- Início ---------- */
  function heroMsg(net, goal, rel) {
    if (!goal) return 'Defina uma meta mensal na aba Metas para acompanhar o progresso.';
    var rest = goal - net;
    if (rest <= 0) return 'Meta do mês batida. Tudo o que guardar daqui pra frente é bônus.';
    if (rel === 0) return (net <= 0 ? 'Nada guardado ainda. Qualquer valor já começa o hábito. ' : '') + 'Faltam ' + money(rest) + '. Guardando ' + money(Math.ceil(rest / daysLeft())) + ' por dia você chega lá.';
    if (rel < 0) return 'Faltaram ' + money(rest) + ' para a meta daquele mês.';
    return 'Este mês ainda não começou.';
  }
  function homeView() {
    var key = V.key, nowKey = curKey(), rel = D.monthDiff(nowKey, key), sm = D.summary(S, key), goal = D.goalFor(S, key);
    var pct = goal > 0 ? Math.max(0, sm.net / goal) : 0, shown = Math.min(1, pct), C = 2 * Math.PI * 52;
    var left = sm.in - sm.out - sm.net, st = streak(), h = banners();
    h += monthBar('main', D.monthLabel(key));
    h += '<section class="card hero" aria-label="Meta do mês"><svg class="ring' + (V.anim ? ' anim' : '') + '" style="--c0:' + C + '" viewBox="0 0 132 132" width="132" height="132" role="img" aria-label="' + Math.round(pct * 100) + '% da meta mensal guardada">' +
      '<circle cx="66" cy="66" r="52" fill="none" stroke="var(--ring-track)" stroke-width="13"/>' +
      '<circle class="arc" cx="66" cy="66" r="52" fill="none" stroke="var(--brand)" stroke-width="13" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + (C * (1 - shown)) + '" stroke-opacity="' + (shown > 0 ? 1 : 0) + '" transform="rotate(-90 66 66)"/>' +
      '<circle cx="66" cy="66" r="4" fill="var(--gold)" opacity=".0"/>' +
      '<text x="66" y="75" text-anchor="middle" class="ringtxt" fill="var(--ink)">' + Math.round(pct * 100) + '%</text></svg>' +
      '<div class="hero-text"><span class="eyebrow">Guardado em ' + esc(D.monthLabel(key, false).toLowerCase()) + '</span><span class="hero-big num">' + money(sm.net) + '</span>' +
      '<span class="hero-sub">' + (goal ? 'de ' + money(goal) + ' de meta' : 'sem meta definida') + '</span><p class="hero-msg">' + esc(heroMsg(sm.net, goal, rel)) + '</p>' +
      (st >= 2 ? '<span class="pill">Sequência de ' + st + ' dias registrando</span>' : '') + '</div></section>';
    h += '<section class="card stats" aria-label="Resumo do mês"><div><span>Entrou</span><b class="num pos">' + money(sm.in) + '</b></div><div><span>Saiu</span><b class="num neg">' + money(sm.out) + '</b></div><div><span>Sobrou</span><b class="num ' + (left < 0 ? 'neg' : '') + '">' + money(left) + '</b></div></section>';

    if (rel >= 0) {
      var pj = D.projected(S, key, nowKey);
      h += '<section class="card"><div class="sec-head"><span class="eyebrow">Previsto no fim do mês</span><button class="link" data-act="goto-plan" data-v="' + key + '">Ajustar plano</button></div>' +
        '<div class="bigbalance num ' + (pj < 0 ? 'neg' : '') + '">' + money(pj) + '</div>' +
        '<p class="gmeta">Conta corrente, sem o que está no cofrinho' + (rel === 0 ? '. Hoje: ' + money(D.balanceUpTo(S, key)) : '') + '. Soma o que ainda falta entrar, gastar e guardar, segundo o plano e as programadas.</p></section>';
    } else {
      h += '<section class="card"><span class="eyebrow">Saldo no fim do mês</span><div class="bigbalance num">' + money(D.balanceUpTo(S, key)) + '</div><p class="gmeta">Conta corrente, sem o que está no cofrinho.</p></section>';
    }
    var cmp = D.planCompare(S, key);
    if (cmp.out.planned > 0) {
      var over = cmp.out.real > cmp.out.planned;
      h += '<section class="card"><div class="sec-head"><h2>Gastos x plano</h2><button class="link" data-act="goto-plan" data-v="' + key + '">Ver detalhes</button></div>' +
        '<div class="l" style="display:flex;justify-content:space-between;gap:8px;font-size:14px;margin-bottom:6px"><span class="num">' + money(cmp.out.real) + ' de ' + money(cmp.out.planned) + '</span><span class="num ' + (over ? 'neg' : '') + '">' + Math.round(cmp.out.real / cmp.out.planned * 100) + '%</span></div>' + bar(cmp.out.real / cmp.out.planned * 100, '', over) +
        '<p class="gmeta" style="margin-top:8px">' + (over ? 'Passou ' + money(cmp.out.real - cmp.out.planned) + ' do previsto.' : 'Ainda restam ' + money(cmp.out.planned - cmp.out.real) + ' do previsto.') + '</p></section>';
    }
    if (rel === 0) {
      var up = D.ruleItems(S, key).filter(function (it) { return !it.posted && it.date > today(); }).sort(function (a, b) { return a.date.localeCompare(b.date); });
      if (up.length) h += '<section class="card"><div class="sec-head"><h2>Próximos vencimentos</h2><button class="link" data-act="go" data-v="plan">Programadas</button></div><ul class="rows">' + up.slice(0, 4).map(function (it) {
        return '<li><div class="row"><span class="dayb">dia ' + Number(it.date.slice(8)) + '</span><span class="t"><b>' + esc(it.label) + '</b><small>' + esc(it.rule.cat) + '</small></span><span class="v num ' + (it.rule.type === 'in' ? 'pos' : 'neg') + '">' + (it.rule.type === 'in' ? '+' : '−') + money(it.amount) + '</span></div></li>';
      }).join('') + '</ul></section>';
    }
    var keys = Object.keys(sm.outByCat).sort(function (a, b) { return sm.outByCat[b] - sm.outByCat[a]; });
    h += '<section class="card"><h2>Para onde foi o dinheiro</h2>';
    if (!keys.length) h += '<p class="empty">Nenhum gasto neste mês. Toque no + para lançar o primeiro.</p>';
    else h += '<ul class="bars">' + keys.map(function (k) {
      var p = sm.out ? sm.outByCat[k] / sm.out * 100 : 0;
      return '<li><div class="l"><span>' + dot(D.catColor(S, 'out', k)) + esc(k) + '</span><span class="num">' + money(sm.outByCat[k]) + ' · ' + Math.round(p) + '%</span></div>' + bar(p, D.catColor(S, 'out', k)) + '</li>';
    }).join('') + '</ul>';
    h += '</section>';
    h += '<section class="card"><div class="sec-head"><h2>Suas metas</h2><button class="link" data-act="go" data-v="goals">Ver todas</button></div>';
    if (!S.goals.length) h += '<p class="empty">Crie sua primeira meta, como reserva de emergência ou uma viagem.</p>';
    else h += '<ul class="bars">' + S.goals.slice(0, 3).map(function (g) {
      var sv = D.goalSaved(S, g.id), p = g.target > 0 ? Math.min(100, sv / g.target * 100) : 0;
      return '<li><div class="l"><span>' + esc(g.name) + '</span><span class="num">' + Math.round(p) + '%</span></div>' + bar(p) + '<div class="gmeta num">' + money(sv) + ' de ' + money(g.target) + '</div></li>';
    }).join('') + '</ul>';
    h += '</section>';
    var rec = sortTx(monthTx(key)).slice(0, 5);
    h += '<section class="card"><div class="sec-head"><h2>Últimos lançamentos</h2><button class="link" data-act="go" data-v="list">Ver todos</button></div>' + (rec.length ? '<ul class="rows">' + rec.map(txRow).join('') + '</ul>' : '<p class="empty">Nada lançado neste mês.</p>') + '</section>';
    return h;
  }

  /* ---------- Lançamentos ---------- */
  function listView() {
    var all = sortTx(monthTx(V.key));
    var list = V.filter === 'all' ? all : all.filter(function (t) { return t.type === V.filter; });
    var FL = [['all', 'Todos'], ['out', 'Saídas'], ['in', 'Entradas'], ['save', 'Guardado'], ['withdraw', 'Resgates']];
    var h = monthBar('main', D.monthLabel(V.key));
    h += '<div class="chips" role="group" aria-label="Filtrar">' + FL.map(function (f) { return '<button class="chip" data-act="filter" data-v="' + f[0] + '" aria-pressed="' + (V.filter === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div><section class="card">';
    if (!list.length) h += '<p class="empty">Nenhum lançamento aqui. Toque no + para adicionar.</p>';
    else {
      var cur = '', open = false;
      list.forEach(function (t) {
        if (t.date !== cur) { if (open) h += '</ul>'; cur = t.date; h += '<p class="dayh">' + esc(dayLong(cur)) + '</p><ul class="rows">'; open = true; }
        h += txRow(t);
      });
      if (open) h += '</ul>';
    }
    return h + '</section>';
  }

  /* ---------- Plano ---------- */
  function cmpRow(label, real, planned) {
    return '<li><div class="row"><span class="t"><b>' + label + '</b><small>previsto ' + money(planned) + '</small></span><span class="v num">' + money(real) + '</span></div></li>';
  }
  function compareCard(key, rel) {
    var c = D.planCompare(S, key);
    var h = '<section class="card"><h2>Previsto x real' + (rel === 0 ? ' (até agora)' : '') + '</h2><ul class="bars">';
    if (!c.cats.length) h += '<li class="empty">Sem gastos nem previsão por categoria.</li>';
    c.cats.forEach(function (x) {
      var over = x.real > x.planned, w = x.planned > 0 ? x.real / x.planned * 100 : 100;
      h += '<li><div class="l"><span>' + dot(D.catColor(S, 'out', x.name)) + esc(x.name) + '</span><span class="num ' + (over ? 'neg' : '') + '">' + money(x.real) + ' de ' + money(x.planned) + '</span></div>' + bar(w, over ? '' : D.catColor(S, 'out', x.name), over) + '</li>';
    });
    h += '</ul><ul class="rows" style="margin-top:12px">' + cmpRow('Entradas', c.in.real, c.in.planned) + cmpRow('Gastos', c.out.real, c.out.planned) + cmpRow('Guardado', c.save.real, c.save.planned) + cmpRow('Sobra', c.left.real, c.left.planned) + '</ul>';
    if (c.out.planned > 0) {
      var d = c.out.real - c.out.planned;
      h += '<p class="gmeta" style="margin-top:8px">' + (d > 0 ? 'Você gastou ' + money(d) + ' a mais do que previu.' : 'Você gastou ' + money(-d) + ' a menos do que previu.') + '</p>';
    }
    return h + '</section>';
  }
  function draftFor(key) {
    var p = S.plans[key], d = V.pdraft && V.pdraft.key === key ? V.pdraft : null, cats = {};
    S.cats.out.forEach(function (c, i) {
      cats[c.name] = d && d.cats[c.name] != null ? d.cats[c.name] : D.fmtInput(p && D.own(p.cats, c.name) ? p.cats[c.name] : 0);
    });
    return {
      in: d && d.in != null ? d.in : D.fmtInput(p ? p.in : 0),
      save: d && d.save != null ? d.save : D.fmtInput(D.goalFor(S, key)),
      cats: cats
    };
  }
  function ruleRow(r) {
    var open = V.recOpen === r.id, nowKey = curKey();
    var sub = 'Todo dia ' + r.day + ' · ' + r.cat + (r.n > 0 ? ' · ' + r.n + ' parcelas de ' + money(D.partOf(r.total, r.n, 0)) : (r.end ? ' · até ' + D.monthLabel(r.end).toLowerCase() : ''));
    var shown = r.n > 0 ? D.partOf(r.total, r.n, 0) : r.amount;
    return '<li><button class="row" data-act="rule-row" data-id="' + esc(r.id) + '" aria-expanded="' + open + '">' + dot(D.catColor(S, r.type, r.cat)) +
      '<span class="t"><b>' + esc(r.name) + '</b><small>' + esc(sub) + '</small></span><span class="v num ' + (r.type === 'in' ? 'pos' : 'neg') + '">' + (r.type === 'in' ? '+' : '−') + money(shown) + '</span></button>' +
      (open ? '<div class="acts"><button class="btn sm" data-act="rule-edit" data-id="' + esc(r.id) + '">Editar</button><button class="btn danger sm" data-act="rule-del" data-id="' + esc(r.id) + '">' + (V.confirm === 'r' + r.id ? 'Toque de novo para excluir' : 'Excluir') + '</button></div>' : '') + '</li>';
  }
  function ruleForm() {
    var f = V.rf || (V.rf = { id: null, kind: 'rec', type: 'out', cat: S.cats.out[0].name, name: '', amount: '', total: '', n: '', day: '', start: curKey(), end: '', err: '' });
    var inst = f.kind === 'inst', editing = !!f.id;
    var h = '<h3 class="sub">' + (editing ? 'Editar programada' : 'Nova programada') + '</h3><form id="r-form" autocomplete="off">';
    h += '<div class="seg two2" role="group" aria-label="Modalidade"><button type="button" class="s-any" data-act="r-kind" data-v="rec" aria-pressed="' + !inst + '"' + (editing ? ' disabled' : '') + '>Recorrente</button><button type="button" class="s-any" data-act="r-kind" data-v="inst" aria-pressed="' + inst + '"' + (editing ? ' disabled' : '') + '>Parcelada</button></div>';
    if (!inst) h += '<div class="seg two2" role="group" aria-label="Tipo"><button type="button" class="s-out" data-act="r-type" data-v="out" aria-pressed="' + (f.type === 'out') + '">Saída</button><button type="button" class="s-in" data-act="r-type" data-v="in" aria-pressed="' + (f.type === 'in') + '">Entrada</button></div>';
    h += textField('r-name', 'Nome', f.name, 'maxlength="60" placeholder="' + (inst ? 'Ex.: Celular novo' : 'Ex.: Aluguel') + '"');
    if (inst) h += '<div class="two">' + moneyField('r-total', 'Valor total (R$)', f.total, ' xs') + '<div class="field"><label for="r-n">Parcelas</label><input id="r-n" inputmode="numeric" maxlength="3" placeholder="Ex.: 10" value="' + esc(f.n) + '"></div></div>';
    else h += moneyField('r-amount', 'Valor por mês (R$)', f.amount, ' xs');
    h += '<div class="two"><div class="field"><label for="r-day">Dia do mês</label><input id="r-day" inputmode="numeric" maxlength="2" placeholder="1 a 31" value="' + esc(f.day) + '"></div><div class="field"><label for="r-start">Começa em</label><input id="r-start" type="month" value="' + esc(f.start) + '"></div></div>';
    if (!inst) h += '<div class="field"><label for="r-end">Termina em (opcional)</label><input id="r-end" type="month" value="' + esc(f.end) + '"></div>';
    h += '<div class="field"><span class="lbl">Categoria</span><div class="chips">' + S.cats[f.type].map(function (c) {
      return '<button type="button" class="chip" data-act="r-cat" data-v="' + esc(c.name) + '" aria-pressed="' + (f.cat === c.name) + '">' + dot(c.color) + esc(c.name) + '</button>';
    }).join('') + '</div></div><p class="err" id="r-err" role="alert">' + esc(f.err) + '</p>' +
      '<div class="gbtns"><button class="btn primary" type="submit">' + (editing ? 'Salvar alterações' : 'Adicionar') + '</button>' + (editing ? '<button type="button" class="btn" data-act="r-cancel">Cancelar</button>' : '') + '</div></form>';
    return h;
  }
  function planView() {
    var key = V.pkey, nowKey = curKey(), rel = D.monthDiff(nowKey, key), c = D.planCompare(S, key), dr = draftFor(key);
    var h = monthBar('plan', D.monthLabel(key));
    h += '<p class="intro">' + (rel > 0 ? 'Programe o mês antes de ele começar e compare depois.' : rel === 0 ? 'Mês atual: compare o previsto com o que já aconteceu.' : 'Mês passado: veja como foi o plano.') + '</p>';
    if (rel <= 0 && (c.has || c.out.real || c.in.real)) h += compareCard(key, rel);
    h += '<section class="card"><h2>Plano de ' + esc(D.monthLabel(key, false).toLowerCase()) + '</h2><form id="p-form" autocomplete="off">' +
      moneyField('p-in', 'Entradas previstas', dr.in, ' xs') + '<h3 class="sub">Gastos previstos por categoria</h3>' +
      S.cats.out.map(function (cat, i) {
        return '<div class="prow"><label for="p-c' + i + '">' + dot(cat.color) + esc(cat.name) + '</label><div class="amt xs"><span>R$</span><input class="pc" id="p-c' + i + '" data-cat="' + esc(cat.name) + '" inputmode="decimal" placeholder="0,00" autocomplete="off" value="' + esc(dr.cats[cat.name]) + '"></div></div>';
      }).join('') + moneyField('p-save', 'Guardar no mês', dr.save, ' xs') + '<p class="sumline" id="p-sum"></p>' +
      '<div class="gbtns" style="margin-bottom:12px"><button type="button" class="btn sm" data-act="p-fill-rules">Somar programadas</button><button type="button" class="btn sm" data-act="p-fill-prev">Copiar mês anterior</button></div>' +
      '<button class="btn primary block" type="submit">Salvar plano</button></form></section>';
    var rules = S.rec.slice().sort(function (a, b) { return a.day - b.day; });
    h += '<section class="card" id="rules-card"><h2>Programadas</h2><p class="muted">Recorrentes (aluguel, salário, assinaturas) e parceladas são lançadas sozinhas no dia combinado.</p>' +
      (rules.length ? '<ul class="rows" style="margin-top:6px">' + rules.map(ruleRow).join('') + '</ul>' : '<p class="empty">Nenhuma programada ainda.</p>') + ruleForm() + '</section>';
    h += '<section class="card"><h2>E se eu parcelar?</h2><form id="sim-form" autocomplete="off"><div class="two">' + moneyField('s-total', 'Valor total (R$)', '', ' xs') +
      '<div class="field"><label for="s-n">Parcelas</label><input id="s-n" inputmode="numeric" maxlength="3" placeholder="Ex.: 6"></div></div><button class="btn" type="submit">Simular</button></form><div id="sim-result">' + V.simHTML + '</div></section>';
    return h;
  }
  function updatePlanSum() {
    var el = $('#p-sum'); if (!el || !$('#p-in')) return;
    var inc = D.parseMoney($('#p-in').value), sv = D.parseMoney($('#p-save').value), out = 0;
    $$('#p-form .pc').forEach(function (i) { var v = D.parseMoney(i.value); if (v > 0) out += v; });
    inc = inc > 0 ? inc : 0; sv = sv > 0 ? sv : 0;
    var left = inc - out - sv;
    el.innerHTML = 'Gastos ' + money(out) + ' · Guardar ' + money(sv) + ' · Sobra prevista <b class="' + (left < 0 ? 'neg' : '') + '">' + money(left) + '</b>';
  }

  /* ---------- Metas ---------- */
  function goalCard(g) {
    var sv = D.goalSaved(S, g.id), p = g.target > 0 ? Math.min(100, sv / g.target * 100) : 0, done = g.target > 0 && sv >= g.target, extra = '';
    if (g.due && !done) {
      var ml = D.monthDiff(curKey(), g.due), dn = D.monthLabel(g.due);
      extra = ml < 0 ? 'Prazo de ' + dn + ' já passou.' : 'Para chegar em ' + dn + ': ' + money(Math.ceil((g.target - sv) / Math.max(1, ml))) + ' por mês.';
    }
    return '<article class="card gcard"><div class="gtop"><h3>' + esc(g.name) + '</h3><span class="v num">' + Math.round(p) + '%</span></div>' + bar(p) +
      '<div class="gmeta num">' + money(sv) + ' de ' + money(g.target) + (done ? ' <span class="badge">Concluída</span>' : '') + '</div>' + (extra ? '<div class="gmeta">' + esc(extra) + '</div>' : '') +
      '<div class="gbtns"><button class="btn primary sm" data-act="deposit" data-id="' + esc(g.id) + '">Guardar</button><button class="btn sm" data-act="withdraw" data-id="' + esc(g.id) + '">Resgatar</button><button class="btn sm" data-act="goal-edit" data-id="' + esc(g.id) + '">Editar</button>' +
      '<button class="btn sm danger" data-act="goal-del" data-id="' + esc(g.id) + '">' + (V.confirm === 'g' + g.id ? 'Toque de novo para excluir' : 'Excluir') + '</button></div></article>';
  }
  function goalsView() {
    var f = V.gf || (V.gf = { id: null, name: '', target: '', due: '', err: '' }), editing = !!f.id;
    var h = plainBar('Metas');
    h += '<section class="card hero"><div class="hero-text"><span class="eyebrow">Total no cofrinho</span><span class="hero-big num">' + money(D.totalSaved(S)) + '</span><span class="hero-sub">somando tudo o que você já guardou</span></div></section>';
    h += '<section class="card"><h2>Meta mensal padrão</h2><form id="dg-form" autocomplete="off">' + moneyField('dg', 'Quanto quero guardar por mês', D.fmtInput(S.settings.defaultGoal), ' sm') +
      '<p class="gmeta" style="margin-bottom:12px">Vale para todos os meses. Para mudar só um mês, ajuste em Plano.</p><button class="btn primary" type="submit">Salvar meta padrão</button></form></section>';
    h += S.goals.length ? S.goals.map(goalCard).join('') : '<section class="card"><p class="empty">Você ainda não tem metas. Crie uma abaixo.</p></section>';
    h += '<section class="card" id="goal-form-card"><h2>' + (editing ? 'Editar meta' : 'Nova meta') + '</h2><form id="g-form" autocomplete="off">' + textField('g-name', 'Nome', f.name, 'maxlength="40" placeholder="Ex.: Notebook novo"') +
      '<div class="two">' + moneyField('g-target', 'Valor da meta (R$)', f.target, ' xs') + '<div class="field"><label for="g-due">Prazo (opcional)</label><input id="g-due" type="month" value="' + esc(f.due) + '"></div></div>' +
      '<p class="err" id="g-err" role="alert">' + esc(f.err) + '</p><div class="gbtns"><button class="btn primary" type="submit">' + (editing ? 'Salvar alterações' : 'Criar meta') + '</button>' + (editing ? '<button type="button" class="btn" data-act="goal-cancel">Cancelar</button>' : '') + '</div></form></section>';
    return h;
  }

  /* ---------- Mais ---------- */
  function catRows(type, title) {
    return '<h3 class="sub">' + title + '</h3><ul class="rows">' + S.cats[type].map(function (c) {
      var open = V.confirm === 'c' + type + c.name;
      return '<li><div class="row">' + dot(c.color) + '<span class="t"><b>' + esc(c.name) + '</b></span><button class="btn sm" data-act="cat-edit" data-t="' + type + '" data-n="' + esc(c.name) + '">Editar</button>' +
        '<button class="btn sm danger" data-act="cat-del" data-t="' + type + '" data-n="' + esc(c.name) + '">' + (open ? 'Confirmar' : 'Excluir') + '</button></div></li>';
    }).join('') + '</ul>';
  }
  function moreView() {
    var cf = V.cf || (V.cf = { old: null, type: 'out', name: '', color: D.PALETTE[0][0], err: '' }), editing = !!cf.old;
    var lb = S.settings.lastBackup;
    var h = plainBar('Mais');
    h += '<section class="card"><h2>Aparência</h2><div class="seg three" role="group" aria-label="Tema">' + [['dark', 'Escuro'], ['light', 'Claro'], ['auto', 'Automático']].map(function (t) {
      return '<button class="s-any" data-act="theme" data-v="' + t[0] + '" aria-pressed="' + (S.settings.theme === t[0]) + '">' + t[1] + '</button>';
    }).join('') + '</div></section>';
    h += '<section class="card"><h2>Evolução</h2><p class="muted" style="margin-bottom:12px">Entradas, gastos e guardado nos últimos seis meses.</p><button class="btn" data-act="go" data-v="trend">Ver evolução</button></section>';
    h += '<section class="card"><h2>Saldo inicial</h2><form id="ib-form" autocomplete="off">' + moneyField('ib', 'Saldo da conta corrente antes do primeiro lançamento', D.fmtInput(S.settings.initialBalance), ' sm') +
      '<p class="err" id="ib-err" role="alert"></p><button class="btn" type="submit">Salvar saldo inicial</button></form></section>';
    h += '<section class="card"><h2>Categorias</h2><p class="muted">Cada categoria tem sua cor. Para juntar duas, renomeie uma com o nome da outra. Só dá para excluir categorias sem uso.</p>' + catRows('out', 'Saídas') + catRows('in', 'Entradas') +
      '<h3 class="sub">' + (editing ? 'Editar categoria' : 'Nova categoria') + '</h3><form id="c-form" autocomplete="off"><div class="two">' + textField('c-name', 'Nome', cf.name, 'maxlength="24"') +
      '<div class="field"><label for="c-type">Tipo</label><select id="c-type"' + (editing ? ' disabled' : '') + '><option value="out"' + (cf.type === 'out' ? ' selected' : '') + '>Saída</option><option value="in"' + (cf.type === 'in' ? ' selected' : '') + '>Entrada</option></select></div></div>' +
      swatches(cf.color, 'c-color') + '<p class="err" id="c-err" role="alert">' + esc(cf.err) + '</p><div class="gbtns"><button class="btn primary" type="submit">' + (editing ? 'Salvar categoria' : 'Criar categoria') + '</button>' + (editing ? '<button type="button" class="btn" data-act="cat-cancel">Cancelar</button>' : '') + '</div></form></section>';
    h += '<section class="card"><h2>Seus dados</h2><p class="muted" style="margin-bottom:12px">Tudo fica salvo só neste aparelho e funciona sem internet. O backup é um arquivo com todos os seus dados, sem senha. Guarde-o em lugar seguro. ' +
      (lb ? 'Último backup: ' + esc(new Date(lb).toLocaleDateString('pt-BR')) + '.' : 'Você ainda não fez backup.') + '</p>' +
      '<div class="gbtns"><button class="btn primary" data-act="dl-backup">Baixar backup</button><button class="btn" data-act="copy-backup">Copiar texto</button><button class="btn" data-act="dl-csv">Exportar CSV</button></div>' +
      '<textarea id="bk" rows="4" readonly hidden aria-label="Texto do backup" style="margin-top:12px"></textarea></section>';
    h += '<section class="card"><h2>Restaurar backup</h2><p class="muted" style="margin-bottom:12px">Aceita backups das versões anteriores do Meu Cofrinho. Antes de trocar, o app guarda uma cópia dos dados atuais.</p>' +
      '<div class="field"><label for="rs-file">Escolher arquivo de backup</label><input id="rs-file" type="file" accept=".json,application/json,text/plain"></div>' +
      '<div class="field"><label for="rs">Ou cole o texto do backup</label><textarea id="rs" rows="3">' + esc(V.rsText) + '</textarea></div>' +
      '<p class="err" id="rs-err" role="alert">' + esc(V.restoreErr) + '</p>';
    if (V.restore) {
      var r = V.restore.report;
      h += '<div class="warn"><b>Conferir antes de restaurar</b><br>' + r.tx + ' lançamentos, ' + r.goals + ' metas, ' + r.rec + ' programadas, ' + r.plans + ' planos.' + (r.dropped ? '<br>' + r.dropped + ' item(ns) inválido(s) serão ignorados.' : '') +
        '<br>Isto substitui os dados atuais deste aparelho.</div><div class="gbtns"><button class="btn primary" data-act="restore-ok">Restaurar agora</button><button class="btn" data-act="restore-cancel">Cancelar</button></div>';
    } else h += '<button class="btn" data-act="restore-read">Ler backup</button>';
    h += '</section><section class="card"><h2>Recomeçar</h2><p class="muted" style="margin-bottom:12px">Apaga todos os lançamentos, metas, planos e programadas deste aparelho. Dá para desfazer logo em seguida.</p><button class="btn danger" data-act="wipe">' + (V.confirm === 'wipe' ? 'Toque de novo para apagar tudo' : 'Apagar tudo') + '</button></section>';
    h += '<p class="gmeta" style="text-align:center">Meu Cofrinho ' + VERSION + '</p>';
    return h;
  }

  /* ---------- Evolução ---------- */
  function niceCeil(x) { if (x <= 0) return 10000; var e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; }
  function kfmt(c) { var r = Math.abs(c) / 100, s = r >= 1000 ? (r / 1000).toFixed(r >= 10000 ? 0 : 1).replace('.', ',') + 'k' : String(Math.round(r)); return (c < 0 ? '−' : '') + s; }
  function chartSVG(data) {
    var W = 340, H = 200, L = 38, R = 334, T = 12, B = 176;
    var vals = []; data.forEach(function (d) { vals.push(d.in, d.out, d.save); });
    var max = niceCeil(Math.max.apply(null, vals.concat([1]))), minV = Math.min.apply(null, vals.concat([0])), min = minV < 0 ? -niceCeil(-minV) : 0;
    function y(v) { return T + (max - v) / (max - min) * (B - T); }
    var ticks = [max, max / 2, 0]; if (min < 0) ticks.push(min);
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gráfico de entradas, gastos e guardado dos últimos seis meses">';
    ticks.forEach(function (t) { svg += '<line class="grid" x1="' + L + '" x2="' + R + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '"/><text x="' + (L - 6) + '" y="' + (y(t) + 3).toFixed(1) + '" text-anchor="end">' + kfmt(t) + '</text>'; });
    var gw = (R - L) / data.length, bw = Math.min(14, gw / 4);
    data.forEach(function (d, i) {
      var x0 = L + gw * i + (gw - bw * 3 - 4) / 2;
      [['in', d.in], ['out', d.out], ['save', d.save]].forEach(function (s, j) {
        var v = s[1], y0 = y(0), y1 = y(v), top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0));
        svg += '<rect class="b-' + s[0] + '" x="' + (x0 + j * (bw + 2)).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"/>';
      });
      var p = d.key.split('-'), lab = D.monthLabel(d.key, false).slice(0, 3).toLowerCase() + (p[1] === '01' || i === 0 ? '/' + p[0].slice(2) : '');
      svg += '<text x="' + (L + gw * i + gw / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(lab) + '</text>';
    });
    return svg + '</svg>';
  }
  function trendView() {
    var data = D.series(S, V.key, 6), sm = D.summary(S, V.key);
    var h = '<div class="monthbar"><button data-act="go" data-v="more" aria-label="Voltar para Mais">' + I.l + '</button><h1>Evolução</h1><span style="width:44px"></span></div>';
    h += '<section class="card"><h2>Últimos seis meses</h2><div class="legend"><span><i style="background:var(--in)"></i>Entradas</span><span><i style="background:var(--out)"></i>Gastos</span><span><i style="background:var(--save)"></i>Guardado (líquido)</span></div>' + chartSVG(data) +
      '<div class="tbl"><table><thead><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Guardou</th></tr></thead><tbody>' + data.map(function (d) {
        return '<tr><td>' + esc(D.monthLabel(d.key, false).slice(0, 3).toLowerCase() + '/' + d.key.slice(2, 4)) + '</td><td class="num pos">' + money(d.in) + '</td><td class="num neg">' + money(d.out) + '</td><td class="num sv">' + money(d.save) + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
    var tot = sm.fixed + sm.variable;
    h += '<section class="card"><h2>Fixas e variáveis em ' + esc(D.monthLabel(V.key, false).toLowerCase()) + '</h2>' +
      (tot ? bar(sm.fixed / tot * 100) + '<p style="margin-top:8px"><b class="num">' + money(sm.fixed) + '</b> fixas (programadas) · <b class="num">' + money(sm.variable) + '</b> variáveis</p>' : '<p class="empty">Sem gastos neste mês.</p>') + '</section>';
    return h;
  }

  /* ---------- navegação e desenho ---------- */
  var views = { home: homeView, list: listView, plan: planView, goals: goalsView, more: moreView, trend: trendView };
  function renderTabs() {
    var active = V.tab === 'trend' ? 'more' : V.tab;
    function t(id, label, icon) { return '<button class="tab" data-act="go" data-v="' + id + '"' + (active === id ? ' aria-current="page"' : '') + '>' + icon + '<span>' + label + '</span></button>'; }
    $('#tabs').innerHTML = t('home', 'Início', I.home) + t('list', 'Lançamentos', I.list) + '<button class="fab" data-act="add" aria-label="Novo lançamento">' + I.plus + '</button>' + t('plan', 'Plano', I.plan) + t('goals', 'Metas', I.goal) + t('more', 'Mais', I.more);
  }
  function render() {
    applyTheme();
    $('#main').innerHTML = views[V.tab]();
    renderTabs();
    if (V.tab === 'plan') updatePlanSum();
    V.anim = false;
  }
  function hist(extra) {
    try { history.pushState(Object.assign({ tab: V.tab }, extra || {}), '', '#' + V.tab); return true; } catch (e) { return false; }
  }
  function go(tab) {
    if (tab === V.tab) { window.scrollTo(0, 0); return; }
    V.tab = tab; V.open = null; V.confirm = null; V.recOpen = null; V.anim = tab === 'home';
    hist(); render(); window.scrollTo(0, 0);
  }

  /* ---------- avisos ---------- */
  var toastTimer = null;
  function toast(msg, actLabel, actKey, sticky) {
    var el = $('#toast');
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (actLabel ? '<button data-act="' + esc(actKey || 'undo') + '">' + esc(actLabel) + '</button>' : '');
    el.hidden = false; clearTimeout(toastTimer);
    if (!sticky) toastTimer = setTimeout(function () { el.hidden = true; if (actKey !== 'update') V.undo = null; }, actLabel ? 7000 : 3400);
  }

  /* ---------- folha de lançamento ---------- */
  var TITLES = { out: 'Gastei', in: 'Recebi', save: 'Guardei', withdraw: 'Resgatei' };
  function openSheet(o) {
    o = o || {}; lastFocus = document.activeElement;
    F = { id: null, type: o.type || 'out', cat: '', goalId: o.goalId || null, amount: '', date: today(), note: '', err: '', nc: { open: false, color: D.PALETTE[0][0], name: '' }, keep: null };
    if (o.tx) {
      var t = o.tx; F.id = t.id; F.type = t.type; F.cat = t.cat; F.goalId = t.goalId; F.amount = D.fmtInput(t.amount); F.date = t.date; F.note = t.note; F.keep = { ts: t.ts, recId: t.recId, fixed: t.fixed };
    } else if (F.type === 'out' || F.type === 'in') F.cat = S.cats[F.type][0].name;
    if (!F.cat && (F.type === 'out' || F.type === 'in')) F.cat = S.cats[F.type][0].name;
    renderSheet(); $('#sheet').hidden = false;
    sheetPushed = hist({ sheet: 1 });
    var a = $('#f-amount'); if (a) a.focus();
  }
  function hideSheet() { $('#sheet').hidden = true; F = null; if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* elemento removido */ } } }
  function closeSheet() { var p = sheetPushed; sheetPushed = false; hideSheet(); if (p) { try { history.back(); } catch (e) { /* sem histórico */ } } }
  function grabF() {
    if (!F || !$('#f-amount')) return;
    F.amount = $('#f-amount').value; F.date = $('#f-date').value; F.note = $('#f-note').value;
    var n = $('#f-newname'); if (n) F.nc.name = n.value;
  }
  function renderSheet() {
    var h = '<div class="sheet-h"><h2 id="sheet-title">' + (F.id ? 'Editar lançamento' : 'Novo lançamento') + '</h2><button class="x" data-act="close-sheet" aria-label="Fechar">×</button></div><form id="f-form" class="sheet-form" autocomplete="off"><div class="sheet-scroll">';
    h += '<div class="seg" role="group" aria-label="Tipo">' + ['out', 'in', 'save', 'withdraw'].map(function (t) { return '<button type="button" class="s-' + t + '" data-act="f-type" data-v="' + t + '" aria-pressed="' + (F.type === t) + '">' + TITLES[t] + '</button>'; }).join('') + '</div>';
    h += moneyField('f-amount', 'Valor', F.amount);
    if (F.type === 'save' || F.type === 'withdraw') {
      h += '<div class="field"><span class="lbl">' + (F.type === 'save' ? 'Para qual meta?' : 'De qual meta?') + '</span><div class="chips"><button type="button" class="chip" data-act="f-goal" data-id="" aria-pressed="' + (!F.goalId) + '">Sem meta</button>' +
        S.goals.map(function (g) { return '<button type="button" class="chip" data-act="f-goal" data-id="' + esc(g.id) + '" aria-pressed="' + (F.goalId === g.id) + '">' + esc(g.name) + '</button>'; }).join('') + '</div></div>';
    } else {
      h += '<div class="field"><span class="lbl">Categoria</span><div class="chips">' + S.cats[F.type].map(function (c) {
        return '<button type="button" class="chip" data-act="f-cat" data-v="' + esc(c.name) + '" aria-pressed="' + (F.cat === c.name) + '">' + dot(c.color) + esc(c.name) + '</button>';
      }).join('') + '<button type="button" class="chip" data-act="f-newcat" aria-expanded="' + F.nc.open + '">+ Nova</button></div>';
      if (F.nc.open) h += '<div class="newcat"><label for="f-newname">Nome da categoria</label><input id="f-newname" type="text" maxlength="24" value="' + esc(F.nc.name) + '">' + swatches(F.nc.color, 'f-color') + '<button type="button" class="btn sm primary" data-act="f-addcat">Criar categoria</button></div>';
      h += '</div>';
    }
    h += '<div class="two">' + '<div class="field"><label for="f-date">Data</label><input id="f-date" type="date" value="' + esc(F.date) + '"></div>' + textField('f-note', 'Nota (opcional)', F.note, 'maxlength="60"') + '</div></div>';
    h += '<div class="sheet-foot"><p class="err" id="f-err" role="alert">' + esc(F.err) + '</p><button class="btn primary block" type="submit">Salvar</button></div></form>';
    $('#sheet-body').innerHTML = h;
  }
  function sheetError(msg) { F.err = msg; var e = $('#f-err'); if (e) e.textContent = msg; }
  function addSheetCat() {
    grabF();
    var err = addCategory(F.type, F.nc.name, F.nc.color);
    if (err) { F.err = err; renderSheet(); $('#f-newname').focus(); return; }
    F.cat = D.str(F.nc.name, 24); F.nc.open = false; F.nc.name = ''; F.err = ''; persist(); renderSheet();
  }
  function saveSheet() {
    grabF();
    var v = D.parseMoney(F.amount);
    if (!(v > 0)) { sheetError('Digite um valor maior que zero.'); $('#f-amount').focus(); return; }
    if (!D.isDate(F.date)) { sheetError('Escolha uma data válida.'); return; }
    var isGoalType = F.type === 'save' || F.type === 'withdraw';
    var t = { id: F.id || D.uid(), type: F.type, amount: v, cat: F.type === 'save' ? 'Guardado' : F.type === 'withdraw' ? 'Resgate' : F.cat, date: F.date, note: D.str(F.note, 60), goalId: isGoalType ? (F.goalId || null) : null, ts: F.keep ? F.keep.ts : Date.now() };
    if (F.keep && F.keep.recId) t.recId = F.keep.recId;
    if (F.keep && F.keep.fixed) t.fixed = true;
    var rest = S.tx.filter(function (x) { return x.id !== F.id; }), next = rest.concat([t]), before = F.goalId ? D.goalSaved(S, F.goalId) : 0;
    if (isGoalType || F.id) {
      var goals = [t.goalId], old = F.id ? S.tx.filter(function (x) { return x.id === F.id; })[0] : null;
      if (old && old.goalId !== t.goalId) goals.push(old.goalId);
      for (var i = 0; i < goals.length; i++) {
        var bad = negativeAt(next, goals[i]);
        if (bad) { sheetError('Essa alteração deixaria o cofrinho' + (goals[i] ? ' da meta "' + goalName(goals[i]) + '"' : '') + ' negativo em ' + bad.split('-').reverse().join('/') + '.'); return; }
      }
    }
    S.tx = next;
    V.key = t.date.slice(0, 7);
    var msg = F.id ? 'Lançamento atualizado.' : 'Lançado.';
    if (t.type === 'save' && !F.id) {
      msg = 'Mais ' + money(v) + ' no cofrinho. Continue assim!';
      if (t.goalId) { var g = S.goals.filter(function (x) { return x.id === t.goalId; })[0]; if (g && before < g.target && D.goalSaved(S, g.id) >= g.target) msg = 'Meta "' + g.name + '" concluída. Parabéns!'; }
    }
    V.open = null; closeSheet(); V.anim = true; commit(); toast(msg);
  }

  /* ---------- backup, CSV, restauração ---------- */
  function download(name, text, type) {
    if (SINGLE) { // versão de teste dentro do Claude: o visualizador bloqueia downloads, então mostra o texto para copiar
      if (!$('#bk')) go('more');
      var ta = $('#bk'); if (ta) { ta.hidden = false; ta.value = text; ta.focus(); ta.select(); }
      toast('Nesta versão de teste não dá para baixar arquivos. Copie o texto.');
      return false;
    }
    var u = URL.createObjectURL(new Blob([text], { type: type })), a = document.createElement('a');
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    return true;
  }
  function markBackup() { S.settings.lastBackup = new Date().toISOString(); persist(); }
  function startRestore(text) {
    V.rsText = text;
    try { var r = D.sanitize(JSON.parse(text)); V.restore = { data: r.data, report: r.report }; V.restoreErr = ''; }
    catch (e) { V.restore = null; V.restoreErr = e instanceof SyntaxError ? 'O texto não é um backup válido. Cole o conteúdo completo do arquivo.' : e.message; }
    render();
  }
  function applyData(data, msg) {
    writeRaw(PREV_KEY, JSON.stringify(S));
    var before = S;
    S = data; V.undo = { kind: 'data', data: before };
    D.runRules(S, today());
    V.tab = 'home'; V.key = curKey(); V.restore = null; V.restoreErr = ''; V.rsText = ''; V.rf = null; V.gf = null; V.cf = null; V.pdraft = null; V.confirm = null; V.anim = true;
    commit(); toast(msg, 'Desfazer');
  }

  /* ---------- formulários: guardar o que foi digitado antes de redesenhar ---------- */
  function stashForms() {
    if ($('#p-form')) {
      V.pdraft = { key: V.pkey, in: $('#p-in').value, save: $('#p-save').value, cats: {} };
      $$('#p-form .pc').forEach(function (i) { V.pdraft.cats[i.getAttribute('data-cat')] = i.value; });
    }
    if ($('#r-form') && V.rf) {
      var f = V.rf, g = function (id) { var e = $(id); return e ? e.value : null; };
      f.name = g('#r-name') != null ? g('#r-name') : f.name; if (g('#r-amount') != null) f.amount = g('#r-amount'); if (g('#r-total') != null) f.total = g('#r-total'); if (g('#r-n') != null) f.n = g('#r-n');
      f.day = g('#r-day') != null ? g('#r-day') : f.day; f.start = g('#r-start') != null ? g('#r-start') : f.start; if (g('#r-end') != null) f.end = g('#r-end');
    }
    if ($('#g-form') && V.gf) { V.gf.name = $('#g-name').value; V.gf.target = $('#g-target').value; V.gf.due = $('#g-due').value; }
    if ($('#c-form') && V.cf) { V.cf.name = $('#c-name').value; if (!V.cf.old) V.cf.type = $('#c-type').value; }
    if ($('#rs')) V.rsText = $('#rs').value;
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) { if (e.target.id === 'sheet') closeSheet(); return; }
    var a = b.getAttribute('data-act'), id = b.getAttribute('data-id'), v = b.getAttribute('data-v');
    if (a !== 'update') stashForms();
    switch (a) {
      case 'go': go(v); break;
      case 'goto-plan': V.pkey = v; V.pdraft = null; V.tab = 'plan'; V.confirm = null; hist(); render(); window.scrollTo(0, 0); break;
      case 'prev': case 'next': {
        var n = a === 'prev' ? -1 : 1;
        if (v === 'plan') { V.pkey = D.addMonths(V.pkey, n); V.pdraft = null; V.simHTML = ''; } else { V.key = D.addMonths(V.key, n); V.open = null; }
        V.anim = true; render(); break;
      }
      case 'filter': V.filter = v; render(); break;
      case 'add': openSheet({ type: 'out' }); break;
      case 'deposit': openSheet({ type: 'save', goalId: id }); break;
      case 'withdraw': openSheet({ type: 'withdraw', goalId: id }); break;
      case 'edit': { var tx = S.tx.filter(function (t) { return t.id === id; })[0]; if (tx) openSheet({ tx: tx }); break; }
      case 'close-sheet': closeSheet(); break;
      case 'f-type': grabF(); F.type = v; F.err = ''; F.nc.open = false; if (v === 'out' || v === 'in') { var ok = S.cats[v].some(function (c) { return c.name === F.cat; }); if (!ok) F.cat = S.cats[v][0].name; } renderSheet(); $('#f-amount').focus(); break;
      case 'f-cat': grabF(); F.cat = v; renderSheet(); break;
      case 'f-goal': grabF(); F.goalId = id || null; renderSheet(); break;
      case 'f-newcat': grabF(); F.nc.open = !F.nc.open; renderSheet(); if (F.nc.open) $('#f-newname').focus(); break;
      case 'f-color': grabF(); F.nc.color = v; renderSheet(); break;
      case 'f-addcat': addSheetCat(); break;
      case 'row': V.open = V.open === id ? null : id; render(); break;
      case 'del': {
        var i = S.tx.findIndex(function (t) { return t.id === id; });
        if (i < 0) break;
        var removed = S.tx[i], rest = S.tx.filter(function (t) { return t.id !== id; });
        if ((removed.type === 'save' || removed.type === 'withdraw') && negativeAt(rest, removed.goalId)) { toast('Não dá para apagar: há resgates que dependem desse depósito.'); break; }
        S.tx = rest; V.undo = { kind: 'tx', tx: removed }; V.open = null; commit(); toast('Lançamento apagado.', 'Desfazer'); break;
      }
      case 'undo': {
        var u = V.undo; V.undo = null; $('#toast').hidden = true;
        if (u && u.kind === 'tx') { S.tx.push(u.tx); commit(); }
        else if (u && u.kind === 'data') { S = u.data; commit(); toast('Dados anteriores de volta.'); }
        break;
      }
      case 'goal-edit': { var g = S.goals.filter(function (x) { return x.id === id; })[0]; if (g) { V.gf = { id: g.id, name: g.name, target: D.fmtInput(g.target), due: g.due, err: '' }; render(); var fc = $('#goal-form-card'); if (fc) fc.scrollIntoView({ block: 'center' }); } break; }
      case 'goal-cancel': V.gf = null; render(); break;
      case 'goal-del':
        if (V.confirm === 'g' + id) { S.goals = S.goals.filter(function (x) { return x.id !== id; }); S.tx.forEach(function (t) { if (t.goalId === id) t.goalId = null; }); V.confirm = null; commit(); toast('Meta excluída. Os valores dela ficaram em "sem meta".'); }
        else { V.confirm = 'g' + id; render(); }
        break;
      case 'p-fill-rules': {
        var items = D.ruleItems(S, V.pkey), inc = 0, by = {};
        items.forEach(function (it) { if (it.rule.type === 'in') inc += it.amount; else by[it.rule.cat] = (by[it.rule.cat] || 0) + it.amount; });
        if (!items.length) { toast('Você ainda não tem programadas para este mês.'); break; }
        V.pdraft = { key: V.pkey, in: inc ? D.fmtInput(inc) : $('#p-in').value, save: $('#p-save').value, cats: {} };
        $$('#p-form .pc').forEach(function (inp) { var n2 = inp.getAttribute('data-cat'); V.pdraft.cats[n2] = by[n2] ? D.fmtInput(by[n2]) : inp.value; });
        render(); toast('Somei as programadas. Ajuste e salve.'); break;
      }
      case 'p-fill-prev': {
        var pk = D.addMonths(V.pkey, -1), ps = D.summary(S, pk);
        if (!monthTx(pk).length) { toast('Não há lançamentos no mês anterior.'); break; }
        V.pdraft = { key: V.pkey, in: D.fmtInput(ps.in), save: $('#p-save').value, cats: {} };
        S.cats.out.forEach(function (c) { V.pdraft.cats[c.name] = D.fmtInput(ps.outByCat[c.name] || 0); });
        render(); toast('Copiei o mês anterior. Ajuste e salve.'); break;
      }
      case 'rule-row': V.recOpen = V.recOpen === id ? null : id; V.confirm = null; render(); break;
      case 'rule-edit': {
        var r = S.rec.filter(function (x) { return x.id === id; })[0];
        if (r) { V.rf = { id: r.id, kind: r.n > 0 ? 'inst' : 'rec', type: r.type, cat: r.cat, name: r.name, amount: D.fmtInput(r.amount), total: D.fmtInput(r.total), n: r.n ? String(r.n) : '', day: String(r.day), start: r.start, end: r.end && r.n === 0 ? r.end : '', err: '' }; render(); $('#r-form').scrollIntoView({ block: 'center' }); }
        break;
      }
      case 'rule-del':
        if (V.confirm === 'r' + id) { S.rec = S.rec.filter(function (x) { return x.id !== id; }); V.confirm = null; V.recOpen = null; commit(); toast('Programada excluída. Os lançamentos que ela já fez continuam.'); }
        else { V.confirm = 'r' + id; render(); }
        break;
      case 'r-cancel': V.rf = null; render(); break;
      case 'r-kind': V.rf.kind = v; if (v === 'inst') V.rf.type = 'out'; if (!S.cats[V.rf.type].some(function (c) { return c.name === V.rf.cat; })) V.rf.cat = S.cats[V.rf.type][0].name; render(); break;
      case 'r-type': V.rf.type = v; V.rf.cat = S.cats[v][0].name; render(); break;
      case 'r-cat': V.rf.cat = v; render(); break;
      case 'theme': S.settings.theme = v; commit(); break;
      case 'c-color': V.cf.color = v; render(); break;
      case 'cat-edit': { var ct = b.getAttribute('data-t'), cn = b.getAttribute('data-n'), c = S.cats[ct].filter(function (x) { return x.name === cn; })[0]; if (c) { V.cf = { old: cn, type: ct, name: c.name, color: c.color, err: '' }; render(); $('#c-form').scrollIntoView({ block: 'center' }); } break; }
      case 'cat-cancel': V.cf = null; render(); break;
      case 'cat-del': {
        var dt = b.getAttribute('data-t'), dn = b.getAttribute('data-n'), uses = catUsage(dt, dn);
        if (S.cats[dt].length <= 1) { toast('Mantenha pelo menos uma categoria.'); break; }
        if (uses > 0) { toast('"' + dn + '" tem ' + uses + ' uso(s). Renomeie com o nome de outra categoria para juntá-las.'); break; }
        if (V.confirm === 'c' + dt + dn) { S.cats[dt] = S.cats[dt].filter(function (x) { return x.name !== dn; }); V.confirm = null; commit(); toast('Categoria excluída.'); }
        else { V.confirm = 'c' + dt + dn; render(); }
        break;
      }
      case 'demo-clear': S = D.blank(); commit(); toast('Tudo limpo. Faça seu primeiro lançamento.'); break;
      case 'dismiss-recovered': notice.recovered = false; render(); break;
      case 'dismiss-backup': dismissedBackup = true; render(); break;
      case 'dl-corrupt': download('cofrinho-dados-ilegiveis.txt', readRaw(CORRUPT_KEY) || '', 'text/plain'); break;
      case 'dl-backup': if (download('cofrinho-backup-' + today() + '.json', D.toBackup(S, new Date().toISOString()), 'application/json')) { markBackup(); render(); toast('Backup baixado. Guarde o arquivo em lugar seguro.'); } break;
      case 'copy-backup': {
        var ta = $('#bk'); ta.hidden = false; ta.value = D.toBackup(S, new Date().toISOString()); ta.focus(); ta.select();
        try { navigator.clipboard.writeText(ta.value).then(function () { markBackup(); toast('Backup copiado. Cole em um lugar seguro.'); }, function () { toast('Selecione o texto e copie.'); }); } catch (err) { toast('Selecione o texto e copie.'); }
        break;
      }
      case 'dl-csv': download('cofrinho-extrato-' + today() + '.csv', D.toCSV(S), 'text/csv;charset=utf-8'); break;
      case 'restore-read': startRestore($('#rs').value); break;
      case 'restore-ok': if (V.restore) applyData(V.restore.data, 'Backup restaurado.'); break;
      case 'restore-cancel': V.restore = null; V.restoreErr = ''; render(); break;
      case 'wipe':
        if (V.confirm === 'wipe') { applyData(D.blank(), 'Dados apagados.'); } else { V.confirm = 'wipe'; render(); }
        break;
      case 'update': if (window.__cofrinhoUpdate) window.__cofrinhoUpdate(); break;
    }
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault(); var id = e.target.id;
    if (id === 'f-form') saveSheet();
    else if (id === 'dg-form') {
      var v = D.parseMoney($('#dg').value || '0');
      if (!(v >= 0)) { toast('Digite um valor válido.'); return; }
      S.settings.defaultGoal = v; V.anim = true; commit(); toast('Meta mensal padrão atualizada.');
    } else if (id === 'ib-form') {
      var raw = $('#ib').value.trim(), val = raw ? D.parseMoney(raw, true) : 0;
      if (!Number.isFinite(val)) { $('#ib-err').textContent = 'Digite um valor válido, como 1.250,50 ou -300,00.'; return; }
      S.settings.initialBalance = val; commit(); toast('Saldo inicial salvo.');
    } else if (id === 'g-form') {
      var f = V.gf, name = D.str($('#g-name').value, 40), tg = D.parseMoney($('#g-target').value), due = $('#g-due').value;
      f.name = $('#g-name').value; f.target = $('#g-target').value; f.due = due;
      if (!name) { f.err = 'Dê um nome para a meta.'; $('#g-err').textContent = f.err; $('#g-name').focus(); return; }
      if (!(tg > 0)) { f.err = 'Digite o valor da meta.'; $('#g-err').textContent = f.err; $('#g-target').focus(); return; }
      var obj = { name: name, target: tg, due: D.isKey(due) ? due : '' };
      if (f.id) { var g = S.goals.filter(function (x) { return x.id === f.id; })[0]; if (g) Object.assign(g, obj); } else S.goals.push(Object.assign({ id: D.uid() }, obj));
      var wasEdit = !!f.id; V.gf = null; commit(); toast(wasEdit ? 'Meta atualizada.' : 'Meta criada. Agora é só guardar.');
    } else if (id === 'p-form') {
      var inc = $('#p-in').value.trim() ? D.parseMoney($('#p-in').value) : 0, sv = $('#p-save').value.trim() ? D.parseMoney($('#p-save').value) : 0, okp = Number.isFinite(inc) && Number.isFinite(sv), pc = {};
      $$('#p-form .pc').forEach(function (inp) { var raw2 = inp.value.trim(); if (!raw2) return; var x = D.parseMoney(raw2); if (!Number.isFinite(x)) okp = false; else if (x > 0) pc[inp.getAttribute('data-cat')] = x; });
      if (!okp) { toast('Confira os valores do plano.'); return; }
      S.plans[V.pkey] = { in: inc, save: sv, cats: pc }; V.pdraft = null; commit(); toast('Plano de ' + D.monthLabel(V.pkey, false).toLowerCase() + ' salvo.');
    } else if (id === 'r-form') saveRule();
    else if (id === 'sim-form') {
      var tot = D.parseMoney($('#s-total').value), n = parseInt($('#s-n').value, 10);
      if (!(tot > 0) || !(n >= 1 && n <= 60)) { toast('Confira o valor e as parcelas (de 1 a 60).'); return; }
      var nowKey = curKey(), key = V.pkey < nowKey ? nowKey : V.pkey, part = D.partOf(tot, n, 0), base = D.projected(S, key, nowKey);
      V.simHTML = '<p class="sumline">Parcela: <b class="num">' + money(part) + '</b> por mês, ' + n + ' vez' + (n > 1 ? 'es' : '') + ', sem juros.<br>Saldo previsto de ' + esc(D.monthLabel(key, false).toLowerCase()) + ' hoje: <b class="num">' + money(base) + '</b>. Com a 1ª parcela: <b class="num ' + (base - part < 0 ? 'neg' : '') + '">' + money(base - part) + '</b>.</p>';
      render();
    } else if (id === 'c-form') saveCategory();
  });
  document.addEventListener('input', function (e) { if (e.target.closest && e.target.closest('#p-form')) updatePlanSum(); });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'rs-file' && e.target.files && e.target.files[0]) {
      var file = e.target.files[0];
      if (file.size > 20 * 1024 * 1024) { V.restoreErr = 'O arquivo é grande demais para ser um backup.'; render(); return; }
      var rd = new FileReader(); rd.onload = function () { startRestore(String(rd.result)); }; rd.onerror = function () { V.restoreErr = 'Não consegui ler o arquivo.'; render(); }; rd.readAsText(file);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && F) { closeSheet(); return; }
    if (e.key === 'Enter' && e.target.id === 'f-newname') { e.preventDefault(); addSheetCat(); return; }
    if (e.key === 'Tab' && F) {
      var f = $$('#sheet-body button, #sheet-body input, #sheet-body select, #sheet-body textarea').filter(function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('popstate', function (e) {
    var st = e.state || { tab: 'home' };
    if (F) { sheetPushed = false; hideSheet(); }
    if (st.tab && st.tab !== V.tab && !st.sheet) { V.tab = st.tab; V.open = null; V.confirm = null; V.anim = false; render(); window.scrollTo(0, 0); }
  });
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || !e.newValue || F) return;
    try { S = D.sanitize(JSON.parse(e.newValue)).data; render(); } catch (err) { /* ignora gravação inválida de outra janela */ }
  });

  /* ---------- salvar programada e categoria ---------- */
  function saveRule() {
    var f = V.rf; stashForms();
    var inst = f.kind === 'inst', err = '', day = parseInt(f.day, 10), name = D.str(f.name, 60);
    var amount = inst ? NaN : D.parseMoney(f.amount), total = inst ? D.parseMoney(f.total) : NaN, n = inst ? parseInt(f.n, 10) : 0;
    if (!name) err = 'Dê um nome para a programada.';
    else if (inst && !(total > 0)) err = 'Digite o valor total.';
    else if (inst && !(n >= 2 && n <= 120)) err = 'Digite o número de parcelas (de 2 a 120).';
    else if (!inst && !(amount > 0)) err = 'Digite o valor mensal.';
    else if (!(day >= 1 && day <= 31)) err = 'O dia deve ser de 1 a 31.';
    else if (!D.isKey(f.start)) err = 'Escolha o mês de início.';
    else if (!inst && f.end && (!D.isKey(f.end) || f.end < f.start)) err = 'O mês final precisa ser igual ou depois do início.';
    if (err) { f.err = err; $('#r-err').textContent = err; return; }
    var rule;
    if (f.id) rule = S.rec.filter(function (x) { return x.id === f.id; })[0];
    if (!rule) { rule = { id: D.uid(), done: {} }; S.rec.push(rule); }
    Object.assign(rule, { name: name, type: inst ? 'out' : f.type, cat: f.cat, day: day, start: f.start, end: inst ? D.addMonths(f.start, n - 1) : (f.end || ''), amount: inst ? Math.floor(total / n) : amount, total: inst ? total : 0, n: inst ? n : 0 });
    var posted = D.runRules(S, today());
    var wasEdit = !!f.id; V.rf = null; V.recOpen = null; commit();
    toast(posted > 0 ? 'Salvo. Lancei ' + posted + ' ocorrência' + (posted > 1 ? 's' : '') + ' até hoje.' : (wasEdit ? 'Programada atualizada.' : 'Salvo. Vai lançar sozinha no dia ' + day + '.'));
  }
  function saveCategory() {
    var cf = V.cf; stashForms();
    var name = D.str(cf.name, 24);
    if (!name) { cf.err = 'Dê um nome para a categoria.'; $('#c-err').textContent = cf.err; return; }
    if (!cf.old) {
      var err = addCategory(cf.type, name, cf.color);
      if (err) { cf.err = err; $('#c-err').textContent = err; return; }
      V.cf = null; commit(); toast('Categoria criada.'); return;
    }
    var t = cf.type, list = S.cats[t], cur = list.filter(function (x) { return x.name === cf.old; })[0], other = list.filter(function (x) { return x !== cur && x.name.toLowerCase() === name.toLowerCase(); })[0];
    if (!cur) { V.cf = null; render(); return; }
    var oldName = cur.name;
    if (other) { S.cats[t] = list.filter(function (x) { return x !== cur; }); name = other.name; } else { cur.name = name; cur.color = cf.color; }
    if (name !== oldName) {
      S.tx.forEach(function (x) { if (x.type === t && x.cat === oldName) x.cat = name; });
      S.rec.forEach(function (x) { if (x.type === t && x.cat === oldName) x.cat = name; });
      if (t === 'out') Object.keys(S.plans).forEach(function (k) { var pc = S.plans[k].cats; if (D.own(pc, oldName)) { pc[name] = (pc[name] || 0) + pc[oldName]; delete pc[oldName]; } });
    }
    V.cf = null; commit(); toast(other ? 'Categorias juntadas em "' + name + '".' : 'Categoria atualizada.');
  }

  /* ---------- atualização do app (service worker) ---------- */
  function registerSW() {
    if (SINGLE || !('serviceWorker' in navigator) || location.protocol.indexOf('http') !== 0) return;
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function offer(w) { window.__cofrinhoUpdate = function () { w.postMessage('skip'); }; toast('Há uma versão nova do app.', 'Atualizar', 'update', true); }
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
    }).catch(function () { /* sem service worker o app continua funcionando online */ });
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (!hadController || reloading) return; reloading = true; location.reload(); });
  }

  /* ---------- início ---------- */
  S = loadState();
  notice.posted = D.runRules(S, today());
  if (!notice.recovered) persist();
  applyTheme();
  try { history.replaceState({ tab: 'home' }, '', '#home'); } catch (e) { /* sem histórico */ }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* opcional */ }); } catch (e) { /* opcional */ }
  render();
  if (notice.migrated) toast('Seus dados das versões anteriores foram trazidos para cá.');
  else if (notice.posted > 0 && !S.demo) toast('Lancei ' + notice.posted + ' programada' + (notice.posted > 1 ? 's' : '') + ' que venceram.');
  registerSW();
  window.__cofrinho = { get state() { return S; }, get view() { return V; } };
})();
