// Diese Funktionen laufen im Tab der jeweiligen Seite und müssen in sich abgeschlossen sein.
// Rückgabe { stop: 403 } heißt: Die Seite lehnt ab, der Scanner hört auf.

export async function winamax(ids, hours) {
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
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const s = parse(await r.text());
    if (!s) throw new Error('Winamax-Seite nicht lesbar');
    return s;
  };
  try {
    if (!ids) {
      const s = await get('/sportwetten/sports/1'), now = Date.now() / 1000;
      return { ids: Object.values(s.matches).filter(m => m.sportId == 1 && m.status == 'PREMATCH' && m.moreBets >= 40 &&
        m.matchStart > now + 600 && m.matchStart < now + hours * 3600).map(m => m.matchId) };
    }
    const games = [];
    let errors = 0;
    await Promise.all(ids.map(async id => {
      try {
        const s = await get('/sportwetten/match/' + id), m = s.matches[id];
        if (!m || m.status && m.status != 'PREMATCH') return;
        const g = { id, t: String(m.title || '').trim(), ts: m.matchStart, sc: {}, du: [] };
        for (const b of Object.values(s.bets)) {
          if (b.matchId && b.matchId != id) continue;
          if (b.betTitle == 'Torschütze') {
            for (const x of b.outcomes) if (s.outcomes[x] && s.odds[x]) g.sc[s.outcomes[x].label] = s.odds[x];
          } else if (/^Spieler gegen Spieler \(Torsch/.test(b.betTitle)) {
            const o = b.outcomes.map(x => [(s.outcomes[x] || {}).label, s.odds[x]]);
            if (o.length == 3 && o.every(e => e[0] && e[1])) g.du.push(o);
          }
        }
        games.push(g);
      } catch (e) { if (e.stop) throw e; errors++; }
    }));
    return { games, errors };
  } catch (e) { return e.stop ? { stop: e.stop } : { error: String(e.message || e) }; }
}

export async function betano(leagues, urls, hours) {
  const get = async u => {
    const r = await fetch('/api' + u, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (r.status === 403 || r.status === 429) throw { stop: r.status };
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  const walk = (o, f) => { if (o && typeof o === 'object') { f(o); for (const k in o) walk(o[k], f); } };
  const events = {}, odds = {};
  let errors = 0;
  try {
    await Promise.all((leagues || []).map(async l => {
      try {
        walk(await get(`/sport/fussball/${l}/?req=la,s,stnf,c,mb`), o => {
          if (typeof o.url === 'string' && o.url.startsWith('/quoten/') && o.startTime > Date.now() && o.startTime < Date.now() + hours * 36e5)
            events[o.url] = { u: o.url, n: o.name, ts: o.startTime };
        });
      } catch (e) { if (e.stop) throw e; errors++; }
    }));
    await Promise.all((urls || []).map(async u => {
      try {
        const m = {};
        walk(await get(u + '?req=la,s,stnf,c,mb'), o => {
          if (o.name !== 'Torschütze' || !o.tableLayout || !o.tableLayout.rows) return;
          for (const r of o.tableLayout.rows) {
            const s = ((r.groupSelections || [])[0] || {}).selections || [];
            // Spalte 0 ist "trifft irgendwann". Andere Spalten nie nehmen, deren Quoten sind höher.
            const c = s.some(x => x.columnIndex != null) ? s.find(x => x.columnIndex == 0) : s[0];
            if (c && c.price > 1) m[r.title] = c.price;
          }
        });
        odds[u] = m;
      } catch (e) { if (e.stop) throw e; errors++; }
    }));
    return { events: Object.values(events), odds, errors };
  } catch (e) { return e.stop ? { stop: e.stop } : { error: String(e.message || e) }; }
}

export const LEAGUES = ['deutschland/bundesliga/216', 'deutschland/2-bundesliga/217', 'england/premier-league/1', 'england/championship/2',
  'spanien/laliga/5', 'italien/serie-a/1635', 'italien/serie-b/10210', 'frankreich/ligue-1/215', 'frankreich/ligue-2/10467',
  'turkei/super-lig/17093', 'portugal/primeira-liga/17083', 'niederlande/eredivisie/17067', 'osterreich/bundesliga/16823',
  'mexiko/liga-mx/17264', 'schottland/premiership/1647', 'belgien/1a-pro-league/16849', 'saudi-arabien/professional-league/17766',
  'spanien/segunda-division/10000', 'wettbewerbe/conference-league/189602', 'uefa-vereine/champions-league-d/197335',
  'polen/ekstraklasa/17361', 'griechenland/super-league-1/1636', 'italien/coppa-italia/10815', 'england/efl-cup/10215',
  'spanien/copa-del-rey/10067', 'deutschland/dfb-pokal/10486', 'england/fa-cup/218'];
