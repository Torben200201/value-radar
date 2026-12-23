// Aktueller Wert offener Langzeitwetten: Text wie „Team A o. Team B Meister“ verstehen und in der Simulation auszählen.
import { nz } from './logic.js';
import { teamIdx, genau } from './langzeit.js';

// Dafür gibt es in der Liga-Simulation keine Daten.
const NEIN = /handball|basketball|torsch|\btore?\b|vorlage|\bsiege\b|niederlage|punkte|\bcl\b|champions|europa|pokal|\bohne\b|\bja\b|\bnein\b|frauen|uber |unter |\d+ ?- ?\d+|\d\+/;
export const KURZ = [[/^bayern$/, 'Bayern München'], [/^paris$/, 'Paris Saint-Germain'], [/^atletico$/, 'Atletico Madrid'], [/^city$/, 'Manchester City'], [/^united$/, 'Manchester United'], [/^real$/, 'Real Madrid'], [/^barca$/, 'FC Barcelona'], [/^milan$/, 'AC Milan'], [/^sporting$/, 'Sporting CP'], [/^betis( sevilla)?$/, 'Real Betis'], [/^gala$/, 'Galatasaray'], [/^fener$/, 'Fenerbahce'], [/^apoel( nikosia)?$/, 'APOEL Nikosia']];
const MARKT = /einer der letzten (beiden|zwei|2)|(?:unter den )?ersten (beiden|zwei|2)|top ?(\d+)|klassenerhalt|abstieg|aufstieg|meister|letzter|(?<=\s)([2-9])\.(?=\s*$)/g;

// Genannte Liga: grenzt ein, wo gesucht wird, und gehört nicht zum Teamnamen.
const LIGA = [[/\b(2\. ?(bundes)?liga|zweite liga)\b/, 'BL2'], [/\b(3\. ?liga|dritte liga)\b/, 'L3'], [/\bpremier league\b/, 'PL'], [/\bchampionship\b/, 'ELC'], [/\bleague one\b/, 'EL1'], [/\bleague two\b/, 'EL2'],
  [/\b(la ?liga ?2|segunda( division)?)\b/, 'ES2'], [/\bla ?liga\b/, 'ES'], [/\bserie a\b/, 'IT'], [/\bserie b\b/, 'IT2'], [/\bligue 1\b/, 'FR'], [/\bligue 2\b/, 'FR2'], [/\beredivisie\b/, 'NL'], [/\b(super ?lig|turkei|turkischer?)\b/, 'TR'],
  [/\b(zypern|zyprischer?)\b/, 'CY'], [/\b(portugal|portugiesischer?)\b/, 'PT'], [/\b(belgien|belgischer?)\b/, 'BE'], [/\b(polen|polnischer?)\b/, 'PLN'], [/\b(osterreich|osterreichischer?)\b/, 'AT'], [/\b(schweiz|schweizer)\b/, 'CH'], [/\b(schottland|schottischer?)\b/, 'SCO'], [/\b(danemark|danischer?)\b/, 'DK'],
  [/\b(tschechien|tschechischer?)\b/, 'CZ'], [/\b(slowakei|slowakischer?)\b/, 'SK'], [/\b(bulgarien|bulgarischer?)\b/, 'BG'], [/\b(serbien|serbischer?)\b/, 'RS'], [/\b(griechenland|griechischer?)\b/, 'GR'], [/\b(kroatien|kroatischer?)\b/, 'HR'], [/\b(slowenien|slowenischer?)\b/, 'SI'], [/\b(ungarn|ungarischer?)\b/, 'HU'], [/\b(rumanien|rumanischer?)\b/, 'RO'],
  [/\b(1\. )?(bundesliga|buli)\b/, 'BL']];
function ohneLiga(t) { const keys = []; for (const [rx, k] of LIGA) if (rx.test(t)) { keys.push(k); t = t.replace(rx, ' '); } return { t: t.replace(/\b(in der|der|in)\s*$/, '').replace(/\s+/g, ' ').trim(), keys }; }
export const ligaVon = text => ohneLiga(nz(text).replace(/\s+/g, ' ')).keys;

// Ergebnis: [{ k, n, teams, alle }] oder null, wenn die Wette nicht sicher verstanden wurde.
export function lies(text) {
  const roh = nz(text).replace(/\s+/g, ' ').trim(); if (NEIN.test(roh)) return null;
  // „Klassenerhalt o. Abstieg“: verloren nur auf dem Relegationsplatz und bei verlorener Relegation.
  const ka = roh.match(/^([^,+]+?) klassenerhalt (?:o\.?|oder) abstieg$/); if (ka) return [{ k: 'direkt', alle: false, teams: [ka[1]] }];
  const { t } = ohneLiga(roh);
  const out = []; let at = 0;
  for (const m of t.matchAll(MARKT)) {
    // „Team A o. Team B 2.“ heißt: Platz 1 oder 2.
    let v = t.slice(at, m.index).replace(/^\s*(?:und|u\.|\+|,)\s*/, '').trim();
    let end = m.index + m[0].length;
    const w = m[0], k = /letzten/.test(w) ? { k: 'unten', n: 2 } : /ersten/.test(w) ? { k: 'top', n: 2 } : m[3] ? { k: 'top', n: +m[3] } : m[4] ? { k: 'top', n: +m[4] } :
      { klassenerhalt: { k: 'stay' }, abstieg: { k: 'rel' }, aufstieg: { k: 'up' }, meister: { k: 'top', n: 1 }, letzter: { k: 'unten', n: 1 } }[w];
    // „Meister Team A, Team B“: Die Teams stehen hinter dem Wort.
    if (!v) { if (w !== 'meister' || out.length) return null; v = t.slice(end).trim(); end = t.length; }
    const teams = v.split(/\s*(?:,|\+|\bund\b|\boder\b|\bu\.|\bo\.|\bo\b|\bu\b|\/)\s*/).map(x => x.trim()).filter(Boolean);
    if (!teams.length || teams.length > 8) return null;
    // Nur bei „und“ müssen alle eintreten. Meister kann immer nur einer werden.
    const alle = teams.length > 1 && k.n !== 1 && /\+|\bund\b|\bu\.|\bu\b/.test(v) && !/\bo\.|\boder\b|\bo\b/.test(v);
    out.push({ ...k, alle, teams: teams.map(x => KURZ.find(e => e[0].test(x))?.[1] || x) });
    at = end; if (end === t.length) break;
  }
  // Bleibt Text übrig, ist die Wette nicht ganz verstanden.
  return out.length && !t.slice(at).trim() ? out : null;
}

// Je Liga: Chance der Teile, deren Teams hier spielen. { id: [[Teile], Chance] }
export function zaehle(wetten, D, S, cfg) {
  const n = S.n, res = {};
  for (const w of wetten) {
    const teile = lies(w.t); if (!teile) continue;
    const lg = ligaVon(w.t); if (lg.length && teile.length === 1 && !lg.includes(cfg.key)) continue;
    const hier = teile.map((c, i) => ({ ...c, i, ix: c.teams.map(x => { const j = teamIdx(x, D.tab); return j >= 0 && genau(x, D.tab[j].n) ? j : -1; }) })).filter(c => c.ix.every(x => x >= 0) && new Set(c.ix).size === c.ix.length);
    if (!hier.length) continue;
    if (hier.some(c => (c.k === 'rel' || c.k === 'stay') && !cfg.rel || c.k === 'direkt' && !(cfg.rel && cfg.relStay) || c.k === 'up' && (!cfg.up || hier.length > 1 || c.ix.length > 1))) continue;
    if (hier[0].k === 'up') { res[w.id] = [[hier[0].i], S.up[hier[0].ix[0]]]; continue; }
    const wahr = (c, p) => {
      if (c.k === 'top') return p < c.n ? 1 : 0;
      if (c.k === 'unten') return p >= n - c.n ? 1 : 0;
      if (c.k === 'direkt') return p === n - cfg.rel - 1 ? cfg.relStay : 1;
      const r = p >= n - cfg.rel ? 1 : cfg.relStay && p === n - cfg.rel - 1 ? 1 - cfg.relStay : 0;
      return c.k === 'rel' ? r : 1 - r;
    };
    let sum = 0;
    for (let s = 0; s < S.NS; s++) {
      let v = 1;
      for (const c of hier) { const e = c.ix.map(t => wahr(c, S.RK[s * n + t])); v *= c.alle ? e.reduce((a, b) => a * b, 1) : 1 - e.reduce((a, b) => a * (1 - b), 1); }
      sum += v;
    }
    res[w.id] = [hier.map(c => c.i), sum / S.NS];
  }
  return res;
}

// Teile aus verschiedenen Ligen sind unabhängig und werden multipliziert. Fehlt ein Teil oder passt er doppelt, gibt es keinen Wert.
export function fasse(wetten, proLiga) {
  const out = {};
  for (const w of wetten) {
    const teile = lies(w.t); if (!teile) continue;
    const da = proLiga.map(x => x?.[w.id]).filter(Boolean), alle = da.flatMap(x => x[0]);
    if (alle.length === teile.length && new Set(alle).size === alle.length) out[w.id] = da.reduce((p, x) => p * x[1], 1);
  }
  return out;
}

// Steht mindestens ein Team einer eigenen Wette mit genannter Liga in dieser Tabelle?
export const kennt = (wetten, tab, cfg) => wetten.some(w => ligaVon(w.t).includes(cfg.key) && lies(w.t)?.some(c => c.teams.some(x => { const j = teamIdx(x, tab); return j >= 0 && genau(x, tab[j].n); })));
