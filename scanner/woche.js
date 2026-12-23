// Wochen-Update: Wetten, die keine Ligatabelle allein beantwortet (Champions League, meiste Tore oder Siege, Spielerwetten, Saudi-Arabien).
// Stärke nur aus den 1X2-Quoten von Oddspedia: Daraus werden Torerwartungen, daraus Angriff und Abwehr je Team.
// Gerechnet wird nur, wenn für jedes gespielte Spiel der Saison eine Quote da ist. ESPN liefert nur Spielplan, Ergebnisse und Torlisten.
import { nz } from './logic.js';
import { teamIdx, genau } from './langzeit.js';
import { ligaVon, KURZ } from './wert.js';

const API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/', TAG = 864e5;
const ESPN = { BL: 'ger.1', PL: 'eng.1', ES: 'esp.1', FR: 'fra.1', IT: 'ita.1' };
const HEIM = ['ger.1', 'eng.1', 'esp.1', 'fra.1', 'ita.1', 'por.1', 'ned.1', 'bel.1', 'tur.1'];
const zahl = s => +s.replace(',', '.');

/* ---------- Wetttext verstehen ---------- */
const namen = s => s.split(/\s*(?:,|\+|\bund\b|\boder\b|\bu\.|\bo\.|\bu\b|\bo\b)\s*/).map(x => x.trim()).filter(Boolean).map(x => KURZ.find(e => e[0].test(x))?.[1] || x);
export function liesWoche(text) {
  const t = nz(text).replace(/\s+/g, ' ').trim(); let m;
  if (m = t.match(/^(.+?) handball ?meister$/) || t.match(/^(.+?) meister handball$/)) return { k: 'hand', liga: 'HBL', teams: namen(m[1]) };
  if (m = t.match(/^(.+?) meister ohne barca(?:lona)? handball$/)) return { k: 'hand', liga: 'ASO', ohne: 'Barcelona', teams: namen(m[1].replace('torrelevega', 'torrelavega')) };
  if (/\bja (u\.|und|\+) nein\b|handball|basketball/.test(t)) return null;
  if (m = t.match(/^(.+?) meiste (tore|siege)\b/)) return { k: 'meiste', was: m[2], teams: namen(m[1]), lg: ligaVon(text).map(k => ESPN[k]).filter(Boolean) };
  if (m = t.match(/^(.+?) (?:top torschutze|torschutzenkonig) cl(.*)$/)) { const p = m[2].match(/1\/(\d) fur top (\d)/); return { k: 'tsk', wer: m[1], teil: p ? +p[1] : 0, top: p ? +p[2] : 1 }; }
  if (m = t.match(/^(.+?) (uber|unter) (\d+[.,]\d) (niederlagen|tore|punkte)(?: cl)?$/)) return { k: 'phase', team: namen(m[1])[0], ab: m[2] === 'uber', n: zahl(m[3]), was: m[4] };
  if (m = t.match(/^(.+?) (\d+) ?- ?(\d+) cl$/)) return { k: 'phase', team: namen(m[1])[0], von: +m[2], bis: +m[3], was: 'platz' };
  if (m = t.match(/^(?:frauen cl|cl frauen) (?:sieger )?(.+)$/) || t.match(/^(.+?) (?:f|frauen) cl(?: sieger)?$/)) return { k: 'frauen', team: namen(m[1])[0] };
  if (m = t.match(/^(.+?) (\d+)\+ (tore|vorlagen) (.+)$/)) { const l = ligaVon(m[4]).map(k => ESPN[k]).filter(Boolean)[0]; return l ? { k: 'spieler', wer: m[1], n: +m[2], was: m[3], lg: l } : null; }
  if (m = t.match(/^((?:al )?(?:hilal|nassr|ittihad|ahli|qadsiah)(?:,? (?:o\.?|oder) (?:al )?\w+)*) meister$/)) return { k: 'titel', teams: namen(m[1]), lg: 'ksa.1' };
  return null;
}

/* ---------- Daten ---------- */
export function monate(jetzt = new Date()) { const y = jetzt.getMonth() >= 6 ? jetzt.getFullYear() : jetzt.getFullYear() - 1; return ['08', '09', '10', '11', '12'].map(m => y + m).concat(['01', '02', '03', '04', '05', '06'].map(m => y + 1 + m)); }

// hole(url) liefert JSON oder null. quoten(slug, M, T) liefert { Spiel-ID: [1, X, 2] } aus Oddspedia.
export async function lade(hole, slug, quoten) {
  const S = await Promise.all(monate().map(m => hole(`${API}${slug}/scoreboard?dates=${m}&limit=200`)));
  const M = [], T = new Map();
  for (const e of S.flatMap(j => j?.events || [])) {
    const c = e.competitions?.[0]; if (!c || /POSTPONED|CANCEL|ABANDON/.test(c.status?.type?.name)) continue;
    const h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away'); if (!h || !a) continue;
    for (const x of [h, a]) if (!T.has(x.team.id)) T.set(x.team.id, { id: x.team.id, n: x.team.displayName });
    const f = !!c.status.type.completed;
    M.push({ id: e.id, z: +new Date(e.date), h: h.team.id, a: a.team.id, f, gh: f ? +h.score : null, ga: f ? +a.score : null, r: e.season?.slug || '', w: h.winner ? h.team.id : a.winner ? a.team.id : null, q: null });
  }
  if (M.length < 20) throw new Error(`Spielplan ${slug} nicht lesbar`);
  const D = { slug, M, T: [...T.values()] }, Q = await quoten(slug, M, D.T);
  for (const m of M) m.q = Q[m.id] || null;
  const fehlt = luecken(D); if (fehlt.length) throw new Error(fehlt.text);
  return D;
}
const tag = z => new Date(z).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const gut = q => Array.isArray(q) && q.length >= 3 && q.slice(0, 3).every(x => x > 1);
// Gespielte Spiele ohne Quote. text ist die Meldung für dich.
export function luecken(D) {
  const n = Object.fromEntries(D.T.map(t => [t.id, t.n])), f = D.M.filter(m => m.f), l = f.filter(m => !gut(m.q));
  l.text = `unvollständig, Oddspedia-Quoten ${f.length - l.length} von ${f.length}. Es fehlen ${l.slice(0, 4).map(m => `${n[m.h]} – ${n[m.a]} (${tag(m.z)})`).join(', ')}${l.length > 4 ? ` und ${l.length - 4} weitere` : ''}`;
  return l;
}
// Spiele von ESPN und Oddspedia einander zuordnen. Namen sind nur der Anfang: Bestätigt wird ein Team durch gleiche Termine.
// O: [{ id, h, a, z }]. Ergebnis: { ESPN-ID: Oddspedia-ID }
export function zuordnen(M, T, O) {
  const ON = [...new Set(O.flatMap(o => [o.h, o.a]))], L = ON.map(n => ({ n })), nah = (a, b) => Math.abs(a - b) < 36 * 36e5;
  const eins = new Map(), wen = new Map(), von = new Map(T.map(t => [t.id, M.filter(m => m.h === t.id || m.a === t.id)]));
  const passt = (t, n) => { const e = von.get(t.id); let ok = 0; for (const m of e) if (O.some(o => (m.h === t.id ? o.h === n : o.a === n) && nah(o.z, m.z))) ok++; return e.length ? ok / e.length : 0; };
  const setz = (t, n) => { if (eins.has(t.id) || wen.has(n)) return; eins.set(t.id, n); wen.set(n, t.id); };
  for (const t of T) { const i = teamIdx(t.n, L); if (i >= 0 && genau(t.n, ON[i]) && passt(t, ON[i]) >= .7) setz(t, ON[i]); }
  // Übrige Teams über ihre schon bekannten Gegner finden.
  for (let r = 0, neu = 1; neu && r < 10; r++) {
    neu = 0;
    for (const t of T) {
      if (eins.has(t.id)) continue; const v = new Map(); let n = 0;
      for (const m of von.get(t.id)) { const heim = m.h === t.id, g = eins.get(heim ? m.a : m.h); if (!g) continue; n++; for (const o of O) if ((heim ? o.a : o.h) === g && nah(o.z, m.z)) { const x = heim ? o.h : o.a; if (!wen.has(x)) v.set(x, (v.get(x) || 0) + 1); } }
      const b = [...v].sort((a, b) => b[1] - a[1]); if (b[0] && b[0][1] >= Math.max(2, .6 * n) && b[0][1] > 1.5 * (b[1]?.[1] || 0)) { setz(t, b[0][0]); neu++; }
    }
  }
  const out = {};
  for (const m of M) { const h = eins.get(m.h), a = eins.get(m.a); if (!h || !a) continue; const o = O.filter(o => o.h === h && o.a === a).sort((x, y) => Math.abs(x.z - m.z) - Math.abs(y.z - m.z))[0]; if (o && (nah(o.z, m.z) || !m.f && Math.abs(o.z - m.z) < 10 * TAG)) out[m.id] = o.id; }
  return out;
}

/* ---------- Modell ---------- */
const pois = (l, n = 14) => { const p = [Math.exp(-l)]; for (let i = 1; i <= n; i++) p.push(p[i - 1] * l / i); return p; };
const mitte = (f, lo, hi) => { for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; f(m) > 0 ? hi = m : lo = m; } return (lo + hi) / 2; };
// Torerwartung beider Teams allein aus 1X2: Der Abstand der Siegchancen gibt den Vorsprung, das Remis die Zahl der Tore.
export function erwartung(q) {
  const s = 1 / q[0] + 1 / q[1] + 1 / q[2]; if (s < .85 || s > 1.3) return null;
  const d = (1 / q[0] - 1 / q[2]) / s, x = 1 / q[1] / s;
  const vor = T => { let z = [0, 0, 0]; const S = mitte(v => { z = wdl((T + v) / 2, (T - v) / 2); return z[0] - z[2] - d; }, -T + .1, T - .1); return [S, z[1]]; };
  // Mehr Tore heißt weniger Remis. Einzelne Quoten schwanken, deshalb zur üblichen Torzahl hingezogen.
  // Faktor 1,11: Abgleich mit Über/Unter-Quoten von 642 Spielen, das Remis allein ergibt etwas zu wenige Tore.
  const T = 1.11 * Math.exp(.6 * Math.log(mitte(t => x - vor(t)[1], 1.7, 5.5)) + .4 * Math.log(2.75 + 1.1 * d * d)), S = vor(T)[0];
  return [(T + S) / 2, (T - S) / 2];
}
const wdl = (a, b) => { const p = pois(a, 12), r = pois(b, 12); let w = 0, u = 0; for (let i = 0; i < 13; i++) for (let k = 0; k <= i; k++) i === k ? u += p[i] * r[k] : w += p[i] * r[k]; return [w, u, 1 - w - u]; };
export function staerke(D) {
  const ix = Object.fromEntries(D.T.map((t, i) => [t.id, i])), n = D.T.length, obs = [];
  for (const m of D.M) {
    if (!m.q) continue; const e = erwartung(m.q); if (!e) continue; m.e = e;
    const w = Math.exp(-Math.max(0, (Date.now() - m.z) / TAG) / 60);
    obs.push([ix[m.h], ix[m.a], 1, Math.log(Math.max(.1, e[0])), w], [ix[m.a], ix[m.h], 0, Math.log(Math.max(.1, e[1])), w]);
  }
  const A = new Array(n).fill(0), B = new Array(n).fill(0); let c = .2, h = .2;
  for (let it = 0; it < 400; it++) {
    const step = (f, g) => { const s = new Array(n).fill(0), w = new Array(n).fill(.05); for (const o of obs) { const r = o[3] - (c + h * o[2] + A[o[0]] - B[o[1]]); s[f(o)] += g * r * o[4]; w[f(o)] += o[4]; } return s.map((x, i) => x / w[i]); };
    step(o => o[0], 1).forEach((v, i) => A[i] += .7 * v); step(o => o[1], -1).forEach((v, i) => B[i] += .7 * v);
    const ma = A.reduce((a, b) => a + b) / n, mb = B.reduce((a, b) => a + b) / n; A.forEach((_, i) => { A[i] -= ma; B[i] -= mb; });
    let s0 = 0, w0 = 0, s1 = 0, w1 = 0; for (const o of obs) { const r = o[3] - (c + h * o[2] + A[o[0]] - B[o[1]]); if (o[2]) { s1 += r * o[4]; w1 += o[4]; } else { s0 += r * o[4]; w0 += o[4]; } }
    if (w0) { c += .5 * s0 / w0; h += .5 * (s1 / w1 - s0 / w0); }
  }
  const seen = new Set(obs.flatMap(o => [o[0], o[1]]));
  if (obs.length < n * 4 || seen.size < n * .9) throw new Error(`${D.slug}: zu wenige Spielquoten (${obs.length / 2})`);
  return { ix, A, B, c, h, n, nobs: obs.length / 2 };
}
const rn = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const zieh = l => { let k = 0, p = Math.exp(-l), s = p; const u = Math.random(); while (u > s && k < 25) { k++; p *= l / k; s += p; } return k; };

// Eine Saison durchspielen. ort: 1 Heimrecht für das erste Team, 0 neutral
function lauf(D, F, eigen) {
  const a = F.A.map(v => v + rn() * .08), b = F.B.map(v => v + rn() * .08);
  const l = (i, k, ort) => [Math.exp(F.c + (ort ? F.h : F.h / 2) + a[i] - b[k]), Math.exp(F.c + (ort ? 0 : F.h / 2) + a[k] - b[i])];
  const tor = eigen.map(() => []);
  const spiel = (i, k, ort, e) => { const x = l(i, k, ort); if (e) { x[0] = e[0] * Math.exp(a[i] - F.A[i] - b[k] + F.B[k]); x[1] = e[1] * Math.exp(a[k] - F.A[k] - b[i] + F.B[i]); } const g = [zieh(x[0]), zieh(x[1])]; eigen.forEach((t, z) => { if (t === i) tor[z].push(g[0]); if (t === k) tor[z].push(g[1]); }); return g; };
  return { spiel, tor, ko: (i, k) => { const x = l(i, k, 0); return Math.random() < x[0] / (x[0] + x[1]) ? i : k; } };
}
const LP = m => /league-phase/.test(m.r);
// Tabelle: [Punkte, Tore, Gegentore, Siege, Niederlagen]
function stand(D, F, nur = () => true) { const t = D.T.map(() => [0, 0, 0, 0, 0]); for (const m of D.M) if (m.f && nur(m)) buche(t, F.ix[m.h], F.ix[m.a], [m.gh, m.ga]); return t; }
function buche(t, i, k, g) { const x = t[i], y = t[k]; x[1] += g[0]; x[2] += g[1]; y[1] += g[1]; y[2] += g[0]; if (g[0] > g[1]) { x[0] += 3; x[3]++; y[4]++; } else if (g[0] < g[1]) { y[0] += 3; y[3]++; x[4]++; } else { x[0]++; y[0]++; } }
const reihe = t => { const z = t.map(() => Math.random()); return t.map((_, i) => i).sort((i, k) => t[k][0] - t[i][0] || t[k][1] - t[k][2] - t[i][1] + t[i][2] || t[k][1] - t[i][1] || z[i] - z[k]); };

// Liga ohne Teilung: je[(Tabelle, Reihenfolge, Tore der eigenen Teams je Restspiel)]
export function liga(D, F, eigen, je, NS = 8000) {
  const t0 = stand(D, F), rest = D.M.filter(m => !m.f).map(m => [F.ix[m.h], F.ix[m.a], m.e]);
  for (let s = 0; s < NS; s++) { const L = lauf(D, F, eigen), t = t0.map(x => x.slice()); for (const [i, k, e] of rest) buche(t, i, k, L.spiel(i, k, 1, e)); je(t, reihe(t), L.tor); }
  return NS;
}

// Europapokal: Ligaphase, danach K.-o.-Runden. Steht eine Runde fest, zählt die echte Paarung, spätere Runden werden gelost.
const FEST = { 'uefa.wchampions': { jahr: 2026, platz: [[/lyon/, 0], [/paris fc|juventus/, 1], [/barcelona/, 2]], spaet: /real madrid|roma/ } };
export function pokal(D, F, eigen, je, NS = 10000) {
  const n = D.T.length, frauen = n < 30, direkt = frauen ? 4 : 8, weiter = frauen ? 12 : 24;
  const t0 = stand(D, F, LP), rest = D.M.filter(m => LP(m) && !m.f).map(m => [F.ix[m.h], F.ix[m.a], m.e]);
  const KO = D.M.filter(m => !LP(m)), paare = new Map(); KO.sort((a, b) => a.z - b.z);
  for (const m of KO) { const i = F.ix[m.h], k = F.ix[m.a], p = m.r + '|' + [i, k].sort((x, y) => x - y); if (!paare.has(p)) paare.set(p, { i, k, r: m.r, m: [] }); paare.get(p).m.push(m); }
  const raus = new Set(), offen = [];
  for (const p of paare.values()) {
    const g = [0, 0]; for (const m of p.m) if (m.f) { const u = F.ix[m.h] === p.i; g[0] += u ? m.gh : m.ga; g[1] += u ? m.ga : m.gh; }
    p.g = g; p.rest = p.m.filter(m => !m.f);
    const legs = /^final$/.test(p.r) ? 1 : 2, letzter = p.m.at(-1);
    if (!p.rest.length && p.m.length >= legs) { const w = g[0] !== g[1] ? (g[0] > g[1] ? p.i : p.k) : letzter.w != null ? F.ix[letzter.w] : -1; if (w >= 0) raus.add(w === p.i ? p.k : p.i); else offen.push(p); } else offen.push(p);
  }
  const jahr = +monate()[0].slice(0, 4), fx = FEST[D.slug]?.jahr === jahr ? FEST[D.slug] : null;
  for (let s = 0; s < NS; s++) {
    const L = lauf(D, F, eigen), t = t0.map(x => x.slice()); for (const [i, k, e] of rest) buche(t, i, k, L.spiel(i, k, 1, e));
    const rang = reihe(t), sieger = (i, k, g, spiele) => { for (const [a, b, ort, e] of spiele) { const x = L.spiel(a, b, ort, e), u = a === i; g = [g[0] + (u ? x[0] : x[1]), g[1] + (u ? x[1] : x[0])]; } return g[0] > g[1] ? i : g[0] < g[1] ? k : L.ko(i, k); };
    const duell = (i, k) => sieger(i, k, [0, 0], [[k, i, 1], [i, k, 1]]);
    let da;
    if (offen.length || paare.size) {
      const im = new Set(offen.flatMap(p => [p.i, p.k]));
      da = rang.slice(0, weiter).filter(i => !raus.has(i) && !im.has(i));
      // Teams auf 9–24 ohne Paarung sind nur dabei, wenn sie eine Runde gewonnen haben.
      const gespielt = new Set([...paare.values()].flatMap(p => [p.i, p.k])); da = da.filter(i => gespielt.has(i) || rang.indexOf(i) < direkt);
      for (const p of offen) { const sp = p.rest.map(m => [F.ix[m.h], F.ix[m.a], /^final$/.test(p.r) ? 0 : 1, m.e]); if (!/^final$/.test(p.r) && p.m.length < 2) { const m = p.m[0]; sp.push([F.ix[m.a], F.ix[m.h], 1]); } da.push(sieger(p.i, p.k, p.g, sp)); }
      for (let i = da.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [da[i], da[k]] = [da[k], da[i]]; }
      if (fx && da.length === 8) { const f = new Array(8).fill(-1), u = []; for (const i of da) { const p = fx.platz.find(x => x[0].test(nz(D.T[i].n))); p && f[p[1]] < 0 ? f[p[1]] = i : u.push(i); } u.sort((a, b) => fx.spaet.test(nz(D.T[b].n)) - fx.spaet.test(nz(D.T[a].n))); for (let x = 7; x >= 0; x--) if (f[x] < 0) f[x] = u.shift(); da = f; }
    } else {
      // Setzliste: 1/2 trifft auf den Sieger aus 15/16 gegen 17/18 und so weiter.
      const m2 = (a, b) => Math.random() < .5 ? [a, b] : [b, a], oben = [], unten = [];
      const stufen = frauen ? [[1, 7, 11], [3, 5, 9]] : [[1, 15, 17], [7, 9, 23], [5, 11, 21], [3, 13, 19]];
      for (const [o, p, q] of stufen) { const [a, b] = m2(o - 1, o), [c, d] = m2(p - 1, p), [e, f] = m2(q - 1, q); oben.push(rang[a], duell(rang[c], rang[e])); unten.push(rang[b], duell(rang[d], rang[f])); }
      da = [...oben, ...unten];
    }
    while (da.length > 1) { const w = []; for (let i = 0; i + 1 < da.length; i += 2) w.push(da.length === 2 ? sieger(da[i], da[i + 1], [0, 0], [[da[i], da[i + 1], 0]]) : duell(da[i], da[i + 1])); if (da.length % 2) w.push(da.at(-1)); da = w; }
    je(t, rang, L.tor, da[0]);
  }
  return NS;
}

/* ---------- Spieler ---------- */
export async function torliste(hole, slug) {
  const j = await hole(`${API}${slug}/statistics`), out = {};
  for (const [k, n] of [['tore', 'goalsLeaders'], ['vorlagen', 'assistsLeaders']]) out[k] = (j?.stats?.find(s => s.name === n)?.leaders || []).map(l => ({ id: l.athlete.id, n: l.athlete.displayName, t: l.athlete.team?.id, tn: l.athlete.team?.displayName, v: l.value }));
  if (!out.tore.length) throw new Error(`Torliste ${slug} nicht lesbar`);
  return out;
}
async function teamTore(hole, slug) { const j = await hole(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings`); return Object.fromEntries((j?.children || []).flatMap(c => c.standings?.entries || []).map(e => [e.team.id, e.stats.find(s => s.name === 'pointsFor')?.value || 0])); }
export const spieler = (liste, wer) => { const w = nz(wer).split(' '); const f = liste.filter(p => { const v = nz(p.n).split(/[ -]/); return w.every(x => v.includes(x)); }); return new Set(f.map(p => p.id)).size === 1 ? f[0] : null; };
// Anteil an den Teamtoren, bei wenigen Toren zu einem typischen Wert hingezogen. Schwankung und Verletzungspausen inklusive.
const anteil = (g, team, prior = .12, k = 12) => Math.min(.75, (g + prior * k) / (Math.max(team, g) + k));
function macht(tore, s) { const a = s * Math.exp(rn() * .18 - .016), n = tore.length, aus = Math.random() < .12 ? Math.random() * n : 0, ab = Math.random() * (n - aus); let v = 0; tore.forEach((t, i) => { if (i >= ab && i < ab + aus) return; for (let x = 0; x < t; x++) if (Math.random() < a) v++; }); return v; }

/* ---------- Alles zusammen ---------- */
const finde = (D, name) => { const i = teamIdx(name, D.T); return i >= 0 && genau(name, D.T[i].n) ? i : -1; };
// wetten: [{ id, t, q }]. Ergebnis: { p: { id: Chance }, fehlt: { id: Grund }, info }. Chance = erwarteter Anteil der vollen Auszahlung.
export async function rechne(wetten, hole, quoten, melde = () => {}) {
  const W = wetten.map(w => ({ ...w, c: liesWoche(w.t) })).filter(w => w.c && w.c.k !== 'hand'), p = {}, fehlt = {}, info = [], daten = {};
  const D = async s => daten[s] ||= (async () => { await melde(`Wochen-Update: ${s} …`); const d = await lade(hole, s, quoten); d.F = staerke(d); const n = d.M.filter(m => m.f).length; info.push(`${s}: vollständig, Oddspedia-Quoten ${n} von ${n}`); return d; })();
  const je = async (w, f) => { try { await f(); if (!(p[w.id] >= 0)) throw new Error('nicht berechenbar'); } catch (e) { delete p[w.id]; fehlt[w.id] = e.message; } };
  const cl = W.filter(w => w.c.k === 'phase' || w.c.k === 'tsk');
  if (cl.length) try {
    const d = await D('uefa.champions'), z = {}, tsk = W.filter(w => w.c.k === 'tsk');
    for (const w of cl) z[w.id] = 0;
    const ph = cl.filter(w => w.c.k === 'phase').map(w => ({ w, i: finde(d, w.c.team) })); for (const x of ph) if (x.i < 0) fehlt[x.w.id] = 'Team nicht gefunden';
    let pl = [];
    if (tsk.length) {
      const L = (await torliste(hole, 'uefa.champions')).tore, heim = {};
      for (const s of HEIM) try { const [l, t] = await Promise.all([torliste(hole, s), teamTore(hole, s)]); for (const [id, g] of Object.entries(t)) heim[id] = { g, l: l.tore }; } catch {}
      for (const w of tsk) { const h = spieler(L, w.c.wer) || spieler(HEIM.length ? Object.values(heim).flatMap(x => x.l) : [], w.c.wer); if (h) { w.sp = h.id; if (!L.some(x => x.id === h.id)) L.push({ ...h, v: 0 }); } else fehlt[w.id] = 'Spieler nicht gefunden'; }
      const st = stand(d, d.F, LP), mx = Math.max(...L.map(x => x.v));
      pl = L.filter(x => x.v >= Math.max(1, mx - 5) || tsk.some(w => w.sp === x.id)).map(x => { const i = d.F.ix[x.t], h = heim[x.t], hg = h?.l.find(y => y.id === x.id)?.v || 0; return { ...x, i, s: i == null ? 0 : anteil(x.v + hg, st[i][1] + (h?.g || 0)) }; }).filter(x => x.i != null);
      info.push('CL-Tore: ' + pl.slice(0, 8).map(x => `${x.n} ${x.v}`).join(', '));
    }
    const eigen = [...new Set(pl.map(x => x.i))], N = pokal(d, d.F, eigen, (t, rang, tor) => {
      for (const { w, i } of ph) { if (i < 0) continue; const c = w.c, v = c.was === 'platz' ? rang.indexOf(i) + 1 : t[i][{ tore: 1, punkte: 0, niederlagen: 4 }[c.was]]; if (c.was === 'platz' ? v >= c.von && v <= c.bis : c.ab ? v > c.n : v < c.n) z[w.id]++; }
      if (!tsk.length) return;
      const g = pl.map(x => x.v + macht(tor[eigen.indexOf(x.i)], x.s));
      for (const w of tsk) { const x = pl.findIndex(y => y.id === w.sp); if (x < 0) continue; const v = g[x]; let vor = 0, gl = 0; for (const y of g) { if (y > v) vor++; else if (y === v) gl++; }
        // Bei Gleichstand teilen sich die Spieler die Plätze.
        const an = pz => Math.max(0, Math.min(gl, pz - vor)) / gl, q1 = w.c.teil ? (2 * w.q - 1 + 1 / w.c.teil) / (1 + 1 / w.c.teil) : 0, qp = 1 + (q1 - 1) / w.c.teil;
        z[w.id] += w.c.teil ? (an(1) * q1 + an(w.c.top) * qp) / (q1 + qp) : an(1); (w.zz ||= [0, 0])[0] += an(1); w.zz[1] += an(w.c.top); }
    });
    for (const w of cl) if (!fehlt[w.id]) { if (w.c.teil && !(w.q > 1)) fehlt[w.id] = 'Quote fehlt'; else p[w.id] = z[w.id] / N; if (w.zz) info.push(`${w.c.wer}: Sieger ${Math.round(w.zz[0] / N * 100)} %, Top ${w.c.top} ${Math.round(w.zz[1] / N * 100)} %`); }
  } catch (e) { for (const w of cl) fehlt[w.id] = e.message; }

  for (const w of W.filter(w => w.c.k === 'frauen')) await je(w, async () => { const d = await D('uefa.wchampions'), i = finde(d, w.c.team); if (i < 0) throw new Error('Team nicht gefunden'); let z = 0; const sg = d.T.map(() => 0); const N = pokal(d, d.F, [], (t, r, tor, s) => { if (s === i) z++; sg[s]++; }); p[w.id] = z / N; info.push('Frauen-CL: ' + d.T.map((t, k) => [t.n, sg[k] / N]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => `${x[0]} ${Math.round(x[1] * 100)} %`).join(', ')); });
  for (const w of W.filter(w => w.c.k === 'titel')) await je(w, async () => { const d = await D(w.c.lg), ix = w.c.teams.map(x => finde(d, x)); if (ix.some(i => i < 0)) throw new Error('Team nicht gefunden'); let z = 0; const N = liga(d, d.F, [], (t, r) => { if (ix.includes(r[0])) z++; }); p[w.id] = z / N; });
  for (const w of W.filter(w => w.c.k === 'meiste')) await je(w, async () => {
    // Jedes Team wird in seiner eigenen Liga gewertet, geteilter Platz 1 zählt anteilig.
    let v = 1; const sp = w.c.was === 'tore' ? 1 : 3;
    for (const n of w.c.teams) { let hit = null; for (const s of w.c.lg.length ? w.c.lg : ['ger.1', 'fra.1', 'esp.1', 'eng.1', 'ita.1']) { const d = await D(s), i = finde(d, n); if (i >= 0) { hit = [d, i]; break; } } if (!hit) throw new Error('Team nicht gefunden'); let z = 0; const N = liga(hit[0], hit[0].F, [], t => { const mx = Math.max(...t.map(x => x[sp])); if (t[hit[1]][sp] === mx) z += 1 / t.filter(x => x[sp] === mx).length; }); v *= z / N; info.push(`${hit[0].T[hit[1]].n} meiste ${w.c.was}: ${Math.round(z / N * 100)} %`); }
    p[w.id] = v;
  });
  for (const w of W.filter(w => w.c.k === 'spieler')) await je(w, async () => {
    const d = await D(w.c.lg), L = await torliste(hole, w.c.lg), h = spieler(L[w.c.was], w.c.wer); if (!h) throw new Error('Spieler nicht gefunden');
    const i = d.F.ix[h.t]; if (i == null) throw new Error('Team nicht gefunden'); const s = anteil(h.v, stand(d, d.F)[i][1]); let z = 0; const N = liga(d, d.F, [i], (t, r, tor) => { if (h.v + macht(tor[0], s) >= w.c.n) z++; }); p[w.id] = z / N; info.push(`${h.n}: ${h.v} ${w.c.was}`);
  });
  return { p, fehlt, info };
}
