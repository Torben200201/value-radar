// Reine Rechenlogik, übernommen aus den Browser-Skripten HLPsrc, TABsrc und B3src.
export const BETANO_NETTO = 0.947;
export const MIN_K80 = 100;

export const nz = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ı/g, 'i').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/ß/g, 'ss').toLowerCase();

const pois = (k, l) => { let f = 1; for (let i = 2; i <= k; i++) f *= i; return Math.exp(-l) * l ** k / f; };

// Wahrscheinlichkeit, dass beide Spieler gleich viele Tore schießen (p = trifft mindestens einmal).
export function pX(p, q) {
  const a = -Math.log(1 - p), b = -Math.log(1 - q);
  let s = 0;
  for (let i = 0; i < 8; i++) s += pois(i, a) * pois(i, b);
  return s;
}

// k80: erwarteter Gewinn bei 1000 € auf X, wenn die Trefferchance 0,80/Quote ist.
// xAbw: Vorteil von X in %, wenn die externen Quoten 7 % Marge enthalten.
export function rate(ma, mb, x) {
  return {
    k80: Math.round(Math.round(1000 * pX(.8 / ma, .8 / mb) - 1000 / x) * x),
    xAbw: Math.round((x * pX(1 / ma / 1.07, 1 / mb / 1.07) - 1) * 1000) / 10,
    kosten: Math.round(1000 / ma + 1000 / mb + 1000 / x)
  };
}

const words = n => {
  const flip = String(n).includes(',') ? n.split(',').slice(1).join(' ') + ' ' + n.split(',')[0] : n;
  return nz(flip).replace(/[^a-z ]/g, ' ').trim().split(/\s+/);
};

// Spieler in einer Quotenliste finden. Lieber kein Treffer als der falsche Spieler.
export function findPlayer(list, name) {
  const w = words(name), last = w[w.length - 1];
  const all = Object.entries(list || {}).map(([n, o]) => ({ w: words(n), o }));
  const exact = all.filter(e => e.w.join(' ') === w.join(' '));
  if (exact.length) return exact[0].o;
  const same = all.filter(e => e.w[e.w.length - 1] === last);
  if (same.length !== 1) return null;
  const e = same[0];
  return w.length === 1 || e.w.length === 1 || e.w[0][0] === w[0][0] ? e.o : null;
}

const GENERIC = new Set(['fc', 'sc', 'cd', 'ac', 'afc', 'vfl', 'united', 'city', 'club', 'real', 'sporting', 'the']);
const teamWords = t => nz(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 2 && !GENERIC.has(w));

// Passendes Betano-Spiel: gleiche Anstoßzeit und die meisten gemeinsamen Teamwörter.
export function findEvent(events, game) {
  const g = teamWords(game.t);
  let best = null, score = 0, tie = false;
  for (const e of events) {
    if (Math.abs(e.ts / 1000 - game.ts) > 1800) continue;
    const b = teamWords(e.n);
    const s = g.filter(w => b.some(x => x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5)))).length;
    if (s > score) { best = e; score = s; tie = false; } else if (s && s === score) tie = true;
  }
  return tie ? null : best;
}

const ALIAS = { mailand: 'milan', venedig: 'venezia', neapel: 'napoli', genua: 'genoa', florenz: 'fiorentina', turin: 'torino', munchen: 'bayern', gladbach: 'monchengladbach', man: 'manchester', rom: 'roma', lissabon: 'lisbon' };
const WEAK = new Set(['afc', 'vfb', 'tsg', 'bsc', 'club', 'real', 'sporting', 'united', 'city', 'calcio', 'rcd', 'hnk', 'gks', 'royal', 'spor', 'fsv', 'tsv', 'ssv', 'olympique', 'stade', 'del', 'the', 'and', 'und', 'sport', 'athletic', 'atletico', 'football', 'ssc', 'acf', 'hsc', 'losc', 'vfl', 'cfc', 'bayer']);
const teamTokens = s => nz(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => ALIAS[w] || w).filter(w => w.length > 2 && !WEAK.has(w) && !/^\d+$/.test(w));
const share = (a, b) => a.some(x => b.some(y => x.slice(0, 5) === y.slice(0, 5)));
const YOUTH = /\b(frauen|women|u ?1\d|u ?2\d|ii)\b/;
const plain = s => nz(s).replace(/[^a-z0-9]+/g, ' ');

// Spiel in einer Namensliste finden. Beide Teams müssen passen, bei mehreren Treffern lieber keiner.
export function matchGame(title, names) {
  const [h, a] = title.split(' - ').map(teamTokens);
  if (!h?.length || !a?.length) return null;
  const hit = names.filter(n => {
    if (YOUTH.test(plain(n)) !== YOUTH.test(plain(title))) return false;
    const p = n.split(' - ');
    if (p.length === 2) return share(h, teamTokens(p[0])) && share(a, teamTokens(p[1]));
    const t = teamTokens(n);
    return share(h, t) && share(a, t);
  });
  return hit.length === 1 ? hit[0] : null;
}

// Beste externe Quote je Spieler: immer die höchste, bei Betano nach Abzug. Keine Obergrenze.
function external(name, src) {
  const b = findPlayer(src.bt, name), m = findPlayer(src.mk, name), t = findPlayer(src.b3, name);
  const B = b > 1 && { a: 'Betano', q: b, net: Math.round(b * BETANO_NETTO * 100) / 100 };
  const M = m > 1 && { a: 'Merkur', q: m, net: m }, T = t > 1 && { a: 'bet365', q: t, net: t };
  const best = [M, B, T].filter(Boolean).sort((p, q) => q.net - p.net)[0];
  return best && best.net > 1 ? best : null;
}

// src: { bt, mk, b3 }, jeweils Spieler → Quote
export function evaluate(game, src) {
  const out = [];
  for (const o of game.du) {
    if (o.length !== 3 || !(o[1][1] > 1)) continue;
    const [a, x, b] = [o[0][0], o[1][1], o[2][0]];
    const ea = external(a, src || {}), eb = external(b, src || {});
    if (!ea || !eb) continue;
    out.push({ key: `${game.id}|${a}|${b}`, id: game.id, t: game.t, ts: game.ts, a, b, x, ea, eb,
      wa: findPlayer(game.sc, a), wb: findPlayer(game.sc, b), ...rate(ea.net, eb.net, x) });
  }
  return out.sort((p, q) => q.k80 - p.k80);
}

export const isValue = d => d.k80 > MIN_K80 && d.xAbw > 0;

// Dasselbe Spiel in einer anderen Liste. Beide Teams und die Anstoßzeit müssen passen, ein falsches Spiel ergäbe einen Gewinn, den es nicht gibt.
const klasse = t => { const p = plain(t); return /\b(frauen|women|femenino|w)\b/.test(p) ? 'w' : (p.match(/\bu ?(\d\d)\b/) || [])[1] || (/\b(ii|b)\b/.test(p) ? '2' : ''); };
export function gleiches(w, liste) {
  const nah = liste.filter(e => Math.abs(e.ts / 1000 - w.ts) <= 900 && klasse(e.n) === klasse(w.t)), n = matchGame(w.t, nah.map(e => e.n));
  return n ? nah.find(e => e.n === n) : null;
}
// Siegwetten: je Ausgang die beste Quote (Betano nach Abzug). kosten: Einsatz für 1000 € Rückzahlung, egal wie das Spiel ausgeht.
// wx: [{ t, ts, q }], bt: [{ n, ts, q }], op: { Spiel: { Anbieter: [1, X, 2] } }
export function spiele(wx, bt, op = {}) {
  const out = [], mit = bt.filter(e => e.q);
  for (const w of wx) {
    const b = gleiches(w, mit)?.q, Q = [['Winamax', w.q, 1], ...(b ? [['Betano', b, BETANO_NETTO]] : []), ...Object.entries(op[w.t] || {}).map(([a, q]) => [a, q, 1])];
    if (Q.length < 2) continue;
    const l = [0, 1, 2].map(i => Q.map(([a, q, f]) => ({ a, q: q[i], net: q[i] * f })).sort((x, y) => y.net - x.net)[0]);
    const kosten = l.reduce((s, x) => s + 1000 / x.net, 0);
    if (kosten > 850) out.push({ t: w.t, ts: w.ts, l, kosten }); // Noch billiger gibt es nicht, dann passt etwas nicht zusammen.
  }
  return out.sort((a, b) => a.kosten - b.kosten);
}
