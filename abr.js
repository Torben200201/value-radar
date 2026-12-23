// Automatische Abrechnung von Torschützen-Duellen. Holt nur Spielpläne und Spielberichte, schickt nie Wetten weg.
// Abgerechnet wird nur, was eindeutig ist. Alles andere wird mit Vorschlag und Grund zur Frage.
window.Abr = (() => {
  const API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/', TAG = 864e5;
  const nz = s => String(s).toLowerCase().replace(/ß/g, 'ss').replace(/[øö]/g, 'o').replace(/ü/g, 'u').replace(/ä/g, 'a').replace(/ł/g, 'l').replace(/ı/g, 'i').replace(/[đð]/g, 'd').replace(/æ/g, 'ae').replace(/þ/g, 'th').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’`.]/g, m => m === '.' ? '. ' : '').replace(/[^a-z0-9.]+/g, ' ').trim();
  const tok = s => nz(s).split(' ').filter(Boolean);
  // Ein Buchstabe Unterschied, für verschiedene Schreibweisen
  const fast = (a, b) => { if (a === b) return true; if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (a[i] === b[i] && i < a.length) i++; const x = a.length >= b.length ? a.slice(i + 1) : a.slice(i), y = b.length >= a.length ? b.slice(i + 1) : b.slice(i); return x === y; };

  /* Vereine */
  const DE = { koln: 'cologne', munchen: 'munich', bayern: 'bayern munich', bremen: 'werder bremen', bvb: 'borussia dortmund', hsv: 'hamburg sv', hamburg: 'hamburg sv', mailand: 'milan', inter: 'internazionale', 'inter mailand': 'internazionale', milan: 'ac milan', 'ac mailand': 'ac milan', rom: 'as roma', neapel: 'napoli', genua: 'genoa', turin: 'torino', florenz: 'fiorentina', venedig: 'venezia', bologna: 'bologna', nizza: 'nice', strassburg: 'strasbourg', marseille: 'marseille', lissabon: 'sporting cp', 'sporting lissabon': 'sporting cp', 'benfica lissabon': 'benfica', psg: 'paris saint germain', atletico: 'atletico madrid', real: 'real madrid', betis: 'real betis', sevilla: 'sevilla', 'athletic bilbao': 'athletic club', bilbao: 'athletic club', brugge: 'club brugge', gent: 'kaa gent', piraus: 'olympiacos', olympiakos: 'olympiacos', saloniki: 'paok', kopenhagen: 'f c kobenhavn', prag: 'praha', 'slavia prag': 'slavia prague', slavia: 'slavia prague', 'sparta prag': 'sparta prague', belgrad: 'belgrade', 'roter stern belgrad': 'red star belgrade', bukarest: 'bucharest', sofia: 'sofia', warschau: 'warsaw', legia: 'legia warsaw', union: '1 fc union berlin', hertha: 'hertha berlin', mainz: 'mainz', frankfurt: 'eintracht frankfurt', leverkusen: 'bayer leverkusen', gladbach: 'borussia monchengladbach', palace: 'crystal palace', 'man united': 'manchester united', 'man city': 'manchester city', wolves: 'wolverhampton wanderers', nottingham: 'nottingham forest', plzen: 'viktoria plzen', pilsen: 'viktoria plzen', osterreich: 'austria', schweiz: 'switzerland', deutschland: 'germany', frankreich: 'france', spanien: 'spain', italien: 'italy', irland: 'republic of ireland', norwegen: 'norway', schweden: 'sweden', danemark: 'denmark', belgien: 'belgium', niederlande: 'netherlands', polen: 'poland', kroatien: 'croatia', slowenien: 'slovenia', slowakei: 'slovakia', tschechien: 'czechia', ungarn: 'hungary', rumanien: 'romania', bulgarien: 'bulgaria', griechenland: 'greece', turkei: 'turkiye', estland: 'estonia', lettland: 'latvia', litauen: 'lithuania', finnland: 'finland', island: 'iceland', schottland: 'scotland', nordirland: 'northern ireland', serbien: 'serbia', montenegro: 'montenegro', albanien: 'albania', aserbaidschan: 'azerbaijan', armenien: 'armenia', georgien: 'georgia', zypern: 'cyprus', brasilien: 'brazil', argentinien: 'argentina', kolumbien: 'colombia', marokko: 'morocco' };
  const LEER = new Set('fc cf sc sv ac as us ss ssc sk fk bk if afc cd ud rc rcd vfb vfl tsg tsv fsv sd ca cp kv kaa krc ogc osc de del la le the 1 04 05 07 09 96 98 1846 1899 1900 1909 1913 club calcio'.split(' '));
  const kern = s => { const t = tok(String(s).replace(/\./g, ' ')); const k = t.filter(x => !LEER.has(x)); return k.length ? k : t; };
  function verein(a, b) { // 0 bis 1
    const x = nz(a).replace(/\./g, '').trim(), A = [kern(a)], B = kern(b); if (DE[x]) A.push(kern(DE[x])); const k = kern(a).join(' '); if (DE[k]) A.push(kern(DE[k]));
    A.push(kern(a).flatMap(w => DE[w] ? kern(DE[w]) : [w]));
    return Math.max(...A.map(q => { const h = q.filter(w => B.some(v => fast(w, v) || w.length > 3 && v.startsWith(w) || v.length > 3 && w.startsWith(v))).length; return h ? h / q.length * .7 + h / Math.max(B.length, h) * .3 : 0; }));
  }

  /* Spieler: sicher nur bei genau einem Treffer im Aufgebot beider Teams */
  function finde(name, P) {
    const q = tok(name); if (!q.length) return { n: 0 };
    const passt = (p, f) => { const t = tok(p.n); let i = 0; return q.every(w => { const kurz = w.endsWith('.'), v = kurz ? w.slice(0, -1) : w; const j = t.findIndex((x, k) => k >= i && (kurz ? x.startsWith(v) : f(x, v))); if (j < 0) return false; i = j + 1; return true; }); };
    let h = P.filter(p => passt(p, (a, b) => a === b)); if (h.length > 1) { const g = h.filter(p => tok(p.n).join(' ') === q.join(' ')); if (g.length === 1) h = g; }
    // Mehrere Treffer: Wer so mit Nachnamen heißt, wenn die anderen gar nicht gespielt haben.
    if (h.length > 1) { const da = h.filter(p => p.start || p.rein), l = q[q.length - 1]; if (da.length === 1 && tok(da[0].n).pop() === l) h = da; }
    if (h.length === 1) return { p: h[0], n: 1, sicher: true }; if (h.length > 1) return { n: h.length };
    h = P.filter(p => passt(p, fast)); if (h.length === 1) return { p: h[0], n: 1 };
    const l = q[q.length - 1]; if (q.length > 1 && l.length > 3) { h = P.filter(p => tok(p.n).some(x => fast(x, l))); if (h.length === 1) return { p: h[0], n: 1 }; }
    return { n: h.length };
  }

  /* Spielbericht lesen */
  function bericht(j) {
    const c = j?.header?.competitions?.[0]; if (!c) return null;
    const st = c.status?.type || {}, P = (j.rosters || []).flatMap(t => (t.roster || []).map(p => ({ id: String(p.athlete.id), n: p.athlete.displayName, voll: p.athlete.fullName, team: t.team.id, start: !!p.starter, rein: !!(p.subbedIn?.didSub ?? p.subbedIn), raus: !!(p.subbedOut?.didSub ?? p.subbedOut), stat: p.stats?.find(s => s.name === 'totalGoals')?.value })));
    const E = j.keyEvents || [], tore = E.filter(k => k.scoringPlay && !k.shootout && k.period?.number <= 2), T = {}; let ohne = 0;
    for (const k of tore) { if (/own/i.test(k.type?.type + k.type?.text)) continue; const a = k.participants?.[0]?.athlete?.id; if (a) T[a] = (T[a] || 0) + 1; else ohne++; }
    const summe = c.competitors.reduce((s, x) => s + (+x.score || 0), 0), alle = E.filter(k => k.scoringPlay && !k.shootout).length;
    const wechsel = {}, raus = {}; for (const k of E) if (/substitution/i.test(k.type?.type || k.type?.text || '')) { const [r, a] = k.participants || []; if (r?.athlete && a?.athlete) { wechsel[a.athlete.id] = String(r.athlete.id); raus[a.athlete.id] = k.period?.number === 1 ? 1 : 2; } }
    for (const p of P) { p.tore = T[p.id] || 0; p.frueh = p.raus && raus[p.id] !== 2; }
    return { fertig: !!st.completed, status: st.name || '', P, wechsel, name: c.competitors.map(x => x.team.displayName).join(' – '), stand: [...c.competitors].sort((a, b) => a.homeAway === 'home' ? -1 : 1).map(x => x.score).join(':'),
      heil: !ohne && alle === summe && P.every(p => p.stat == null || p.stat === E.filter(k => k.scoringPlay && !k.shootout && !/own/i.test(k.type?.type + k.type?.text) && String(k.participants?.[0]?.athlete?.id) === p.id).length), verl: E.some(k => k.period?.number > 2) || /AET|PEN|EXTRA/.test(st.name || '') };
  }

  /* Eine Teilwette. Ergebnis: { st, sicher, grund } */
  const de = s => ({ gewonnen: 'gewonnen', verloren: 'verloren', storno: 'erstattet' })[s];
  const zahl = p => `${p.n} ${p.tore} ${p.tore === 1 ? 'Tor' : 'Tore'}`;
  function teil(leg, B) {
    const roh = leg.n.trim(), frage = (grund, st) => ({ st, sicher: false, grund });
    const X = roh.match(/^X\s+(.+)$/);
    if (X) {
      const g = B.P.length ? paar(X[1], B.P) : null; if (!B.P.length) return frage('Für dieses Spiel gibt es keine Aufstellung.');
      if (!g) return frage(`Ich konnte „${X[1]}“ nicht beiden Spielern sicher zuordnen.`);
      const [a, b] = g.map(x => x.p), st = a.tore === b.tore ? 'gewonnen' : 'verloren', w = [a, b].filter(p => !p.start && !p.rein), bank = [a, b].filter(p => !p.start && p.rein), frueh = [a, b].filter(p => p.frueh);
      const grund = `${zahl(a)}, ${zahl(b)}`;
      if (w.length) return frage(`${w.map(p => p.n).join(' und ')} hat nicht gespielt. Vermutlich erstattet.`, 'storno');
      if (bank.length) return frage(`${bank.map(p => p.n).join(' und ')} kam erst von der Bank. Bisher wurde das bei dir erstattet. ${grund}.`, 'storno');
      if (frueh.length) return frage(`${frueh.map(p => p.n).join(' und ')} ging schon in der ersten Halbzeit raus. Bisher wurde das bei dir erstattet. ${grund}.`, 'storno');
      if (!g.every(x => x.sicher)) return frage(`Die Namen sind nicht genau gleich geschrieben. ${grund}.`, st);
      return pruef(B, st, grund);
    }
    const n = roh.replace(/\(.*?\)/g, ' ').replace(/(Einw\.?\+?|→|->).*$/, '').replace(/\bKombi\b.*$/, '').trim(), be = roh.match(/(?:→|->)\s*(.+?)\)?$/)?.[1];
    if (/kombi|×|void|unter|über|\//i.test(roh)) { const f = finde(n, B.P); return frage(`Da steckt eine zweite Wette mit drin. Die kann ich nicht prüfen.${f.p ? ` ${zahl(f.p)}.` : ''}`, f.p && !f.p.tore && (f.p.start || f.p.rein) ? 'verloren' : undefined); }
    if (!B.P.length) return frage('Für dieses Spiel gibt es keine Aufstellung.');
    const f = finde(n, B.P); if (!f.p) return frage(f.n > 1 ? `„${n}“ passt auf mehrere Spieler.` : `„${n}“ steht nicht im Aufgebot. Vielleicht erstattet.`, f.n ? undefined : 'storno');
    const p = f.p, grund = zahl(p), st = p.tore ? 'gewonnen' : 'verloren';
    if (!p.start && !p.rein) return frage(`${p.n} hat nicht gespielt. Vermutlich erstattet.`, 'storno');
    if (!f.sicher) return frage(`Der Name ist nicht genau gleich geschrieben. ${grund}.`, st);
    if (!p.tore && !p.start) return frage(`${p.n} kam erst von der Bank und traf nicht. Je nach Regel wird erstattet.`, 'verloren');
    if (!p.tore && p.frueh) return frage(`${p.n} ging schon in der ersten Halbzeit raus und traf nicht. Je nach Regel wird erstattet.`, 'verloren');
    if (!p.tore && p.raus) { // Einwechslung+: Das Tor des Ersatzmanns kann zählen
      const kette = []; for (let e = p; e = B.P.find(q => q.id === B.wechsel[e.id]);) { if (kette.includes(e)) break; kette.push(e); }
      if (!kette.length) return frage(`${p.n} traf nicht und wurde ausgewechselt. Den Ersatzmann finde ich nicht.`, 'verloren');
      const t = kette.find(e => e.tore); if (t) return frage(`${p.n} traf nicht, aber sein Ersatzmann ${t.n} traf. Zählt das bei dieser Wette?`);
      const z = kette[kette.length - 1]; if (z.raus) return frage(`${p.n} traf nicht. Auch Ersatzmann ${z.n} wurde ausgewechselt, dessen Nachfolger finde ich nicht.`, 'verloren');
      return pruef(B, st, `${grund}, Ersatzmann ${kette[0].n} auch nicht`);
    }
    return pruef(B, st, grund);
  }
  function pruef(B, st, grund) {
    if (B.verl) return { st, sicher: false, grund: `${grund} in 90 Minuten. Das Spiel ging in die Verlängerung.` };
    if (!B.heil) return { st, sicher: false, grund: `${grund}. Die Torliste im Spielbericht ist widersprüchlich.` };
    return { st, sicher: true, grund };
  }
  // „A – B“ teilen, auch wenn ein Name selbst einen Bindestrich hat
  function paar(s, P) {
    const T = s.split(/\s+[-–—]\s+/).length === 2 ? [s.split(/\s+[-–—]\s+/)] : [...s.matchAll(/[-–—]/g)].map(m => [s.slice(0, m.index), s.slice(m.index + 1)]);
    const ok = T.map(([a, b]) => [finde(a, P), finde(b, P)]).filter(([a, b]) => a.p && b.p && a.p.id !== b.p.id); if (!ok.length) return null;
    const k = new Set(ok.map(o => o.map(x => x.p.id).join())); return k.size === 1 ? ok.sort((a, b) => (b[0].sicher + b[1].sicher || 0) - (a[0].sicher + a[1].sicher || 0))[0] : null;
  }

  /* Spiel finden und ganze Wette prüfen */
  const ymd = z => new Date(z).toISOString().slice(0, 10).replace(/-/g, '');
  async function rechne(x, hole, jetzt = Date.now()) {
    const d0 = new Date(x.at); d0.setHours(0, 0, 0, 0); const von = +d0 - TAG, bis = von + 4 * TAG;
    const spiel = x.t.replace(/\(.*?\)/g, ' ').replace(/\d+:\d+/g, ' ').trim(), S = spiel.split(/\s*[–—]\s*|\s+-\s+/).filter(Boolean);
    const tage = []; for (let z = von - TAG / 2; z < Math.min(bis, jetzt) + TAG / 2; z += TAG / 2) if (!tage.includes(ymd(z))) tage.push(ymd(z));
    const L = await Promise.all(tage.map(t => hole(`${API}scoreboard?dates=${t}&limit=500`))); if (L.some(j => !j)) return { netz: true };
    const E = [...new Map(L.flatMap(j => j.events || []).map(e => [e.id, e])).values()].map(e => { const c = e.competitions[0], h = c.competitors.find(y => y.homeAway === 'home'), a = c.competitors.find(y => y.homeAway === 'away'); return { id: e.id, z: +new Date(e.date), h: h?.team.displayName || '', a: a?.team.displayName || '', st: c.status?.type || e.status?.type || {} }; }).filter(e => e.z >= von && e.z <= bis);
    const alt = jetzt - +d0 > 2.5 * TAG, warte = { warte: true }, alle = (grund, st) => ({ frage: true, legs: x.legs.map(() => ({ st, sicher: false, grund })) });
    if (S.length !== 2) return alt ? alle('Das Spiel steht nicht in der Wette.') : warte;
    const W = E.map(e => { const p = [verein(S[0], e.h), verein(S[1], e.a)], q = [verein(S[0], e.a), verein(S[1], e.h)], m = p[0] + p[1] >= q[0] + q[1] ? p : q; return { ...e, beide: Math.min(...m), s: m[0] + m[1], eins: Math.max(...m) }; }).filter(e => e.eins >= .65).sort((a, b) => (b.beide >= .5) - (a.beide >= .5) || b.s - a.s).slice(0, 5);
    if (!W.length) return alt ? alle('Dieses Spiel finde ich nicht, zum Beispiel weil die Liga fehlt.') : warte;
    const nah = W.filter(e => e.beide >= .5), K = nah.length ? nah : W;
    if (nah.length === 1 && !nah[0].st.completed) { if (/POSTPONED|CANCEL|ABANDON|SUSPEND/.test(nah[0].st.name || '')) return alle('Das Spiel wurde verlegt oder abgebrochen.', 'storno'); return jetzt - nah[0].z > 6 * 36e5 && alt ? alle('Das Spiel hat noch kein Endergebnis.') : warte; }
    const R = []; for (const e of K.filter(e => e.st.completed)) { const j = await hole(`${API}summary?event=${e.id}`); if (!j) return { netz: true }; const B = bericht(j); if (B?.fertig) R.push({ e, B, treffer: x.legs.filter(l => namen(l.n, B.P)).length }); }
    R.sort((a, b) => b.treffer - a.treffer);
    const r = R[0]; if (!r || !nah.length && !r.treffer || R[1] && R[1].treffer === r.treffer && r.treffer) return alt ? alle(R.length > 1 ? 'Mehrere Spiele passen zu dieser Wette.' : 'Dieses Spiel finde ich nicht sicher.') : warte;
    const legs = x.legs.map(l => { if (l.st !== 'offen') return null; const g = teil(l, r.B); if (g.sicher && x.legs.some(m => m !== l && nz(m.n) === nz(l.n) && m.a === l.a && m.q === l.q)) return { ...g, sicher: false, grund: `Diese Wette steht doppelt drin. Wurde eine davon erstattet? ${g.grund}.` }; return g.sicher && !(l.q > 1 && l.e > 0) ? { ...g, sicher: false, grund: `Quote oder Einsatz fehlt. ${g.grund}.` } : g; });
    // Passt nur ein Verein zum Namen, müssen die Spieler das Spiel bestätigen.
    if (!nah.length && !legs.some(l => l?.sicher)) for (const l of legs) if (l) l.sicher = false;
    return { spiel: `${r.e.h} – ${r.e.a} ${r.B.stand}`, z: r.e.z, legs, frage: legs.some(l => l && !l.sicher) };
  }
  const namen = (n, P) => { const X = n.match(/^X\s+(.+)$/); return X ? !!paar(X[1], P) : !!finde(n.replace(/\(.*?\)/g, ' ').replace(/(Einw\.?\+?|→|->|Kombi).*$/, '').trim(), P).p; };
  // X gewonnen heißt gleich viele Tore. Hat der eine getroffen, muss auch die Wette auf den anderen gewonnen sein.
  // Nur bei schlichten Spielerwetten, ohne Kombi oder Einwechslung+. Ergebnis: Stellen mit falschem „verloren“.
  function widerspruch(x) {
    const S = x.legs.map((l, i) => ({ l, i, k: nz(l.n) })), da = n => S.filter(s => s.k === nz(n)), out = new Set();
    for (const { l } of S) { const m = l.st === 'gewonnen' && l.n.match(/^X\s+(.+)$/), T = m && m[1].split(/\s*[–—]\s*|\s+-\s+/); if (!T || T.length !== 2) continue;
      for (const [a, b] of [T, [T[1], T[0]]]) if (da(a).some(s => s.l.st === 'gewonnen')) for (const s of da(b)) if (s.l.st === 'verloren') out.add(s.i); }
    return [...out];
  }
  return { widerspruch, rechne, bericht, finde, verein, teil, de };
})();
