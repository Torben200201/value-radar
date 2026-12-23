// Langzeitwetten: Stärken nur aus den 1X2-Quoten der Einzelspiele (Oddspedia), Saison simulieren, mit Langzeitquoten vergleichen.
// Übernommen aus den Browser-Skripten S2DATA, S2FIT, LZSIM und MPARSE.
import { nz, BETANO_NETTO } from './logic.js';

// n: Teams, k: Spiele je Paarung, split: Größen der Gruppen nach der Teilung, rr: Runden je Gruppe, half: Punkte halbiert
// up/po: direkte Aufsteiger und Zahl der Playoff-Teams dahinter ('rel' = nur Relegation), poP: Chance in der Relegation
// rel: direkte Absteiger, relStay: Chance des Relegationsteams drinzubleiben
// Ist der Abstieg hier nicht eindeutig belegt, fehlt rel, und Abstiegswetten werden nicht gerechnet.
const L = (key, name, land, rx, bt, o) => ({ key, name, land, rx, bt, k: 2, ...o });
export const LIGEN = [
  L('BL', 'Bundesliga', 'deutschland', /^bundesliga/, 'deutschland/bundesliga', { n: 18, rel: 2, relStay: .65 }),
  L('BL2', '2. Bundesliga', 'deutschland', /^(2\.? ?bundesliga|zweite bundesliga)/, 'deutschland/2-bundesliga', { n: 18, rel: 2, relStay: .55, up: 2, po: 'rel', poP: .33 }),
  L('L3', '3. Liga', 'deutschland', /^(3\.? ?liga|dritte liga)/, 'deutschland/3-liga', { n: 20, rel: 4, up: 2, po: 'rel', poP: .45 }),
  L('PL', 'Premier League', 'england', /^premier league/, 'england/premier-league', { n: 20, rel: 3 }),
  L('ELC', 'Championship', 'england', /championship$/, 'england/championship', { n: 24, rel: 3, up: 2, po: 6 }),
  L('EL1', 'League One', 'england', /league one$/, 'england/league-one', { n: 24, rel: 4, up: 2, po: 4 }),
  L('EL2', 'League Two', 'england', /league two$/, 'england/league-two', { n: 24, rel: 2, up: 3, po: 4 }),
  L('ES', 'LaLiga', 'spanien', /^(la ?liga|primera division)(?! ?(2|hyper|smart|segunda))/, 'spanien/laliga', { n: 20, rel: 3 }),
  L('ES2', 'LaLiga 2', 'spanien', /^(la ?liga ?(2|hyper|smart)|segunda)/, 'spanien/segunda-division', { n: 22, rel: 4, up: 2, po: 4 }),
  L('IT', 'Serie A', 'italien', /^serie a\b/, 'italien/serie-a', { n: 20, rel: 3 }),
  L('IT2', 'Serie B', 'italien', /^serie b\b/, 'italien/serie-b', { n: 20, up: 2, po: 6 }),
  L('FR', 'Ligue 1', 'frankreich', /^ligue 1/, 'frankreich/ligue-1', { n: 18, rel: 2, relStay: .55 }),
  L('FR2', 'Ligue 2', 'frankreich', /^ligue 2/, 'frankreich/ligue-2', { n: 18, up: 2, po: 3, poP: .45 }),
  L('TR', 'Türkei', 'turkei', /^super ?lig/, 'turkei/super-lig', { n: 18 }),
  L('PT', 'Portugal', 'portugal', /^(primeira liga|liga portugal)(?! ?2)/, 'portugal/primeira-liga', { n: 18 }),
  L('NL', 'Eredivisie', 'niederlande', /^eredivisie/, 'niederlande/eredivisie', { n: 18 }),
  L('BE', 'Belgien', 'belgien', /pro league|jupiler/, 'belgien/1a-pro-league', { n: 18 }),
  L('PLN', 'Polen', 'polen', /^ekstraklasa/, 'polen/ekstraklasa', { n: 18, rel: 3 }),
  L('AT', 'Österreich', 'osterreich', /bundesliga/, 'osterreich/bundesliga', { n: 12, split: [6, 6], rr: [2, 2], half: 1, rel: 1 }),
  L('CH', 'Schweiz', 'schweiz', /super league/, 'schweiz/super-league', { n: 12, k: 3, split: [6, 6], rr: [1, 1] }),
  L('SCO', 'Schottland', 'schottland', /premiership/, 'schottland/premiership', { n: 12, k: 3, split: [6, 6], rr: [1, 1] }),
  L('DK', 'Dänemark', 'danemark', /superlig/, 'danemark/super', { n: 12, split: [6, 6], rr: [2, 2], rel: 2 }),
  L('DK2', '1. Division Dänemark', 'danemark', /^(1\.? ?division|betinia)/, 'danemark/1-division', { n: 12, split: [6, 6], rr: [2, 2] }),
  L('CZ', 'Tschechien', 'tschech', /1\.? ?liga|chance liga|fortuna liga/, 'tschech[a-z-]*/', { n: 16, split: [6, 10], rr: [2, 2] }),
  L('SK', 'Slowakei', 'slowak', /1\.? ?liga|nike liga|super ?liga|fortuna liga/, 'slowakei/', { n: 12, split: [6, 6], rr: [2, 2] }),
  L('CY', 'Zypern', 'zypern', /1\.? ?division|cyprus league|protathlima/, 'zypern/', { n: 14, split: [6, 8], rr: [2, 1] }),
  L('BG', 'Bulgarien', 'bulgarien', /parva liga|1\.? ?liga|first league/, 'bulgarien/', { n: 14, split: [6, 8], rr: [2, 2] }),
  L('RS', 'Serbien', 'serbien', /super ?liga/, 'serbien/', { n: 14, split: [8, 6], rr: [1, 1] }),
  L('GR', 'Griechenland', 'griechenland', /super league( 1)?$/, 'griechenland/super-league', { n: 14, split: [4, 4, 6], rr: [2, 2, 2] }),
  L('HR', 'Kroatien', 'kroatien', /hnl|1\.? ?liga/, 'kroatien/', { n: 10, k: 4 }),
  L('SI', 'Slowenien', 'slowenien', /prva ?liga|1\.? ?snl/, 'slowenien/', { n: 10, k: 4 }),
  L('HU', 'Ungarn', 'ungarn', /nb i\b|otp bank|1\.? ?liga/, 'ungarn/', { n: 12, k: 3 }),
  L('RO', 'Rumänien', 'rumanien', /super ?liga|liga 1/, 'rumanien/', { n: 16, split: [6, 10], rr: [2, 1], half: 1 })
];
const CUP = /pokal|pohar|puchar|\bkupa\b|\bcupa\b|taca|beker|\bcup\b|coupe|copa|coppa|champions league|europa|conference|frauen|women|\bu ?\d\d\b|jugend|playoff/;
// Der Liganame kann allein stehen oder hinter einem Zusatz wie „Deutschland - Bundesliga“.
export const istPokal = n => CUP.test(nz(n));
export const ligaPasst = (l, name) => { const n = nz(name).trim(); return !CUP.test(n) && [n, ...n.split(/\s*[-–:|,/]\s*|\s{2,}/)].some(x => l.rx.test(x.trim())); };

/* ---------- Läuft im Tab der jeweiligen Seite ---------- */

export function opLinks() {
  return [...new Set([...document.querySelectorAll('a')].map(a => a.getAttribute('href') || '').filter(h => /\/de\/fussball\/[a-z0-9-]+\/?$/.test(h)).map(h => new URL(h, location.href).href))];
}
export function opIds() {
  return [...document.querySelectorAll('[leagueid]')].map(e => [e.getAttribute('leagueid'), (e.innerText || e.textContent || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 4).join(' - ')]).filter(e => e[0] && e[1]);
}
// Kleine Gruppe von Abfragen an die Oddspedia-Schnittstelle. Bremst die Seite, kommt zurück, was schon da ist.
export async function opFetch(urls) {
  const out = {}, q = urls.slice();
  let stop = 0, after = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (q.length && !stop) {
      const u = q.shift();
      for (let t = 0; t < 2 && !stop; t++) {
        try {
          const r = await fetch(u, { signal: AbortSignal.timeout(12000) });
          if (r.status === 429) { stop = 429; after = +r.headers.get('retry-after') || 0; break; }
          if (r.status === 403) { stop = 403; break; }
          const x = await r.text();
          if (r.ok && x.length > 2) { out[u] = JSON.parse(x); break; }
        } catch {}
      }
    }
  }));
  if (stop === 403) return { stop };
  // Nur das Nötige zurückgeben, die Antworten sind groß.
  const res = {};
  for (const [u, j] of Object.entries(out)) {
    if (/getLeagueStandings/.test(u)) {
      let s = j.standings || {}; if (s.league) s = s.league;
      const seen = new Set(), t = [];
      for (const g in s) for (const r of s[g].total || []) { const n = r.team_name || r.name; if (!seen.has(n)) { seen.add(n); t.push({ id: r.team_id || r.id, n, p: +r.points, gd: +(r.goal_diff || 0), pl: +r.played }); } }
      res[u] = t;
    } else if (/getTeamLastMatches/.test(u)) res[u] = Object.values(j.data || {}).flatMap(d => d.matches || []).map(m => ({ id: m.id, l: m.league_id, md: m.md, h: m.ht, a: m.at, hs: m.hscore, as: m.ascore }));
    else { const o = Object.values(j.data?.odds || {})[0]?.odds; res[u] = o?.o1 && o.o2 && o.o3 ? [+o.o1.odds_value, +o.o2.odds_value, +o.o3.odds_value] : null; }
  }
  return { res, brake: stop === 429, after };
}

export async function btLigen() {
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(15000), cache: 'no-store' }); if (r.status === 403 || r.status === 429) throw { stop: r.status }; return r.json(); };
  try {
    const j = await get('/api/sport/fussball/england/premier-league/1/?bt=winner&req=la,s,stnf,c,mb');
    return { urls: [...new Set(JSON.stringify(j.data?.dropdownList || j).match(/\/sport\/fussball\/[a-z0-9-]+\/[a-z0-9-]+\/\d+/g) || [])] };
  } catch (e) { return e.stop ? { stop: e.stop } : { error: String(e.message || e) }; }
}
export async function btMarkte(urls) {
  const out = [], seen = new Set(); let errors = 0;
  try {
    for (const url of urls) await Promise.all(['winner', 'teams', 'h2h', 'specials'].map(async bt => {
      try {
        const r = await fetch(`/api${url}/?bt=${bt}&req=la,s,stnf,c,mb`, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
        if (r.status === 403 || r.status === 429) throw { stop: r.status };
        const walk = (o, ev) => {
          if (!o || typeof o !== 'object') return;
          if (Array.isArray(o.markets)) {
            for (const m of o.markets) {
              const sels = [], rows = m.tableLayout?.rows || [], cols = new Set();
              for (const row of rows) for (const g of row.groupSelections || []) for (const s of g.selections || []) { cols.add(s.columnIndex ?? 0); sels.push({ n: s.fullName || s.name || '', row: row.title || '', c: s.columnIndex ?? 0, q: +s.price }); }
              if (!rows.length) for (const s of m.selections || []) sels.push({ n: s.fullName || s.name || '', row: '', c: 0, q: +s.price });
              const key = m.id || `${o.name}|${m.name}`;
              // Mehrere Spalten ohne klare Bedeutung nicht verwenden.
              if (!sels.length || seen.has(key + url) || m.name === 'Endergebnis') continue;
              seen.add(key + url);
              const many = cols.size > 1 && !sels.every(s => /[a-z]{3}/i.test(s.n) && !/^(ja|nein)$/i.test(s.n));
              out.push({ url, bt, ev: o.name || ev || '', t: m.name || '', many, s: sels.filter(s => s.q > 1).map(s => [/^(ja|nein)$/i.test(s.n) ? s.n : /[a-z]{3}/i.test(s.n) ? s.n : s.row, s.q, s.row]) });
            }
          }
          for (const k in o) if (k !== 'markets' && k !== 'dropdownList') walk(o[k], o.name || ev);
        };
        walk((await r.json()).data);
      } catch (e) { if (e.stop) throw e; errors++; }
    }));
    return { m: out, errors };
  } catch (e) { return e.stop ? { stop: e.stop } : { error: String(e.message || e) }; }
}

// ids leer: Liste aller Langzeit-Einträge. Sonst die Märkte dieser Einträge.
export async function wmMarkte(ids) {
  const parse = h => {
    const i = h.indexOf('PRELOADED_STATE'), j = h.indexOf('{', i);
    if (i < 0 || j < 0) return null;
    let d = 0, q = false, esc = false;
    for (let k = j; k < h.length; k++) {
      const c = h[k];
      if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') q = false; continue; }
      if (c === '"') q = true; else if (c === '{') d++; else if (c === '}' && --d === 0) return JSON.parse(h.slice(j, k + 1));
    }
    return null;
  };
  const get = async u => {
    const r = await fetch(u, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (r.status === 403 || r.status === 429) throw { stop: r.status };
    const s = parse(await r.text()); if (!s) throw new Error('Winamax-Seite nicht lesbar'); return s;
  };
  try {
    if (!ids) {
      const s = await get('/sportwetten/sports/1');
      return { list: Object.values(s.matches).filter(m => m.sportId == 1 && !m.competitor2Name && !/ENDED|CANCEL/.test(m.status || ''))
        .map(m => ({ id: m.matchId, t: String(m.title || ''), l: s.tournaments?.[m.tournamentId]?.tournamentName || '' })) };
    }
    const out = []; let errors = 0;
    await Promise.all(ids.map(async id => {
      try {
        const s = await get('/sportwetten/match/' + id);
        for (const b of Object.values(s.bets || {})) {
          if (b.matchId && b.matchId != id) continue;
          const o = (b.outcomes || []).map(x => [(s.outcomes[x] || {}).label || '', +s.odds[x], '']).filter(x => x[1] > 1);
          if (o.length) out.push({ id, ev: s.matches[id]?.title || '', t: b.betTitle || b.betTypeName || '', s: o });
        }
      } catch (e) { if (e.stop) throw e; errors++; }
    }));
    return { m: out, errors };
  } catch (e) { return e.stop ? { stop: e.stop } : { error: String(e.message || e) }; }
}

export const mkl = {
  countries: function () { return [...new Set([...document.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(h => h && /fussball\/1\/[^/]+\/\d+\/location/.test(h)))]; },
  tab: function () { const e = [...document.querySelectorAll('*')].find(x => !x.children.length && x.textContent.trim() === 'Langzeitwetten'); if (e) e.click(); return !!e; },
  read: function () {
    const t = (document.querySelector('section') || document.body).innerText, i = t.indexOf('Langzeitwetten'), num = /^\d+([.,]\d+)?$/;
    const l = t.slice(Math.max(i, 0)).split('\n').map(s => s.trim()).filter(Boolean), out = {};
    let cur = null;
    for (let k = 0; k < l.length; k++) {
      if (/, Gesamte Veranstaltung/.test(l[k])) { cur = l[k]; out[cur] = []; continue; }
      if (cur && num.test(l[k + 1] || '') && !num.test(l[k]) && !/^\d{4}\./.test(l[k])) { out[cur].push([l[k], parseFloat(l[k + 1].replace(',', '.')), '']); k++; }
    }
    return out;
  }
};

/* ---------- Teamnamen ---------- */

const PHRASE = [[/ac milan|ac mailand|milan ac/g, 'milan'], [/fc internazionale|inter(nazionale)? (mailand|milano?)/g, 'inter'], [/betis sevilla/g, 'betis'], [/(fc|torino) turin|fc torino/g, 'torino'],
  [/juventus( fc)?( turin)?/g, 'juventus'], [/sporting (cp|lissabon|lisbon|clube de portugal)/g, 'sportingcp'], [/^sporting$/g, 'sportingcp'], [/lazio( rom| roma)?/g, 'lazio'], [/\bas rom\b/g, 'roma'],
  [/espanyol( barcelona)?/g, 'espanyol'], [/paris (saint germain|st\.? germain|sg)|\bpsg\b/g, 'psaintg'], [/\bman\.? /g, 'manchester '], [/\butd\b/g, 'united'], [/st\.? pauli|sankt pauli/g, 'stpauli'], [/\brapid( wien)?\b/g, 'rapid'], [/austria wien/g, 'austriaw']];
const TOK = { nicosia: 'nikosia', lefkosia: 'nikosia', neapel: 'napoli', genua: 'genoa', florenz: 'fiorentina', venedig: 'venezia', munchen: 'munchen', munich: 'munchen', cologne: 'koln', gladbach: 'monchengladbach', nizza: 'nice', kopenhagen: 'copenhagen', kobenhavn: 'copenhagen', praha: 'prag', prague: 'prag', warszawa: 'warschau', warsaw: 'warschau', krakow: 'krakau', athens: 'athen', wolves: 'wolverhampton', spurs: 'tottenham', beograd: 'belgrad', belgrade: 'belgrad', bruxelles: 'brussel', bruges: 'brugge', brugge: 'brugge', bucuresti: 'bukarest', bucharest: 'bukarest', strassburg: 'strasbourg', piraeus: 'piraus', bilbao: 'athleticb', saloniki: 'thessaloniki', nicosia: 'nikosia', limassol: 'limassol', geneve: 'genf', lausanne: 'lausanne' };
const SOFT = new Set('fc sv sc ac as cf cd fk nk ud rc afc cfc vfl vfb tsg bsc club real sporting united city town county rovers wanderers athletic atletico calcio sk bk if ss us cs aj ca sd rcd hnk gks ks kv kaa krc rsc royal spor fsv tsv ssv vv sbv cfr csm olympique stade de la el del the and und sport football ssc acf hsc esc ogc losc aep apo pae al ff deportivo ec bc jk mfk msk 1 04 05 96 98 1899 1860 kulubu'.split(' '));
const tokens = s => { let x = nz(s).replace(/[^a-z0-9.]+/g, ' ').trim(); for (const [r, w] of PHRASE) x = x.replace(r, w); return [...new Set(x.replace(/\./g, ' ').split(/\s+/).filter(Boolean).map(w => TOK[w] || w))]; };
const same = (a, b) => a === b || Math.min(a.length, b.length) >= 4 && a.slice(0, 5) === b.slice(0, 5) || Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a));
const RES = /(^| )(ii|b|u ?2[13]|reserves?|jong)$/;
const CLASH = ['united', 'city', 'wednesday', 'wed', 'atletico', 'real', 'rovers', 'town', 'county'];

// Team zu einem Namen. free: Der Name steht in einem längeren Text. Lieber kein Treffer als der falsche.
// Strenge Prüfung für eigene Wetten: Jedes wichtige Wort muss im Vereinsnamen stehen, „Wolfsburg“ ist nicht „Wolfsberger AC“.
export const genau = (name, team) => { const v = tokens(team), w = tokens(name).filter(x => !SOFT.has(x) && x.length > 2); return w.length > 0 && w.every(x => v.some(y => x.startsWith(y) && y.length > 3 || y.startsWith(x))); };
export function teamIdx(name, teams, free) {
  const w = tokens(name), rw = RES.test(nz(name).trim()); let best = -1, top = 0, second = 0;
  const eq = teams.findIndex(t => nz(t.n).trim() === nz(name).trim()); if (eq >= 0) return eq;
  teams.forEach((t, i) => {
    const v = t.tok || (t.tok = tokens(t.n)); let s = 0;
    for (const x of v) { const hit = w.some(y => same(x, y)), soft = SOFT.has(x); s += hit ? (soft ? .2 : 1) : (CLASH.includes(x) ? -.15 : soft ? 0 : -.35); }
    if (!free) for (const y of w) if (!v.some(x => same(x, y))) s -= SOFT.has(y) ? .02 : .35;
    if (!v.some(x => !SOFT.has(x) && w.some(y => same(x, y))) && !(v.length === w.length && v.every(x => w.includes(x)))) s = 0;
    // „Sheffield United“ und „Sheffield Wednesday“ sind verschiedene Vereine, auch wenn nur einer in der Liga spielt.
    const cw = CLASH.filter(x => w.includes(x)), cv = CLASH.filter(x => v.includes(x));
    if (!free && cw.length && cv.length && !cw.some(x => cv.some(y => same(x, y)))) s = 0;
    if (!free && rw !== RES.test(nz(t.n).trim())) s = 0;
    if (s > top + 1e-9) { second = top; top = s; best = i; } else if (s > second) second = s;
  });
  return top >= .3 && top - second > .1 ? best : -1;
}

/* ---------- Modell ---------- */

export function fit(D) {
  const ix = Object.fromEntries(D.tab.map((t, i) => [t.n, i])), n = D.tab.length, obs = [];
  for (const m of D.ms) {
    const o = D.od[m.id]; if (!o || ix[m.h] == null || ix[m.a] == null || !o.every(q => q > 1)) continue;
    const s = 1 / o[0] + 1 / o[1] + 1 / o[2]; if (s < .85 || s > 1.25) continue;
    const age = (Date.now() - new Date(m.md.replace(' ', 'T').replace(/\+00$/, 'Z'))) / 864e5;
    obs.push({ h: ix[m.h], a: ix[m.a], x: Math.log(o[2] / o[0]), w: Math.exp(-Math.max(age || 0, 0) / 60), px: 1 / o[1] / s });
  }
  let r = new Array(n).fill(0), h = .3;
  if (obs.length < n * 3) return null;
  for (let it = 0; it < 3000; it++) {
    const g = new Array(n).fill(0), c = new Array(n).fill(0); let gh = 0, ch = 0;
    for (const b of obs) { const e = (h + r[b.h] - r[b.a] - b.x) * b.w; g[b.h] += e; g[b.a] -= e; c[b.h] += b.w; c[b.a] += b.w; gh += e; ch += b.w; }
    for (let i = 0; i < n; i++) if (c[i]) r[i] -= .5 * g[i] / c[i];
    h -= .5 * gh / ch;
    const mu = r.reduce((a, b) => a + b) / n; r = r.map(v => v - mu);
  }
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const b of obs) { const a = Math.abs(b.x); sx += a; sy += b.px; sxx += a * a; sxy += a * b.px; }
  const N = obs.length, b1 = (N * sxy - sx * sy) / (N * sxx - sx * sx) || 0;
  return { ix, r, h, b0: (sy - b1 * sx) / N, b1, nobs: N, seen: r.every((_, i) => obs.some(b => b.h === i || b.a === i)) };
}

// Handball: zwei Punkte je Sieg. Passen Tabelle und Spielplan nicht zusammen, zählt, was sicher ist.
export function handTabelle(D, jetzt = Date.now()) {
  const zeit = m => +new Date(m.md.replace(' ', 'T').replace(/\+00$/, 'Z')), alt = m => zeit(m) < jetzt - 6 * 36e5;
  const von = t => D.ms.filter(m => m.h === t.n || m.a === t.n), n = f => D.tab.map(t => von(t).filter(f).length);
  const erg = n(m => m.hs != null), alle = n(m => m.hs != null || alt(m)), nah = (a, b, d) => a.every((x, i) => Math.abs(x - b[i]) <= d);
  // 1. Tabelle stimmt, höchstens fehlen beendeten Spielen die Ergebnisse. Die gelten dann als gespielt.
  if (D.tab.every(t => t.pl > 0 && t.p >= 0 && t.p <= 2 * t.pl) && nah(alle, D.tab.map(t => t.pl), 2)) { for (const m of D.ms) if (m.hs == null && alt(m)) m.hs = m.as = 0; return ''; }
  // 2. Sonst die Tabelle aus den Ergebnissen selbst rechnen. Spiele ohne Ergebnis werden simuliert.
  const summe = a => a.reduce((x, y) => x + y, 0);
  if (Math.min(...erg) >= 5 && summe(erg) >= .85 * summe(alle)) {
    for (const t of D.tab) { t.p = t.gd = 0; for (const m of von(t)) if (m.hs != null) { const d = (m.hs - m.as) * (m.h === t.n ? 1 : -1); t.gd += d; t.p += d > 0 ? 2 : d < 0 ? 0 : 1; } }
    return ', Tabelle aus Ergebnissen';
  }
  throw new Error('Tabelle unklar: ' + D.tab.slice(0, 4).map((t, i) => `${t.n} ${t.p} P. ${t.pl} Sp. (${erg[i]}/${alle[i]} im Plan)`).join(', '));
}

// pc[t][p]: Chance von Team t auf Platz p. RK: Platz je Lauf und Team für direkte Vergleiche.
export function simulate(D, F, cfg, NS = 15000) {
  const n = D.tab.length, P0 = D.tab.map(t => t.p), G0 = D.tab.map(t => t.gd), rem = [], cnt = {};
  // Verlegte Spiele stehen manchmal doppelt im Plan. Überzählige ungespielte fallen weg.
  const pair = {};
  for (const m of D.ms) { const i = F.ix[m.h], k = F.ix[m.a]; if (i != null && k != null) (pair[i < k ? i * n + k : k * n + i] ||= []).push(m); }
  const plan = Object.values(pair).flatMap(l => {
    const heim = {}, done = l.filter(m => m.hs != null), open = l.filter(m => m.hs == null).sort((a, b) => a.md < b.md ? 1 : -1);
    for (const m of done) heim[m.h] = (heim[m.h] || 0) + 1;
    const keep = [];
    for (const m of open) if (done.length + keep.length < cfg.k && (heim[m.h] || 0) < Math.ceil(cfg.k / 2)) { keep.push(m); heim[m.h] = (heim[m.h] || 0) + 1; }
    return [...done, ...keep];
  });
  const homes = {};
  for (const m of plan) {
    const i = F.ix[m.h], k = F.ix[m.a]; homes[i * n + k] = (homes[i * n + k] || 0) + 1;
    const u = i < k ? i * n + k : k * n + i; cnt[u] = (cnt[u] || 0) + 1;
    if (m.hs == null) rem.push([i, k, D.od[m.id]]);
  }
  if (Object.values(cnt).some(c => c > cfg.k)) throw new Error('Endrunde hat schon begonnen');
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) for (let c = cfg.k - (cnt[i * n + k] || 0); c > 0; c--) { const a = (homes[i * n + k] || 0) <= (homes[k * n + i] || 0) ? [i, k] : [k, i]; homes[a[0] * n + a[1]] = (homes[a[0] * n + a[1]] || 0) + 1; rem.push(a); }
  const rn = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  // Letzte Gruppe nimmt den Rest auf, falls die Liga eine andere Größe hat.
  const split = cfg.split && [...cfg.split.slice(0, -1), n - cfg.split.slice(0, -1).reduce((a, b) => a + b, 0)];
  if (split && split.at(-1) < 2) throw new Error('Modus unklar');
  const reserve = D.tab.map(t => RES.test(nz(t.n).trim())), upc = new Array(n).fill(0);
  // K.-o.-Duell auf neutralem Platz, bei Hin- und Rückspiel setzt sich der Stärkere etwas öfter durch.
  const ko = (a, b, legs) => { const q = 1 / (1 + Math.exp(-(rr[a] - rr[b]) * (legs === 2 ? 1.3 : 1))), x = legs === 2 ? .15 : .26; return Math.random() < (1 - x) * q + x / 2 ? a : b; };
  const RK = new Int8Array(NS * n), pc = D.tab.map(() => new Array(n).fill(0));
  let P, G, rr;
  const play = (i, k, o) => {
    let a, x, d;
    if (o && o.every(q => q > 1)) { const z = 1 / o[0] + 1 / o[1] + 1 / o[2]; a = 1 / o[0] / z; x = 1 / o[1] / z; d = Math.log(o[2] / o[0]); }
    else { d = F.h + rr[i] - rr[k]; x = Math.min(.34, Math.max(cfg.xmin ?? .12, F.b0 + F.b1 * Math.abs(d))); a = (1 - x) / (1 + Math.exp(-d)); }
    const u = Math.random();
    if (u >= a && u < a + x) { P[i]++; P[k]++; return; }
    const mg = 1 + Math.floor(Math.abs(rn()) * 1.2 + Math.abs(d) * .6);
    if (u < a) { P[i] += cfg.sieg || 3; G[i] += mg; G[k] -= mg; } else { P[k] += cfg.sieg || 3; G[k] += mg; G[i] -= mg; }
  };
  const rank = g => { const z = new Map(g.map(t => [t, Math.random()])); return g.sort((a, b) => P[b] - P[a] || G[b] - G[a] || z.get(a) - z.get(b)); };
  const every = D.tab.map((_, i) => i);
  for (let s = 0; s < NS; s++) {
    rr = F.r.map(v => v + rn() * .15); P = P0.slice(); G = G0.slice();
    for (const f of rem) play(f[0], f[1], f[2]);
    let ord = rank(every.slice());
    if (cfg.split) {
      if (cfg.half) for (const t of ord) P[t] = Math.ceil(P[t] / 2);
      const out = []; let at = 0;
      split.forEach((size, gi) => {
        const g = ord.slice(at, at += size);
        for (let x = 0; x < g.length; x++) for (let y = x + 1; y < g.length; y++) {
          if (cfg.rr[gi] === 2) { play(g[x], g[y]); play(g[y], g[x]); } else Math.random() < .5 ? play(g[x], g[y]) : play(g[y], g[x]);
        }
        out.push(...rank(g));
      });
      ord = out;
    }
    ord.forEach((t, p) => { pc[t][p]++; RK[s * n + t] = p; });
    if (cfg.up) {
      const e = ord.filter(t => !reserve[t]), d = cfg.up; let w = -1;
      for (let x = 0; x < d; x++) upc[e[x]]++;
      if (cfg.po === 'rel') w = e[d];
      else if (cfg.po === 3) w = ko(e[d], ko(e[d + 1], e[d + 2], 1), 1);
      else if (cfg.po === 4) w = ko(ko(e[d], e[d + 3], 2), ko(e[d + 1], e[d + 2], 2), 1);
      else if (cfg.po === 6) w = ko(ko(e[d], ko(e[d + 3], e[d + 4], 1), 2), ko(e[d + 1], ko(e[d + 2], e[d + 5], 1), 2), 1);
      if (w >= 0 && Math.random() < (cfg.poP ?? 1)) upc[w]++;
    }
  }
  return { n, NS, RK, up: upc.map(v => v / NS), pc: pc.map(a => a.map(v => v / NS)) };
}

/* ---------- Märkte bewerten ---------- */

// Nur Bezeichnungen, die es bei den Anbietern wirklich gibt. Alles andere wird nicht geraten, sondern steht im Prüfbericht.
export function art(title) {
  const t = nz(title).replace(/\s+/g, ' ').replace(/ ?- ?inkl\.? playoffs$/, '').trim(); let m;
  if (/^(sieger|gewinner|gesamtsieger|meister)$/.test(t)) return { k: 'win' };
  if ((m = t.match(/^top (\d+)( platzierung)?$/))) return { k: 'top', n: +m[1] };
  if (/^h2h .+ - .+$/.test(t)) return { k: 'h2h' };
  if (/^(klassenerhalt|den abstieg verhindern)$/.test(t)) return { k: 'stay' };
  if (/^(abstieg|absteiger)$/.test(t)) return { k: 'rel' };
  if (/^(aufstieg|aufsteiger)$/.test(t)) return { k: 'up' };
  if (/^welche mannschaft belegt den letzten tabellenplatz\??$/.test(t)) return { k: 'last' };
  return null;
}
const NAME = { win: 'Meister', stay: 'Klassenerhalt', rel: 'Abstieg', last: 'Letzter', up: 'Aufstieg' };

function chance(kind, i, S, cfg) {
  const p = S.pc[i], sum = (a, b) => p.slice(a, b).reduce((x, y) => x + y, 0), n = S.n;
  if (kind.k === 'win') return p[0];
  if (kind.k === 'top') return kind.n > 1 && kind.n < n ? sum(0, kind.n) : null;
  if (kind.k === 'last') return cfg.split ? null : p[n - 1];
  if (kind.k === 'rel' || kind.k === 'stay') {
    if (!cfg.rel) return null;
    const r = sum(n - cfg.rel, n) + (cfg.relStay ? p[n - cfg.rel - 1] * (1 - cfg.relStay) : 0);
    return kind.k === 'rel' ? r : 1 - r;
  }
  if (kind.k === 'up') return cfg.up ? S.up[i] : null;
  return null;
}

// markets: [{ a: Anbieter, ev, t, h2h, many, s: [[Name, Quote, Zeile]] }]
export function bewerten(cfg, D, S, markets, note) {
  const best = new Map(), T = D.tab;
  const add = (t, a, q, p) => {
    if (!(p > 0)) return;
    const net = a === 'Betano' ? q * BETANO_NETTO : q, ev = p * net - 1, o = best.get(t);
    if (!o || ev > o.ev) best.set(t, { t, l: cfg.name, a, q, p, ev });
  };
  for (const m of markets) {
    const text = `${m.ev} ${m.t}`, kind = CUP.test(nz(m.ev)) ? null : art(m.t);
    if (!kind) { note('unbekannt', m); continue; }
    if (m.many) { note('spalten', m); continue; }
    if (m.s.some(s => /^(ja|nein)$/i.test(s[0]))) {
      for (const [n, q, row] of m.s) {
        if (!/^(ja|nein)$/i.test(n) || kind.k === 'h2h') continue;
        let i = row && !/^(ja|nein)$/i.test(row) ? teamIdx(row, T) : -1; if (i < 0) i = teamIdx(text, T, true);
        const p = i < 0 ? null : chance(kind, i, S, cfg); if (p == null) continue;
        const ja = /^ja$/i.test(n);
        add(`${T[i].n} ${ja ? '' : kind.k === 'rel' ? '' : 'nicht '}${ja || kind.k !== 'rel' ? kind.k === 'top' ? 'Top ' + kind.n : NAME[kind.k] : 'Klassenerhalt'}`, m.a, q, ja ? p : 1 - p);
      }
      continue;
    }
    const hits = m.s.map(([n, q]) => ({ i: teamIdx(n, T), q, n })), known = hits.filter(h => h.i >= 0);
    const lost = hits.filter(h => h.i < 0 && !/^(ein )?ander|feld/i.test(h.n)).map(h => h.n); if (lost.length) note('teams', { a: cfg.name, ev: '', t: lost.join(', '), s: [] });
    const twice = new Set(known.filter((h, x) => known.some((g, y) => x !== y && g.i === h.i)).map(h => h.i));
    if (kind.k === 'h2h') {
      if (hits.length !== 2 || known.length !== 2 || twice.size) { note('namen', m); continue; }
      const [a, b] = known; let w = 0;
      for (let s = 0; s < S.NS; s++) if (S.RK[s * S.n + a.i] < S.RK[s * S.n + b.i]) w++;
      add(`${T[a.i].n} vor ${T[b.i].n}`, m.a, a.q, w / S.NS); add(`${T[b.i].n} vor ${T[a.i].n}`, m.a, b.q, 1 - w / S.NS);
      continue;
    }
    if (hits.length > 2 && known.length < hits.length * .6) { note('namen', m); continue; }
    // Zu viele Plätze für so hohe Quoten heißt: Der Markt bedeutet etwas anderes, als der Titel vermuten lässt.
    const want = { win: 1, top: kind.n, rel: cfg.rel, stay: S.n - (cfg.rel || 0), up: cfg.up, last: 1 }[kind.k];
    // Favoriten fehlen oft, weil sie praktisch sicher sind. Sie zählen hier als belegte Plätze.
    const free = (want || 0) - (S.n - hits.length);
    if (hits.length >= S.n * .8 && free > 0 && hits.reduce((s, h) => s + 1 / h.q, 0) < free * .8) { note('quotensumme', m); continue; }
    for (const h of known) { if (twice.has(h.i)) continue; const p = chance(kind, h.i, S, cfg); if (p != null) add(`${T[h.i].n} ${kind.k === 'top' ? 'Top ' + kind.n : NAME[kind.k]}`, m.a, h.q, p); }
  }
  return [...best.values()].map(b => ({ ...b, r: D.nobs < 100 || b.ev > .6 || b.p < .03 ? 1 : 0 }));
}
// Gehört der Markt überhaupt zu dieser Liga? Nötig bei gleichen Namen wie „Bundesliga“ in Deutschland und Österreich.
export const passtZu = (m, tab) => { const s = m.s.filter(x => !/^(ja|nein|andere|feld)/i.test(x[0])); return s.length ? s.filter(x => teamIdx(x[0], tab) >= 0).length >= s.length * .6 : teamIdx(`${m.ev} ${m.t}`, tab, true) >= 0; };
