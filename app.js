import * as C from './calc.js';
import * as S from './sync.js';

const KEY = 'patrimoine.donnees';
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = d => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d });
const F0 = fmt(0), F2 = fmt(2);
const eur = c => { c = Math.round(c) || 0; return (c % 100 ? F2 : F0).format(c / 100); };
const eur0 = c => F0.format(Math.round(c / 100) || 0);
const pctText = r => r.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';
const cap = s => s[0].toUpperCase() + s.slice(1);
const today = () => C.isoDay(new Date());
const toDate = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const monthAt = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + n, 1); };
const my = (d, m = 'long') => cap(d.toLocaleDateString('fr-FR', { month: m, year: 'numeric' }));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const duration = n => { const y = Math.floor(n / 12), m = n % 12; return [y && `${y} an${y > 1 ? 's' : ''}`, (m || !y) && `${m} mois`].filter(Boolean).join(' et '); };

/* ---------- Données ---------- */
let state = C.emptyState(), tab = 0, byType = false, sim = null, shown = 100, startMessage = '';
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); if (raw) state = C.clean(JSON.parse(raw)); }
  catch { try { localStorage.setItem(KEY + '.illisible', raw); } catch {} startMessage = 'Tes données étaient illisibles. Une copie est gardée, importe ta dernière sauvegarde.'; }
}
function store() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { toast("Impossible d'enregistrer sur cet appareil. Exporte tes données."); return false; }
}
function save() { if (!store()) return false; render(true); S.soon(); return true; }
const accounts = () => C.live(state.accounts).sort((a, b) => a.slot - b.slot || (a.id < b.id ? -1 : 1));
const entries = () => C.live(state.entries).sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated);
const accountOf = id => state.accounts.find(a => a.id === id);
const color = slot => `var(--s${slot < 5 ? slot : 5})`;
const typeSlot = t => C.TYPES.indexOf(t);
const freeSlot = () => { const used = accounts().map(a => a.slot); let i = 0; while (used.includes(i)) i++; return i; };

/* ---------- Message court ---------- */
let toastTimer;
function toast(text, undo) {
  const t = $('toast'), b = t.lastElementChild;
  t.firstElementChild.textContent = text; b.hidden = !undo;
  b.onclick = () => { t.classList.remove('on'); undo(); };
  t.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 8000 : 4500);
}

/* ---------- Courbe ---------- */
function chart(box, { series, goal, months }) {
  const svg = box.querySelector('svg'), tip = box.querySelector('.tip');
  const max = Math.max(goal, ...series.map(s => s.vals[months]), 100) * 1.08;
  let step = Math.pow(10, Math.floor(Math.log10(max / 3)));
  step *= [1, 2, 5, 10].find(k => max / (step * k) <= 4.5);
  let g, cur = null;
  const draw = () => {
    const w = svg.clientWidth, h = svg.clientHeight; if (!w) return;
    const l = 72, r = w - 10, t = 12, b = h - 28;
    const x = m => l + (r - l) * m / months, y = v => b - (b - t) * v / max; g = { x, y, l, r };
    let s = '';
    for (let v = 0; v <= max; v += step) {
      s += `<path d="M${l} ${y(v)}H${r}" stroke="var(--grid)" stroke-width="1"/>`;
      if (!goal || Math.abs(y(v) - y(goal)) > 16) s += `<text x="${l - 10}" y="${y(v) + 4}" text-anchor="end">${eur0(v)}</text>`;
    }
    if (goal) s += `<path d="M${l} ${y(goal)}H${r}" stroke="var(--ink)" stroke-width="1.2" stroke-dasharray="4 5" opacity=".7"/><text x="${l - 10}" y="${y(goal) + 4}" text-anchor="end" style="fill:var(--ink)">${eur0(goal)}</text>`;
    series.forEach((q, i) => {
      const p = q.vals.slice(0, months + 1).map((v, m) => `${x(m).toFixed(1)} ${y(v).toFixed(1)}`).join('L');
      if (!i) s += `<path d="M${p}L${r} ${b}L${l} ${b}Z" fill="var(--acc)" stroke="none" opacity=".13"/>`;
      s += `<path d="M${p}" stroke="${q.color}" stroke-width="2.5"/>`;
    });
    [0, Math.round(months / 2), months].forEach((m, i) => s += `<text x="${x(m)}" y="${h - 6}" text-anchor="${['start', 'middle', 'end'][i]}">${my(monthAt(m), 'short')}</text>`);
    svg.innerHTML = s + `<g class="cur" opacity="0"><path d="M0 ${t}V${b}" stroke="var(--ink)" stroke-width="1" opacity=".4"/>${series.map(q => `<circle r="5" fill="${q.color}" stroke="var(--panel)" stroke-width="2"/>`).join('')}</g>`;
  };
  const show = m => {
    if (!g) return; cur = m = Math.max(0, Math.min(months, m));
    const c = svg.querySelector('.cur'); c.setAttribute('opacity', 1); c.setAttribute('transform', `translate(${g.x(m)})`);
    c.querySelectorAll('circle').forEach((o, i) => o.setAttribute('cy', g.y(series[i].vals[m])));
    tip.innerHTML = `${my(monthAt(m))}<br>` + series.map(q => `${series.length > 1 ? q.name + ' : ' : ''}<b>${eur0(q.vals[m])}</b>`).join('<br>');
    tip.style.opacity = 1;
    const top = g.y(Math.max(...series.map(q => q.vals[m]))) - tip.offsetHeight - 12;
    const side = top < 0 ? (g.x(m) > svg.clientWidth / 2 ? g.x(m) - tip.offsetWidth - 12 : g.x(m) + 12) : g.x(m) - tip.offsetWidth / 2;
    tip.style.left = Math.max(0, Math.min(svg.clientWidth - tip.offsetWidth, side)) + 'px'; tip.style.top = Math.max(0, top) + 'px';
  };
  const hide = () => { cur = null; tip.style.opacity = 0; svg.querySelector('.cur')?.setAttribute('opacity', 0); };
  svg.onpointermove = svg.onpointerdown = e => { if (g) show(Math.round((e.clientX - svg.getBoundingClientRect().left - g.l) / (g.r - g.l) * months)); };
  svg.onpointerleave = svg.onblur = hide;
  svg.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(cur == null ? 0 : cur + d); } };
  observer.disconnect(); observer = new ResizeObserver(draw); observer.observe(svg); draw();
}
let observer = new ResizeObserver(() => {});
const plotHtml = label => `<div class="plot"><svg role="img" tabindex="0" aria-label="${label}. Flèches gauche et droite pour lire les valeurs."></svg><div class="tip"></div></div>`;
const legend = l => `<div class="legend">${l.map(([n, c, d]) => `<span><i class="${d ? 'd' : ''}" style="--k:${c}"></i>${n}</span>`).join('')}</div>`;
function yearTable(series, months) {
  const rows = [0]; for (let m = 12; m < months; m += 12) rows.push(m); rows.push(months);
  return `<details><summary>Voir les chiffres en tableau</summary><table><tr><th>Date</th>${series.map(q => `<th>${q.name}</th>`).join('')}</tr>${rows.map(m => `<tr><td>${my(monthAt(m), 'short')}</td>${series.map(q => `<td>${eur0(q.vals[m])}</td>`).join('')}</tr>`).join('')}</table></details>`;
}

/* ---------- Calcul commun ---------- */
function outlook(monthly, rate) {
  const { goal, deadline } = state.settings, now = C.total(state);
  const left = deadline ? C.monthsBetween(today(), deadline) : 0, passed = !!deadline && deadline < today();
  const eta = goal ? C.monthsToGoal(now, monthly, rate, goal) : null;
  return { goal, now, left, passed, eta, need: C.requiredMonthly(now, rate, goal, left), months: Math.min(360, Math.max(12, left, eta === null ? 0 : eta)) };
}
function etaTexts(o) {
  if (o.eta === 0) return ['Atteint', "C'est déjà fait"];
  if (o.eta === null) return ['Plus de 50 ans', 'Augmente ton versement mensuel'];
  const d = o.eta - o.left;
  return [my(monthAt(o.eta), 'short'), o.passed ? `Dans ${duration(o.eta)}` : d === 0 ? 'Pile à temps' : d < 0 ? `${duration(-d)} d'avance` : `${duration(d)} de retard`];
}

/* ---------- Onglets ---------- */
const needGoal = () => `<div class="grid"><div class="glass card"><div class="empty"><h2>Commence par ton objectif</h2><p>Indique combien tu veux épargner, pour quand, et ce que tu peux mettre de côté chaque mois. ${S.configured && !S.status.email ? "Déjà utilisé sur un autre appareil ? Connecte-toi d'abord, en haut à gauche." : S.configured ? '' : 'Tout reste sur cet appareil.'}</p><button class="cta" data-act="goal">Définir mon objectif</button></div></div></div>`;

function trajectoire(main) {
  const s = state.settings;
  if (!s.goal) { main.innerHTML = needGoal(); return; }
  const o = outlook(s.monthly, s.rate), done = o.now >= o.goal, p = Math.max(0, Math.min(1, o.now / o.goal)), L = Math.PI * 120;
  const pc = done ? 100 : Math.min(99, Math.floor(p * 100)), [eta, etaNote] = etaTexts(o);
  const big = eur(done ? o.now : o.goal - o.now);
  const need = done ? ['0 €', 'Objectif atteint'] : o.passed ? ['Échéance passée', 'Choisis une nouvelle date'] : o.need === null ? [eur(o.goal - o.now), "à verser d'ici l'échéance"] : [eur(o.need), `par mois pendant ${duration(o.left)}`];
  const gap = o.need === null || done ? '' : s.monthly >= o.need ? `soit ${eur(s.monthly - o.need)} de marge par mois` : `il manque ${eur(o.need - s.monthly)} par mois`;
  const series = [{ name: 'Ton épargne', color: 'var(--acc)', vals: C.project(o.now, s.monthly, s.rate, o.months) }];
  main.innerHTML = `<div class="grid">
  <div class="glass card hero" style="--c:7"><div><p>${done ? 'Objectif atteint, tu as épargné' : 'Il te reste à épargner'}</p><p class="num${big.length > 10 ? ' long' : ''}">${big}</p><p class="mut">Objectif de ${eur(o.goal)} pour le ${toDate(s.deadline).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
  ${accounts().length ? '<button class="cta" data-act="entry">Ajouter un versement</button>' : '<button class="cta" data-act="account">Ajouter ma première enveloppe</button>'}</div>
  <div class="glass card gauge" style="--c:5"><svg viewBox="0 0 300 220" role="img" aria-label="${pc} % de l'objectif atteint"><path d="M30 160a120 120 0 0 1 240 0" stroke="var(--grid)" stroke-width="16"/>${p > 0 ? `<path class="arc" d="M30 160a120 120 0 0 1 240 0" stroke="var(--acc)" stroke-width="16" stroke-dasharray="${L} ${L * 2}" stroke-dashoffset="${L}"/>` : ''}<text x="150" y="146" text-anchor="middle" style="font:500 58px var(--num);fill:var(--ink)">${pc} %</text><text x="150" y="204" text-anchor="middle" style="font-size:16px">${eur(o.now)} déjà épargnés</text></svg></div>
  <div class="glass card kpi" style="--c:4"><p>Effort mensuel requis</p><p class="num">${need[0]}</p><p class="mut">${need[1]}</p></div>
  <div class="glass card kpi half" style="--c:4"><p>Atteinte estimée</p><p class="num">${eta}</p><p class="mut">${etaNote}</p></div>
  <div class="glass card kpi half" style="--c:4"><p>Versement prévu</p><p class="num">${eur(s.monthly)}</p><p class="mut">${gap || 'par mois'}</p></div>
  <div class="glass card"><div class="top"><div><h2>Projection de ton épargne</h2><p class="mut">${s.rate ? `Avec un rendement hypothétique de ${pctText(s.rate)} par an, non garanti` : 'Sans rendement, versements seuls'}</p></div>${legend([['Ton épargne', 'var(--acc)'], ['Objectif', 'var(--ink)', 1]])}</div>${plotHtml("Courbe de projection de l'épargne")}${yearTable(series, o.months)}</div></div>`;
  chart(main.querySelector('.plot'), { series, goal: o.goal, months: o.months });
  const arc = main.querySelector('.arc');
  if (arc) { if (document.body.classList.contains('still')) arc.style.transition = 'none'; arc.getBoundingClientRect(); arc.style.strokeDashoffset = L * (1 - p); }
}

function donut(items) {
  const sum = items.reduce((t, i) => t + i.v, 0); let a = -Math.PI / 2;
  const P = (r, t) => `${(120 + r * Math.cos(t)).toFixed(2)} ${(120 + r * Math.sin(t)).toFixed(2)}`;
  return items.map(i => {
    const z = Math.min(i.v / sum * 2 * Math.PI, 2 * Math.PI - .0001), q = a + z, g = z > Math.PI ? 1 : 0;
    const d = `M${P(112, a)}A112 112 0 ${g} 1 ${P(112, q)}L${P(82, q)}A82 82 0 ${g} 0 ${P(82, a)}Z`; a = q;
    return `<path d="${d}" fill="${i.k}"><title>${esc(i.n)} : ${eur(i.v)}</title></path>`;
  }).join('');
}
function enveloppes(main) {
  const list = accounts();
  if (!list.length) { main.innerHTML = `<div class="grid"><div class="glass card"><div class="empty"><h2>Aucune enveloppe pour l'instant</h2><p>Une enveloppe est un endroit où dort ton épargne : Livret A, PEA, assurance-vie… Donne-lui un nom et son solde actuel.</p><button class="cta" data-act="account">Ajouter une enveloppe</button></div></div></div>`; return; }
  const groups = new Map();
  for (const a of list) {
    const v = C.balance(state, a); if (v <= 0) continue;
    const other = byType ? a.type === 'Autre' : a.slot > 4, id = byType ? a.type : other ? 'reste' : a.id;
    const g = groups.get(id) || { n: byType ? a.type : other ? 'Autres' : a.name, v: 0, k: byType ? color(typeSlot(a.type)) : color(a.slot) }; g.v += v; groups.set(id, g);
  }
  const items = [...groups.values()], pc = C.percents(items.map(i => i.v)), tot = eur(C.total(state));
  main.innerHTML = `<div class="grid"><div class="glass card" style="--c:7"><div class="top"><div><h2>Mes enveloppes</h2><p class="mut">Touche une ligne pour la modifier</p></div><button class="ghost" data-act="account">Ajouter</button></div>
  ${list.map(a => `<button class="row" data-account="${a.id}"><i class="dot" style="--k:${color(byType ? typeSlot(a.type) : a.slot)}"></i><span>${esc(a.name)}<small>${a.type}</small></span><b class="num">${eur(C.balance(state, a))}</b></button>`).join('')}</div>
  <div class="glass card center" style="--c:5"><div class="seg"><button data-by="0" aria-pressed="${!byType}">Par enveloppe</button><button data-by="1" aria-pressed="${byType}">Par type</button></div><br>
  <svg class="dnt" viewBox="0 0 240 240" role="img" aria-label="Répartition de l'épargne">${items.length ? donut(items) : '<circle cx="120" cy="120" r="97" stroke="var(--grid)" stroke-width="30"/>'}<text x="120" y="129" text-anchor="middle" style="font:500 ${tot.length > 9 ? 24 : 31}px var(--num);fill:var(--ink)">${tot}</text></svg>
  <div class="key">${items.map((i, n) => `<span><i class="dot" style="--k:${i.k}"></i>${esc(i.n)} ${pc[n]} %</span>`).join('')}</div></div></div>`;
}

function simulateur(main) {
  const s = state.settings;
  sim ??= { monthly: s.monthly, rate: s.rate };
  const max = Math.max(100000, Math.ceil(s.monthly / 50000) * 100000);
  main.innerHTML = `<div class="grid"><div class="glass card" style="--c:4"><h2>Et si…</h2>
  <label class="sl"><span>Versement mensuel<output id="oM"></output></span><input type="range" id="rM" min="0" max="${max}" step="500" value="${sim.monthly}"></label>
  <label class="sl"><span>Rendement par an<output id="oR"></output></span><input type="range" id="rR" min="0" max="10" step="0.1" value="${sim.rate}"></label>
  <p class="mut">Le rendement est une hypothèse, pas une promesse. Il s'applique ici à toute ton épargne, sans frais ni impôts.</p>
  <div class="btns"><button class="cta" id="apply">Appliquer à ma trajectoire</button></div></div>
  <div class="glass card" style="--c:8" id="res"></div>
  <div class="glass card" style="--c:6"><h2>Synchronisation</h2><div id="syncCard"></div></div>
  <div class="glass card" style="--c:6"><h2>Mes données</h2><p class="mut">L'export crée un fichier avec toutes tes données. Garde-le en lieu sûr : il n'est pas chiffré. L'import remplace tout.</p><div class="btns"><button class="ghost" data-act="export">Exporter</button><button class="ghost" data-act="import">Importer</button></div></div></div>`;
  $('res').innerHTML = `<div class="trio" id="trio"></div><div class="top"><h2>Projection</h2>${legend([['Avec rendement', 'var(--acc)'], ['Sans rendement', 'var(--s2)'], ...(s.goal ? [['Objectif', 'var(--ink)', 1]] : [])])}</div>${plotHtml('Courbe de simulation')}<div id="tbl"></div>`;
  const update = () => {
    const o = outlook(sim.monthly, sim.rate), base = outlook(sim.monthly, 0), months = Math.min(360, Math.max(o.months, base.eta ?? 0));
    const series = [{ name: 'Avec rendement', color: 'var(--acc)', vals: C.project(o.now, sim.monthly, sim.rate, months) }, { name: 'Sans rendement', color: 'var(--s2)', vals: C.project(o.now, sim.monthly, 0, months) }];
    const at = o.left > 0 ? Math.min(o.left, months) : 12, v = series[0].vals[at], [eta, note] = etaTexts(o);
    $('oM').textContent = eur(sim.monthly); $('oR').textContent = pctText(sim.rate);
    $('rM').setAttribute('aria-valuetext', eur(sim.monthly)); $('rR').setAttribute('aria-valuetext', pctText(sim.rate));
    for (const r of [$('rM'), $('rR')]) r.style.setProperty('--p', r.value / r.max * 100 + '%');
    $('trio').innerHTML = `<div><p class="mut">Objectif atteint</p><p class="num">${s.goal ? eta : 'Pas défini'}</p><p class="mut">${s.goal ? note : 'Définis un objectif'}</p></div><div><p class="mut">Épargne en ${my(monthAt(at), 'short').toLowerCase()}</p><p class="num">${eur0(v)}</p></div><div><p class="mut">Dont rendement</p><p class="num">${eur0(v - series[1].vals[at])}</p></div>`;
    $('apply').disabled = sim.monthly === s.monthly && sim.rate === s.rate;
    const open = $('tbl').querySelector('details')?.open; $('tbl').innerHTML = yearTable(series, months); $('tbl').firstElementChild.open = !!open;
    chart($('res').querySelector('.plot'), { series, goal: s.goal, months });
  };
  $('rM').oninput = e => { sim.monthly = +e.target.value; update(); };
  $('rR').oninput = e => { sim.rate = +e.target.value; update(); };
  $('apply').onclick = () => {
    const old = { ...s }; C.stamp(Object.assign(s, sim));
    if (save()) toast('Trajectoire mise à jour', () => { C.stamp(Object.assign(state.settings, { monthly: old.monthly, rate: old.rate })); sim = null; save(); });
  };
  update(); syncView();
}

function journal(main) {
  const list = entries(), s = state.settings, month = today().slice(0, 7);
  const sum = l => l.reduce((t, e) => t + e.amount, 0), now = sum(list.filter(e => e.date.startsWith(month))), year = sum(list.filter(e => e.date.startsWith(month.slice(0, 4))));
  const groups = new Map(); for (const e of list.slice(0, shown)) { const k = e.date.slice(0, 7); groups.set(k, [...(groups.get(k) || []), e]); }
  const sign = c => (c > 0 ? '+' : '') + eur(c);
  main.innerHTML = `<div class="grid"><div class="glass card" style="--c:4"><p>Versé ce mois-ci</p><p class="num" style="font-size:42px">${eur(now)}</p>${s.monthly ? `<div class="bar"><i style="width:${Math.max(0, Math.min(100, now / s.monthly * 100))}%"></i></div><p class="mut">${now >= s.monthly ? 'Objectif du mois atteint' : `sur ${eur(s.monthly)} prévus`}</p>` : ''}<p class="mut">${eur(year)} depuis janvier</p><div class="btns"><button class="cta" data-act="entry">Ajouter un versement</button></div></div>
  <div class="glass card" style="--c:8"><h2>Historique</h2>${list.length ? [...groups].map(([k, l]) => `<div class="month"><span>${my(toDate(k + '-01'))}</span><span>${sign(sum(list.filter(e => e.date.startsWith(k))))}</span></div>${l.map(e => { const a = accountOf(e.account); return `<button class="row" data-entry="${e.id}"><i class="dot" style="--k:${color(a.slot)}"></i><span>${esc(a.name)}<small>${toDate(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}${e.note ? ' · ' + esc(e.note) : ''}${a.deleted ? ' · enveloppe supprimée' : ''}</small></span><b class="num">${sign(e.amount)}</b></button>`; }).join('')}`).join('') + (list.length > shown ? '<div class="btns"><button class="ghost" data-act="more">Afficher la suite</button></div>' : '') : '<div class="empty"><p>Tes versements apparaîtront ici. Chaque versement augmente le solde de son enveloppe.</p></div>'}</div></div>`;
}

const TABS = [['Trajectoire', 'M3 17l6-6 4 4 8-9M15 6h6v6', trajectoire], ['Enveloppes', 'M3 7h18v12H3zM3 11h18M7 15h3', enveloppes], ['Simulateur', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', simulateur], ['Journal', 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3', journal]];
$('nav').innerHTML = TABS.map(([t, d], i) => `<button data-tab="${i}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${t}</button>`).join('');
function render(still = false) {
  document.body.classList.toggle('still', still);
  $('hello').textContent = state.settings.name ? `Bonjour ${state.settings.name}` : 'Mon patrimoine';
  [...$('nav').children].forEach((b, i) => i === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  observer.disconnect(); TABS[tab][2]($('main'));
}
function go(i) { if (i !== 2) sim = null; tab = i; shown = 100; render(); scrollTo(0, 0); }

/* ---------- Fenêtres de saisie ---------- */
let editing = null;
const field = c => (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : String(c / 100));
function open(dlg, title, id) {
  editing = id || null; const d = $(dlg); if (title) d.querySelector('h2').textContent = title;
  const e = d.querySelector('.err'); if (e) e.textContent = ''; const x = d.querySelector('[data-del]'); if (x) x.hidden = !id;
  d.showModal();
}
function openEntry(id) {
  if (!accounts().length) { openAccount(); toast("Crée d'abord une enveloppe"); return; }
  const e = id && state.entries.find(x => x.id === id), f = $('dEntry').querySelector('form'), opts = accounts();
  if (e && !opts.some(a => a.id === e.account)) opts.push(accountOf(e.account));
  $('eAccount').innerHTML = opts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
  f.sign.value = e && e.amount < 0 ? '-1' : '1'; $('eAmount').value = e ? field(Math.abs(e.amount)) : '';
  $('eDate').value = e ? e.date : today(); $('eDate').max = today(); $('eNote').value = e ? e.note : '';
  $('eAccount').value = e ? e.account : entries().find(x => opts.some(a => a.id === x.account))?.account || opts[0].id;
  open('dEntry', e ? 'Modifier' : 'Ajouter un versement', id);
}
function openAccount(id) {
  const a = id && accountOf(id);
  $('aName').value = a ? a.name : ''; $('aType').value = a ? a.type : C.TYPES[0]; $('aAmount').value = a ? field(C.balance(state, a)) : '';
  open('dAccount', a ? "Modifier l'enveloppe" : 'Nouvelle enveloppe', id);
}
function openGoal() {
  const s = state.settings; $('gName').value = s.name; $('gGoal').value = s.goal ? field(s.goal) : ''; $('gDate').value = s.deadline; $('gMonthly').value = s.monthly ? field(s.monthly) : '';
  open('dGoal');
}
$('aType').innerHTML = C.TYPES.map(t => `<option>${t}</option>`).join('');
const NO_NUMBER = "Cela ressemble à un numéro de compte ou de carte. Ne l'enregistre pas ici.";
function onSubmit(dlg, fn) {
  $(dlg).querySelector('form').addEventListener('submit', e => {
    e.preventDefault(); const err = fn(e.target.elements);
    if (err) { $(dlg).querySelector('.err').textContent = err; return; }
    $(dlg).close(); save();
  });
}
onSubmit('dEntry', f => {
  const amount = C.parseEuro(f.amount.value), note = f.note.value.trim();
  if (!amount) return 'Indique un montant, par exemple 100 ou 49,90.';
  if (!C.validDay(f.date.value)) return 'Indique une date.';
  if (f.date.value > today()) return 'La date ne peut pas être dans le futur.';
  if (C.looksSensitive(note)) return NO_NUMBER;
  let e = editing && state.entries.find(x => x.id === editing);
  if (!e) state.entries.push(e = { id: uid(), deleted: false });
  C.stamp(Object.assign(e, { date: f.date.value, amount: amount * +f.sign.value, account: f.account.value, note }));
});
onSubmit('dAccount', f => {
  const name = f.name.value.trim(), amount = C.parseEuro(f.amount.value), old = editing && accountOf(editing);
  if (!name) return 'Donne un nom à cette enveloppe.';
  if (C.looksSensitive(name)) return NO_NUMBER;
  // Un solde négatif (retraits) resté tel quel est accepté
  const same = old && f.amount.value.trim() === field(C.balance(state, old));
  if (amount === null && !same) return 'Indique le solde, par exemple 500 ou 1 250,40.';
  let a = old; if (!a) state.accounts.push(a = { id: uid(), base: 0, slot: freeSlot(), deleted: false });
  C.stamp(Object.assign(a, { name, type: f.type.value })); if (!same) a.base = C.baseFor(state, a.id, amount);
});
onSubmit('dGoal', f => {
  const goal = C.parseEuro(f.goal.value), monthly = f.monthly.value.trim() ? C.parseEuro(f.monthly.value) : 0, name = f.name.value.trim();
  if (!goal) return 'Indique le montant à atteindre, par exemple 10 000.';
  if (!C.validDay(f.deadline.value)) return 'Indique la date visée.';
  if (f.deadline.value <= today()) return 'Choisis une date dans le futur.';
  if (monthly === null) return 'Le versement mensuel est illisible. Exemple : 250.';
  if (C.looksSensitive(name)) return NO_NUMBER;
  C.stamp(Object.assign(state.settings, { goal, monthly, name, deadline: f.deadline.value })); sim = null;
});
function removable(dlg, list, text) {
  $(dlg).querySelector('[data-del]').onclick = () => {
    const id = editing, set = v => { C.stamp(Object.assign(state[list].find(x => x.id === id), { deleted: v })); return save(); };
    $(dlg).close(); if (set(true)) toast(text, () => set(false));
  };
}
removable('dEntry', 'entries', 'Versement supprimé'); removable('dAccount', 'accounts', 'Enveloppe supprimée');

/* ---------- Export et import ---------- */
async function exportData() {
  const name = `patrimoine-${today()}.json`, file = new File([JSON.stringify(state, null, 1)], name, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Export créé : ' + name);
}
let incoming = null;
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (f.size > 5e6) throw new Error('Ce fichier est trop gros.');
    let raw; try { raw = JSON.parse(await f.text()); } catch { throw new Error("Ce fichier n'est pas un export de cette appli."); }
    incoming = C.clean(raw);
    $('iText').textContent = `Le fichier contient ${C.live(incoming.accounts).length} enveloppe(s) et ${C.live(incoming.entries).length} versement(s), pour un total de ${eur(C.total(incoming))}. Il remplacera ce qui est sur cet appareil (${eur(C.total(state))})${S.status.email ? ' et sur tes autres appareils synchronisés' : ''}.`;
    open('dImport');
  } catch (err) { toast(err.message); }
};
$('dImport').querySelector('form').addEventListener('submit', e => {
  e.preventDefault(); $('dImport').close(); const old = structuredClone(state); state = C.replaceAll(state, incoming); sim = null;
  if (save()) toast('Données importées', () => { state = C.replaceAll(state, old); sim = null; save(); }); else state = old;
});

/* ---------- Synchronisation ---------- */
function syncView() {
  const { kind, text, email, at } = S.status, b = $('sync'), c = $('syncCard');
  const time = at ? new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  b.hidden = kind === 'off'; b.dataset.kind = kind;
  b.lastElementChild.textContent = { out: 'Se connecter', expired: 'Se reconnecter', busy: 'Synchronisation…', ok: 'Synchronisé', offline: 'Non synchronisé', error: 'Problème de synchro' }[kind] || '';
  if (!c) return;
  const note = { off: "Pas encore activée : tes données restent sur cet appareil.", out: "Connecte-toi pour retrouver les mêmes données sur ton Mac et ton téléphone.", busy: 'Synchronisation en cours…', ok: `Tout est à jour, dernier échange à ${time}.` }[kind] || text;
  const inside = email && !['out', 'expired'].includes(kind);
  c.innerHTML = `<p class="mut">${esc(note)}</p>${inside ? `<p class="mut">Compte : ${esc(email)}</p>` : ''}${S.configured ? `<div class="btns">${inside ? '<button class="ghost" data-act="syncNow">Synchroniser</button><button class="ghost" data-act="logout">Se déconnecter</button>' : '<button class="cta" data-act="login">Se connecter</button>'}</div>` : ''}`;
}
const openLogin = () => { $('lPass').value = ''; open('dLogin'); };
$('sync').onclick = () => ['out', 'expired'].includes(S.status.kind) ? openLogin() : S.status.kind === 'error' ? toast(S.status.text) : S.now();
$('dLogin').addEventListener('close', () => { $('lPass').value = ''; });
$('dLogin').querySelector('form').addEventListener('submit', async e => {
  e.preventDefault(); const d = $('dLogin'), er = d.querySelector('.err'), b = d.querySelector('.cta'), mail = $('lMail').value.trim(), pass = $('lPass').value;
  if (!mail || !pass) { er.textContent = 'Indique ton e-mail et ton mot de passe.'; return; }
  b.disabled = true; er.textContent = '';
  const err = await S.login(mail, pass); b.disabled = false;
  if (err) er.textContent = err; else d.close();
});
// Première connexion alors que cet appareil et le compte ont chacun des données
const ask = () => new Promise(done => {
  const d = $('dChoice'); let choice = null;
  document.querySelectorAll('dialog[open]').forEach(x => x.close());
  d.querySelectorAll('[data-choice]').forEach(b => { b.onclick = () => { choice = b.dataset.choice; d.close(); }; });
  d.addEventListener('close', () => done(choice), { once: true }); d.showModal();
});

/* ---------- Clics ---------- */
const ACTS = { login: openLogin, logout: () => { S.logout(); toast('Déconnecté. Tes données restent sur cet appareil.'); }, syncNow: S.now, goal: openGoal, entry: () => openEntry(), account: () => openAccount(), export: exportData, import: () => $('file').click(), more: () => { shown += 100; render(true); } };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) go(+d.tab); else if (d.act) ACTS[d.act](); else if (d.entry) openEntry(d.entry); else if (d.account) openAccount(d.account);
  else if (d.by) { byType = d.by === '1'; render(true); } else if ('close' in d) b.closest('dialog').close();
});
$('gear').onclick = openGoal;

/* ---------- Lumière qui suit la souris ---------- */
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  document.body.classList.add('lit'); $('halo').style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  const c = e.target.closest?.('.card'); if (c) { const r = c.getBoundingClientRect(); c.style.setProperty('--x', e.clientX - r.left + 'px'); c.style.setProperty('--y', e.clientY - r.top + 'px'); }
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => document.body.classList.remove('lit'));

/* ---------- Démarrage, autres fenêtres, mises à jour ---------- */
load(); render(); if (startMessage) toast(startMessage);
S.start({
  get: () => state, ask, status: syncView,
  changed: () => { sim = null; if (store()) render(true); },
  reset: () => { try { localStorage.setItem(KEY + '.avant-synchro', JSON.stringify(state)); } catch {} state = C.emptyState(); sim = null; },
});
let lastDay = today();
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { load(); render(true); } });
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; let pending = false;
  const busy = () => document.querySelector('dialog[open]');
  const reload = () => { if (busy()) pending = true; else location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) reload(); });
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => { if (pending) setTimeout(reload, 300); }));
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== lastDay && !document.querySelector('dialog[open]')) { lastDay = today(); render(true); } });
