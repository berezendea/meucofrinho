/* Meu Cofrinho 4 — camada de dados.
   Sem acesso a tela nem a armazenamento: só funções puras, para poder testar em Node.
   Regras: todo valor em dinheiro é um número inteiro de centavos. */
(function (root) {
  'use strict';

  /* ---------- constantes ---------- */
  var SCHEMA = 3;
  var TYPES = ['out', 'in', 'save', 'withdraw'];
  var THEMES = ['dark', 'light', 'auto'];
  var MAX_CENTS = 1e12;
  var MAX_TX = 100000;

  // Cores pensadas para o fundo escuro (mínimo 3:1). No tema claro a interface escurece cada uma.
  var PALETTE = [
    ['#6E9BFF', 'Azul'], ['#5FD0F0', 'Azul-claro'], ['#4FD1B5', 'Verde-água'], ['#7BD88F', 'Verde'],
    ['#E3C85F', 'Amarelo'], ['#F2A65A', 'Laranja'], ['#FF7A7A', 'Vermelho'], ['#E67AD0', 'Rosa'],
    ['#A98BFF', 'Violeta'], ['#8C9AB0', 'Cinza']
  ];
  var DEFAULT_OUT = [
    ['Moradia', '#6E9BFF'], ['Mercado', '#F2A65A'], ['Transporte', '#A98BFF'], ['Lazer', '#E67AD0'],
    ['Saúde', '#4FD1B5'], ['Contas', '#E3C85F'], ['Outros', '#8C9AB0']
  ];
  var DEFAULT_IN = [['Salário', '#5FD0F0'], ['Extra', '#6E9BFF'], ['Outros', '#8C9AB0']];

  /* ---------- utilidades ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }
  function str(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
  function isKey(s) { return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s); }
  function isDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function addMonths(key, n) {
    var p = key.split('-').map(Number), d = new Date(p[0], p[1] - 1 + n, 1);
    return keyOf(d);
  }
  function monthDiff(a, b) {
    var x = a.split('-').map(Number), y = b.split('-').map(Number);
    return (y[0] - x[0]) * 12 + (y[1] - x[1]);
  }
  function daysInMonth(key) { var p = key.split('-').map(Number); return new Date(p[0], p[1], 0).getDate(); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function monthLabel(key, withYear) {
    var p = key.split('-').map(Number);
    var s = cap(new Date(p[0], p[1] - 1, 1).toLocaleDateString('pt-BR', { month: 'long' }));
    return withYear === false ? s : s + ' ' + p[0];
  }

  /* ---------- dinheiro (centavos) ---------- */
  var BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function fmt(c) { return Number.isFinite(c) ? BRL.format(c / 100) : '—'; }
  function fmtInput(c) {
    if (!c) return '';
    var neg = c < 0, a = Math.abs(c), s = Math.floor(a / 100) + ',' + pad(a % 100);
    return (neg ? '-' : '') + s;
  }
  // Lê "1.234,56", "R$ 12,5", "12.5", "300". Devolve centavos inteiros ou NaN. Sem aritmética de ponto flutuante.
  function parseMoney(input, allowNegative) {
    var s = String(input == null ? '' : input).trim().replace(/R\$/gi, '').replace(/\s/g, '');
    var neg = false;
    if (allowNegative && s.charAt(0) === '-') { neg = true; s = s.slice(1); }
    if (!s) return NaN;
    if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    var parts = s.split('.'), cents = Number(parts[0]) * 100 + Number((parts[1] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return NaN;
    return neg ? -cents : cents;
  }

  /* ---------- estado inicial ---------- */
  function defaultCats() {
    return {
      out: DEFAULT_OUT.map(function (c) { return { name: c[0], color: c[1] }; }),
      in: DEFAULT_IN.map(function (c) { return { name: c[0], color: c[1] }; })
    };
  }
  function blank() {
    return {
      v: SCHEMA, demo: false,
      settings: { theme: 'dark', defaultGoal: 0, initialBalance: 0, lastBackup: null },
      cats: defaultCats(), tx: [], goals: [], rec: [], plans: {}
    };
  }

  /* ---------- validação e migração ----------
     Aceita: versão 1 (original e 3.1, valores em reais), versão 2 (a minha, em reais) e versão 3 (centavos).
     Devolve dados limpos; descarta o que for inválido e conta o que descartou. */
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('O texto não parece um backup do Meu Cofrinho.');
    if (!Array.isArray(raw.tx) || !Array.isArray(raw.goals)) throw new Error('O backup não tem as listas de lançamentos e metas.');
    if (raw.tx.length > MAX_TX) throw new Error('O backup tem lançamentos demais para este aplicativo.');

    var isCents = Number(raw.v) >= 3;
    var origin = isCents ? '4' : (Array.isArray(raw.commitments) ? '3.1' : (Array.isArray(raw.rec) ? '2' : '1'));
    var dropped = 0;
    function toC(x) { var n = Number(x); if (!Number.isFinite(n)) return NaN; var c = Math.round(isCents ? n : n * 100); return Math.abs(c) > MAX_CENTS ? NaN : c; }
    function posC(x) { var c = toC(x); return c > 0 ? c : NaN; }

    var used = new Set();
    function goodId(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s); }
    function takeId(s, map) {
      var id = (goodId(s) && !used.has(s)) ? s : null;
      if (!id) { do { id = uid(); } while (used.has(id)); }
      used.add(id);
      if (map && typeof s === 'string') map.set(s, id);
      return id;
    }

    var st = (raw.settings && typeof raw.settings === 'object') ? raw.settings : {};
    var settings = blank().settings;
    settings.theme = THEMES.indexOf(st.theme) > -1 ? st.theme : 'dark';
    var dg = isCents ? toC(st.defaultGoal) : toC(st.monthlyGoal);
    settings.defaultGoal = dg > 0 ? dg : 0;
    var ib = toC(st.initialBalance);
    settings.initialBalance = Number.isFinite(ib) ? ib : 0;
    settings.lastBackup = (typeof st.lastBackup === 'string' && !isNaN(Date.parse(st.lastBackup))) ? st.lastBackup : null;

    /* categorias */
    var cats = { out: [], in: [] }, colorIdx = 0;
    function nextColor() { return PALETTE[colorIdx++ % PALETTE.length][0]; }
    function addCat(type, name, color) {
      name = str(name, 24); if (!name) return;
      var list = cats[type];
      for (var i = 0; i < list.length; i++) if (list[i].name.toLowerCase() === name.toLowerCase()) return;
      list.push({ name: name, color: /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : nextColor() });
    }
    if (raw.cats && typeof raw.cats === 'object' && Array.isArray(raw.cats.out) && Array.isArray(raw.cats.in)) {
      ['out', 'in'].forEach(function (type) {
        raw.cats[type].forEach(function (c) {
          if (Array.isArray(c)) addCat(type, c[0], c[1]);
          else if (c && typeof c === 'object') addCat(type, c.name, c.color);
          else addCat(type, c, null);
        });
      });
    }
    if (!cats.out.length || !cats.in.length) { var d = defaultCats(); if (!cats.out.length) cats.out = d.out; if (!cats.in.length) cats.in = d.in; }
    if (Array.isArray(st.extraCats)) st.extraCats.forEach(function (n) { addCat('out', n, null); });
    function ensureCat(type, name) {
      var list = cats[type];
      for (var i = 0; i < list.length; i++) if (list[i].name === name) return;
      addCat(type, name, null);
    }

    /* metas */
    var goalMap = new Map(), goals = [];
    raw.goals.forEach(function (g) {
      if (!g || typeof g !== 'object') { dropped++; return; }
      var target = posC(g.target), name = str(g.name, 40);
      if (!name || !Number.isFinite(target)) { dropped++; return; }
      goals.push({ id: takeId(g.id, goalMap), name: name, target: target, due: isKey(g.due) ? g.due : '' });
    });

    /* programadas: recorrentes e parceladas */
    var ruleMap = new Map(), rec = [];
    function pushRule(r, idSrc) {
      var type = r.type === 'in' ? 'in' : 'out', n = Number(r.n) || 0;
      var day = Math.floor(Number(r.day));
      var name = str(r.name, 60) || 'Sem nome';
      if (!(day >= 1 && day <= 31) || !isKey(r.start)) { dropped++; return; }
      var end = isKey(r.end) && r.end >= r.start ? r.end : '';
      var rule = { name: name, type: type, cat: str(r.cat, 24) || 'Outros', day: day, start: r.start, end: end, amount: 0, total: 0, n: 0, done: {} };
      if (n > 0) {
        n = Math.min(120, Math.floor(n));
        var total = posC(r.total);
        if (!Number.isFinite(total)) { dropped++; return; }
        rule.n = n; rule.total = total; rule.type = 'out'; rule.end = addMonths(rule.start, n - 1); rule.amount = Math.floor(total / n);
      } else {
        var a = posC(r.amount);
        if (!Number.isFinite(a)) { dropped++; return; }
        rule.amount = a;
      }
      if (r.done && typeof r.done === 'object') Object.keys(r.done).forEach(function (k) { if (isKey(k) && r.done[k]) rule.done[k] = 1; });
      rule.id = takeId(idSrc, ruleMap);
      ensureCat(rule.type, rule.cat);
      rec.push(rule);
    }
    if (Array.isArray(raw.rec)) raw.rec.forEach(function (r) { if (r && typeof r === 'object') pushRule(r, r.id); else dropped++; });
    if (Array.isArray(raw.commitments)) raw.commitments.forEach(function (c) {
      // versão 3.1: só os compromissos ainda não pagos viram programadas de um único mês
      if (!c || typeof c !== 'object' || c.paid || !isDate(c.date)) return;
      pushRule({ name: c.name, type: 'out', cat: c.cat, day: Number(c.date.slice(8)), start: c.date.slice(0, 7), end: c.date.slice(0, 7), amount: c.amount, done: {} }, c.id);
    });

    /* lançamentos */
    var tx = [];
    raw.tx.forEach(function (t, i) {
      if (!t || typeof t !== 'object' || TYPES.indexOf(t.type) < 0 || !isDate(t.date)) { dropped++; return; }
      var amount = posC(t.amount);
      if (!Number.isFinite(amount)) { dropped++; return; }
      var o = { id: takeId(t.id), type: t.type, amount: amount, date: t.date, note: str(t.note, 60), goalId: null, ts: Number.isFinite(Number(t.ts)) ? Number(t.ts) : i };
      if (t.type === 'save' || t.type === 'withdraw') {
        o.cat = t.type === 'save' ? 'Guardado' : 'Resgate';
        o.goalId = (typeof t.goalId === 'string' && goalMap.has(t.goalId)) ? goalMap.get(t.goalId) : null;
      } else {
        o.cat = str(t.cat, 24) || 'Outros';
        ensureCat(t.type, o.cat);
      }
      if (typeof t.recId === 'string' && ruleMap.has(t.recId)) o.recId = ruleMap.get(t.recId);
      else if (t.fixed === true && t.type === 'out') o.fixed = true;
      tx.push(o);
    });

    /* planos mensais */
    var plans = {}, srcPlans = {};
    function mergePlans(p) { if (p && typeof p === 'object') Object.keys(p).forEach(function (k) { srcPlans[k] = p[k]; }); }
    mergePlans(st.plans); mergePlans(raw.plans);
    var monthGoals = (st.monthGoals && typeof st.monthGoals === 'object') ? st.monthGoals : {};
    Object.keys(srcPlans).forEach(function (k) {
      if (!isKey(k) || !srcPlans[k] || typeof srcPlans[k] !== 'object') return;
      var p = srcPlans[k], inc = toC(p.in != null ? p.in : p.income), sv = toC(p.save != null ? p.save : monthGoals[k]);
      var src = (p.cats && typeof p.cats === 'object') ? p.cats : ((p.budgets && typeof p.budgets === 'object') ? p.budgets : {});
      var pc = {};
      Object.keys(src).forEach(function (name) { var c = toC(src[name]); if (c > 0 && str(name, 24)) { pc[str(name, 24)] = c; ensureCat('out', str(name, 24)); } });
      plans[k] = { in: inc > 0 ? inc : 0, save: Number.isFinite(sv) && sv >= 0 ? sv : null, cats: pc };
    });
    Object.keys(monthGoals).forEach(function (k) {
      if (!isKey(k) || plans[k]) return;
      var sv = toC(monthGoals[k]);
      if (Number.isFinite(sv) && sv >= 0) plans[k] = { in: 0, save: sv, cats: {} };
    });

    var data = { v: SCHEMA, demo: !!raw.demo, settings: settings, cats: cats, tx: tx, goals: goals, rec: rec, plans: plans };
    return { data: data, report: { origin: origin, tx: tx.length, goals: goals.length, rec: rec.length, plans: Object.keys(plans).length, dropped: dropped } };
  }

  /* ---------- categorias ---------- */
  function catColor(S, type, name) {
    if (type === 'save' || type === 'withdraw') return 'var(--save)';
    var list = S.cats[type === 'in' ? 'in' : 'out'];
    for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i].color;
    return '#8C9AB0';
  }

  /* ---------- cálculos mensais ---------- */
  function delta(t) { return (t.type === 'in' || t.type === 'withdraw') ? t.amount : -t.amount; }

  function summary(S, key) {
    var r = { in: 0, out: 0, save: 0, wd: 0, net: 0, outByCat: {}, fixed: 0, variable: 0 };
    S.tx.forEach(function (t) {
      if (t.date.slice(0, 7) !== key) return;
      if (t.type === 'in') r.in += t.amount;
      else if (t.type === 'save') r.save += t.amount;
      else if (t.type === 'withdraw') r.wd += t.amount;
      else {
        r.out += t.amount;
        r.outByCat[t.cat] = (r.outByCat[t.cat] || 0) + t.amount;
        if (t.recId || t.fixed) r.fixed += t.amount; else r.variable += t.amount;
      }
    });
    r.net = r.save - r.wd;
    return r;
  }
  function balanceBefore(S, key) {
    var b = S.settings.initialBalance || 0;
    S.tx.forEach(function (t) { if (t.date.slice(0, 7) < key) b += delta(t); });
    return b;
  }
  function balanceUpTo(S, key) { return balanceBefore(S, addMonths(key, 1)); }
  function goalSaved(S, id) {
    var s = 0;
    S.tx.forEach(function (t) { if (t.goalId === id) { if (t.type === 'save') s += t.amount; else if (t.type === 'withdraw') s -= t.amount; } });
    return s;
  }
  function totalSaved(S) {
    var s = 0;
    S.tx.forEach(function (t) { if (t.type === 'save') s += t.amount; else if (t.type === 'withdraw') s -= t.amount; });
    return s;
  }
  function goalFor(S, key) {
    var p = S.plans[key];
    return (p && p.save != null) ? p.save : (S.settings.defaultGoal || 0);
  }

  /* ---------- programadas ---------- */
  function partOf(total, n, i) { var base = Math.floor(total / n), rem = total % n; return base + (i < rem ? 1 : 0); }
  function ruleActive(r, key) { return r.start <= key && (!r.end || key <= r.end); }
  function ruleAmount(r, key) { return r.n > 0 ? partOf(r.total, r.n, monthDiff(r.start, key)) : r.amount; }
  function ruleDate(r, key) { return key + '-' + pad(Math.min(r.day, daysInMonth(key))); }
  function ruleLabel(r, key) { return r.name + (r.n > 0 ? ' (' + (monthDiff(r.start, key) + 1) + '/' + r.n + ')' : ''); }
  function ruleItems(S, key) {
    var out = [];
    S.rec.forEach(function (r) {
      if (!ruleActive(r, key)) return;
      out.push({ rule: r, amount: ruleAmount(r, key), date: ruleDate(r, key), posted: !!r.done[key], label: ruleLabel(r, key) });
    });
    return out;
  }
  // Lança as programadas que já venceram. Devolve quantos lançamentos criou.
  function runRules(S, todayStr) {
    var nowKey = todayStr.slice(0, 7), n = 0, seq = 0;
    S.rec.forEach(function (r) {
      var key = r.start, last = r.end && r.end < nowKey ? r.end : nowKey, guard = 0;
      while (key <= last && guard++ < 1200) {
        if (!r.done[key]) {
          var date = ruleDate(r, key);
          if (date <= todayStr) {
            S.tx.push({ id: uid(), type: r.type, amount: ruleAmount(r, key), cat: r.cat, date: date, note: ruleLabel(r, key), goalId: null, recId: r.id, ts: Date.now() + (seq++) });
            r.done[key] = 1; n++;
          }
        }
        key = addMonths(key, 1);
      }
    });
    return n;
  }

  /* ---------- plano, comparação e projeção ---------- */
  function planCompare(S, key) {
    var plan = S.plans[key] || { in: 0, save: null, cats: {} }, sm = summary(S, key);
    var names = S.cats.out.map(function (c) { return c.name; });
    Object.keys(plan.cats).concat(Object.keys(sm.outByCat)).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
    var cats = names.map(function (n) { return { name: n, planned: own(plan.cats, n) ? plan.cats[n] : 0, real: sm.outByCat[n] || 0 }; })
      .filter(function (c) { return c.planned || c.real; });
    var pOut = 0; Object.keys(plan.cats).forEach(function (n) { pOut += plan.cats[n]; });
    var pSave = goalFor(S, key);
    return {
      has: !!S.plans[key], cats: cats,
      in: { planned: plan.in || 0, real: sm.in }, out: { planned: pOut, real: sm.out },
      save: { planned: pSave, real: sm.net },
      left: { planned: (plan.in || 0) - pOut - pSave, real: sm.in - sm.out - sm.net }
    };
  }
  // O que ainda se espera acontecer no mês (positivo = entra dinheiro, negativo = sai).
  function remaining(S, key) {
    var plan = S.plans[key] || { in: 0, cats: {} }, sm = summary(S, key), items = ruleItems(S, key);
    var schedIn = 0, schedOut = {};
    items.forEach(function (it) {
      if (it.rule.type === 'in') schedIn += it.amount;
      else schedOut[it.rule.cat] = (schedOut[it.rule.cat] || 0) + it.amount;
    });
    var remIn = Math.max(0, Math.max(plan.in || 0, schedIn) - sm.in);
    var names = {}; Object.keys(plan.cats).concat(Object.keys(schedOut)).forEach(function (n) { names[n] = 1; });
    var remOut = 0;
    Object.keys(names).forEach(function (n) {
      var exp = Math.max(own(plan.cats, n) ? plan.cats[n] : 0, schedOut[n] || 0);
      remOut += Math.max(0, exp - (sm.outByCat[n] || 0));
    });
    var remSave = Math.max(0, goalFor(S, key) - sm.net);
    return remIn - remOut - remSave;
  }
  // Saldo da conta corrente (sem o que está no cofrinho). Meses passados: o real. Atual e futuros: real + previsto.
  function projected(S, key, nowKey) {
    if (key < nowKey) return balanceUpTo(S, key);
    var ahead = monthDiff(nowKey, key);
    if (ahead > 36) return NaN;
    var base = ahead === 0 ? balanceBefore(S, key) : projected(S, addMonths(key, -1), nowKey);
    var sm = summary(S, key);
    return base + sm.in + sm.wd - sm.out - sm.save + remaining(S, key);
  }
  function series(S, key, count) {
    var out = [];
    for (var i = count - 1; i >= 0; i--) {
      var k = addMonths(key, -i), sm = summary(S, k);
      out.push({ key: k, in: sm.in, out: sm.out, save: sm.net });
    }
    return out;
  }

  /* ---------- exportação ---------- */
  function csvCell(v) {
    v = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  }
  var TYPE_PT = { out: 'Saída', in: 'Entrada', save: 'Guardado', withdraw: 'Resgate' };
  function toCSV(S) {
    var goals = {}; S.goals.forEach(function (g) { goals[g.id] = g.name; });
    var rows = [['Data', 'Tipo', 'Categoria', 'Meta', 'Valor', 'Nota', 'Origem'].map(csvCell).join(';')];
    S.tx.slice().sort(function (a, b) { return b.date.localeCompare(a.date) || b.ts - a.ts; }).forEach(function (t) {
      rows.push([t.date, TYPE_PT[t.type], t.cat, t.goalId ? (goals[t.goalId] || '') : '', (t.amount / 100).toFixed(2).replace('.', ','), t.note, t.recId ? 'programada' : 'manual'].map(csvCell).join(';'));
    });
    return '﻿' + rows.join('\r\n');
  }
  function toBackup(S, nowIso) {
    var o = JSON.parse(JSON.stringify(S));
    o.app = 'meu-cofrinho'; o.exportedAt = nowIso;
    return JSON.stringify(o);
  }

  /* ---------- exemplo ---------- */
  function seedDemo(now) {
    var S = blank(), cur = keyOf(now), today = ymd(now), td = now.getDate();
    S.demo = true; S.settings.defaultGoal = 50000;
    var g1 = uid(), g2 = uid(), seq = 0;
    S.goals.push({ id: g1, name: 'Reserva de emergência', target: 600000, due: '' });
    S.goals.push({ id: g2, name: 'Viagem de julho', target: 250000, due: addMonths(cur, 7) });
    function add(key, day, type, cents, cat, note, goalId) {
      var dd = (key === cur) ? Math.min(day, td) : Math.min(day, daysInMonth(key));
      var date = key + '-' + pad(dd);
      if (date > today) return;
      S.tx.push({ id: uid(), type: type, amount: cents, cat: (type === 'save') ? 'Guardado' : (type === 'withdraw' ? 'Resgate' : cat), date: date, note: note || '', goalId: goalId || null, ts: seq++ });
    }
    var mercado = [64000, 58730, 71215], lazer = [18000, 24990, 9000], transp = [16000, 17250, 15800];
    for (var i = 3; i >= 1; i--) {
      var k = addMonths(cur, -i), j = 3 - i;
      add(k, 8, 'out', mercado[j], 'Mercado', 'Mercado do mês');
      add(k, 12, 'out', transp[j], 'Transporte', 'Bilhete e apps');
      add(k, 18, 'out', lazer[j], 'Lazer', 'Passeios');
      add(k, 6, 'save', 30000 + j * 10000, '', '', g1);
      if (j === 1) add(k, 20, 'save', 15000, '', '', g2);
      if (j === 2) add(k, 14, 'in', 25000, 'Extra', 'Freelance');
    }
    add(cur, 3, 'out', 18640, 'Mercado', 'Feira e mercado');
    add(cur, 4, 'out', 4800, 'Transporte', 'Recarga do bilhete');
    add(cur, 5, 'out', 7290, 'Lazer', 'Cinema');
    add(cur, 3, 'save', 30000, '', 'Primeira parte do mês', g1);
    add(cur, 7, 'save', 10000, '', '', g2);
    add(cur, 8, 'out', 9415, 'Mercado', '');
    add(cur, 8, 'in', 25000, 'Extra', 'Freelance');
    add(cur, 9, 'withdraw', 5000, '', 'Resgate de teste', g1);
    function rule(name, type, cat, day, start, o) {
      S.rec.push(Object.assign({ id: uid(), name: name, type: type, cat: cat, day: day, start: start, end: '', amount: 0, total: 0, n: 0, done: {} }, o));
    }
    rule('Salário', 'in', 'Salário', 1, addMonths(cur, -3), { amount: 320000 });
    rule('Aluguel', 'out', 'Moradia', 2, addMonths(cur, -3), { amount: 110000 });
    rule('Internet e luz', 'out', 'Contas', 6, addMonths(cur, -2), { amount: 21000 });
    rule('Streaming', 'out', 'Lazer', 20, addMonths(cur, -1), { amount: 3990 });
    var cel = { total: 300000, n: 10 }; cel.end = addMonths(addMonths(cur, -1), 9);
    rule('Celular novo', 'out', 'Outros', 15, addMonths(cur, -1), cel);
    runRules(S, today);
    S.plans[cur] = { in: 345000, save: 50000, cats: { Moradia: 110000, Mercado: 60000, Transporte: 15000, Lazer: 20000, 'Saúde': 10000, Contas: 25000, Outros: 30000 } };
    var nx = addMonths(cur, 1);
    S.plans[nx] = { in: 320000, save: 50000, cats: { Moradia: 110000, Mercado: 70000, Transporte: 20000, Lazer: 25000, 'Saúde': 12000, Contas: 26000, Outros: 30000 } };
    return S;
  }

  var api = {
    SCHEMA: SCHEMA, PALETTE: PALETTE, MAX_CENTS: MAX_CENTS,
    pad: pad, own: own, uid: uid, str: str, isKey: isKey, isDate: isDate, ymd: ymd, keyOf: keyOf, addMonths: addMonths,
    monthDiff: monthDiff, daysInMonth: daysInMonth, cap: cap, monthLabel: monthLabel,
    fmt: fmt, fmtInput: fmtInput, parseMoney: parseMoney,
    blank: blank, defaultCats: defaultCats, sanitize: sanitize, seedDemo: seedDemo,
    catColor: catColor, summary: summary, balanceBefore: balanceBefore, balanceUpTo: balanceUpTo,
    goalSaved: goalSaved, totalSaved: totalSaved, goalFor: goalFor,
    partOf: partOf, ruleActive: ruleActive, ruleAmount: ruleAmount, ruleDate: ruleDate, ruleLabel: ruleLabel, ruleItems: ruleItems, runRules: runRules,
    planCompare: planCompare, remaining: remaining, projected: projected, series: series,
    toCSV: toCSV, toBackup: toBackup
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CF = api;
})(typeof window !== 'undefined' ? window : globalThis);
