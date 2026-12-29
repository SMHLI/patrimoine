// Calculs purs, sans affichage. Tous les montants sont en centimes (entiers).
export const MAX_MONTHS = 600;

// "1 200,50" -> 120050 ; null si illisible
export function parseEuro(text) {
  let t = String(text).replace(/[\s\u00a0\u202f€]/g, '');
  if (t.includes(',')) t = t.replace(/\.(?=\d{3})/g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

// Refuse ce qui ressemble à un numéro de carte, de compte ou un IBAN
export const looksSensitive = t => /\d(?:[ .-]?\d){9,}/.test(t) || /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,}/i.test(t);

const parts = iso => iso.split('-').map(Number);
export const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function validDay(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = parts(iso), t = new Date(y, m - 1, d);
  return y >= 1900 && t.getMonth() === m - 1 && t.getDate() === d;
}
// Nombre de versements mensuels possibles entre deux jours
export function monthsBetween(from, to) {
  const [y1, m1, d1] = parts(from), [y2, m2, d2] = parts(to);
  const last = d2 === new Date(y2, m2, 0).getDate();
  return (y2 - y1) * 12 + m2 - m1 - (d2 < d1 && !last ? 1 : 0);
}
export const monthlyRate = yearly => Math.pow(1 + yearly / 100, 1 / 12) - 1;

// Valeur mois par mois : le rendement s'applique, puis le versement s'ajoute
export function project(start, pay, yearly, months) {
  const r = monthlyRate(yearly), out = [start];
  for (let i = 0; i < months; i++) out.push(out[i] * (1 + r) + pay);
  return out;
}
// Mois nécessaires pour atteindre l'objectif ; null si jamais (ou plus de 50 ans)
export function monthsToGoal(start, pay, yearly, goal) {
  const v = project(start, pay, yearly, MAX_MONTHS), i = v.findIndex(x => x >= goal - 0.5);
  return i < 0 ? null : i;
}
// Versement mensuel nécessaire ; null si l'échéance est passée
export function requiredMonthly(start, yearly, goal, months) {
  if (start >= goal) return 0;
  if (months < 1) return null;
  const r = monthlyRate(yearly), g = Math.pow(1 + r, months);
  return Math.max(0, Math.ceil((r ? (goal - start * g) * r / (g - 1) : (goal - start) / months) - 1e-6));
}
// Pourcentages entiers dont la somme fait toujours 100
export function percents(values) {
  const sum = values.reduce((a, b) => a + b, 0);
  if (!sum) return values.map(() => 0);
  const raw = values.map(v => v / sum * 100), out = raw.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest-- > 0) out[i]++; });
  return out;
}
const sumFor = (s, id) => s.entries.reduce((t, e) => t + (!e.deleted && e.account === id ? e.amount : 0), 0);
// Solde = montant de départ + versements du journal
export const balance = (s, a) => a.base + sumFor(s, a.id);
export const baseFor = (s, id, wanted) => wanted - sumFor(s, id);
export const live = list => list.filter(x => !x.deleted);
export const total = s => live(s.accounts).reduce((t, a) => t + balance(s, a), 0);

export const TYPES = ['Livret', 'Bourse', 'Assurance-vie', 'Épargne retraite', 'Compte courant', 'Autre'];
export const emptyState = () => ({ app: 'patrimoine', v: 1, settings: { name: '', goal: 0, deadline: '', monthly: 0, rate: 0, updated: 0 }, accounts: [], entries: [] });

// Vérification élément par élément. Lève une erreur si invalide.
const bad = m => { throw new Error(m); };
const int = (v, neg) => Number.isSafeInteger(v) && Math.abs(v) <= 1e13 && (neg || v >= 0) ? v : bad('Un montant est invalide.');
const str = (v, n) => { if (typeof v !== 'string') bad('Un texte est invalide.'); v = v.slice(0, n); if (looksSensitive(v)) bad('Un texte ressemble à un numéro de compte ou de carte.'); return v; };
const ident = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : bad('Un identifiant est invalide.');
const day = v => typeof v === 'string' && validDay(v) ? v : bad('Une date est invalide.');
const ts = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
export const cleanSettings = g => ({ name: str(g.name, 40), goal: int(g.goal), deadline: g.deadline === '' ? '' : day(g.deadline), monthly: int(g.monthly), rate: typeof g.rate === 'number' && g.rate >= 0 && g.rate <= 10 ? g.rate : bad('Le rendement est invalide.'), updated: ts(g.updated) });
export const cleanAccount = a => ({ id: ident(a.id), name: str(a.name, 40), type: TYPES.includes(a.type) ? a.type : 'Autre', base: int(a.base, true), slot: Number.isInteger(a.slot) && a.slot >= 0 ? a.slot : 99, updated: ts(a.updated), deleted: !!a.deleted });
export const cleanEntry = e => ({ id: ident(e.id), date: day(e.date), amount: int(e.amount, true), account: ident(e.account), note: str(e.note, 80), updated: ts(e.updated), deleted: !!e.deleted });

// Vérifie et nettoie des données lues dans un fichier ou dans le stockage
export function clean(raw) {
  if (!raw || raw.app !== 'patrimoine' || raw.v !== 1 || !raw.settings || !Array.isArray(raw.accounts) || !Array.isArray(raw.entries)) bad("Ce fichier n'est pas un export de cette appli.");
  const s = { app: 'patrimoine', v: 1, settings: cleanSettings(raw.settings), accounts: raw.accounts.map(cleanAccount), entries: raw.entries.map(cleanEntry) };
  for (const l of [s.accounts, s.entries]) if (new Set(l.map(x => x.id)).size !== l.length) bad('Le fichier contient des doublons.');
  const known = new Set(s.accounts.map(a => a.id));
  if (s.entries.some(e => !known.has(e.account))) bad("Un versement pointe vers une enveloppe absente.");
  return s;
}
// Date de modification, toujours plus récente que la précédente
export const stamp = r => { r.updated = Math.max(Date.now(), (r.updated || 0) + 1); return r; };
// Remplace tout par `target` de façon que les autres appareils suivent : ce qui n'y est plus est marqué supprimé
export function replaceAll(current, target) {
  const next = structuredClone(target);
  const newer = (r, old) => { r.updated = Math.max(r.updated || 0, old?.updated || 0); return stamp(r); };
  newer(next.settings, current.settings);
  for (const k of ['accounts', 'entries']) {
    const old = new Map(current[k].map(r => [r.id, r])), ids = new Set(next[k].map(r => r.id));
    next[k].forEach(r => newer(r, old.get(r.id)));
    for (const r of current[k]) if (!ids.has(r.id)) next[k].push(stamp({ ...r, deleted: true }));
  }
  return next;
}
