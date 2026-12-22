// Macht aus dem erkannten Text eines Wettscheins ausgefüllte Wetten. Ergebnis ist immer nur ein Vorschlag zum Prüfen.
window.readSlip = function (text) {
  const money = s => { s = s.replace(/\s/g, ''); return parseFloat(/[.,]\d{1,2}$/.test(s) ? s.replace(/[.,](?=.*[.,])/g, '').replace(',', '.') : s.replace(/[.,]/g, '')); };
  const M = /(\d{1,3}(?:[. ]\d{3})+(?:,\d{2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|EUR\b)|€\s*(\d{1,3}(?:[. ]\d{3})+(?:,\d{2})?|\d+(?:[.,]\d{1,2})?)/g;
  const STAKE = /einsatz|stake/i, PAY = /gewinn(?!er|t)|auszahlung|r(?:ü|u)ckzahlung|ausgezahlt/i, ODD = /quote/i;
  const lines = text.split('\n').map(l => l.replace(/[|\u2022]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const book = /winamax/i.test(text) ? 'Winamax' : /betano/i.test(text) ? 'Betano' : /merkur/i.test(text) ? 'Merkur' : /bet\s?365/i.test(text) ? 'bet365' : '';
  const moneyIn = l => [...l.matchAll(M)].map(m => money(m[1] || m[2]));
  const oddsIn = l => [...l.replace(M, ' ').matchAll(/(?<![\d.,:])(\d{1,3}[.,]\d{2})(?![\d.,:%]|\s*(?:%|Uhr))/g)].map(m => money(m[1])).filter(q => q > 1);
  const starts = lines.map((l, i) => STAKE.test(l) ? i : -1).filter(i => i >= 0);
  // Ein Schein reicht bis hinter die Zeilen, die nur Beträge, Quoten oder Beschriftungen enthalten.
  const plain = l => PAY.test(l) || ODD.test(l) || !/[a-zäöü]{4,}/i.test(l.replace(M, ''));
  const out = []; let from = 0;
  for (let k = 0; k < starts.length; k++) {
    const at = starts[k]; if (at < from) continue;
    let to = at + 1; while (to < lines.length && !STAKE.test(lines[to]) && plain(lines[to])) to++;
    const seg = lines.slice(from, to); from = to;
    const b = one(seg, at - (to - seg.length)); if (b) out.push(b);
  }
  return { book, bets: out };

  function one(seg, s) {
    let e = 0, pay = 0, q = 0;
    for (let i = s; i < seg.length; i++) {
      const lab = [...seg[i].matchAll(/(gesamt)?einsatz|stake|(?:gesamt)?quote|gewinn(?!er|t)|auszahlung|r(?:ü|u)ckzahlung|ausgezahlt/gi)].map(m => STAKE.test(m[0]) ? 'e' : ODD.test(m[0]) ? 'q' : 'p');
      const own = moneyIn(seg[i]).length + oddsIn(seg[i]).length, src = own ? seg[i] : seg[i + 1] || '';
      const mo = moneyIn(src), od = oddsIn(src); let n = 0;
      for (const x of lab) x === 'q' ? q ||= od[0] || 0 : x === 'e' ? e ||= mo[n++] || 0 : pay ||= mo[n++] || 0;
    }
    if (!q) { const l = seg.findLast(l => /quote/i.test(l) && oddsIn(l).length); if (l) q = oddsIn(l)[0]; }
    const all = seg.flatMap(oddsIn), fit = (x, f = 1) => e && pay && Math.abs(x * e * f / pay - 1) < .015;
    if (!q) q = all.find(x => fit(x) || fit(x, .947)) || all[0] || 0;
    const sure = !!(q && e && (fit(q) || fit(q, .947)));
    const T = seg.join('\n');
    const st = /storn|erstattet|annulliert|\bvoid\b/i.test(T) ? 'storno' : /verloren|nicht gewonnen/i.test(T) ? 'verloren' : /\bgewonnen\b|ausgezahlt/i.test(T) ? 'gewonnen' : 'offen';
    const noise = /^(winamax|betano|merkur|bet ?365)|einsatz|quote|gewinn|auszahl|r(ü|u)ckzahl|verloren|storn|erstattet|^offen|einzelwette|kombi|wettschein|wett-?id|cash ?out|teilen|heute|morgen|gestern|\d{1,2}[:.]\d{2}.*uhr|^(mo|di|mi|do|fr|sa|so)\b\.?,?\s*\d|^\d{1,2}\.\d{1,2}\./i;
    const words = seg.map(l => l.replace(M, ' ').replace(/(?<![\d.,])\d{1,3}[.,]\d{2}(?![\d.,])/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '').replace(/\s+/g, ' ').trim()).filter(l => /\p{L}{3}/u.test(l) && !noise.test(l));
    const pair = /\p{L}.*(\s[-–—]\s|\svs?\.?\s).*\p{L}/u, club = /\b(FC|SC|SV|VfB|VfL|TSG|TSV|FSV|RB|AC|AS|Bayern|Borussia|Bayer|Real|Inter|United|City|Union|Hertha|Eintracht|Werder|Paris|Sporting|Benfica)\b|\d{2}\b/i;
    const pairs = words.filter(l => pair.test(l)), isX = /duell/i.test(T) || /unentschieden|(^|[\s:])X($|\s)/m.test(T) && pairs.length > 1, isS = !isX && /torsch|trifft|erzielt/i.test(T);
    let art = 'lang', t = '', n = '';
    const clean = l => l.replace(/\(?\s*(torsch(ü|u)tzen-?duell|torsch(ü|u)tze( jederzeit)?|jederzeit|trifft( im spiel)?|erzielt ein tor|unentschieden|duell)\s*\)?/gi, ' ').replace(/(^|[\s:])X$/, '').replace(/\s+/g, ' ').replace(/^[\s:–-]+|[\s:–-]+$/g, '');
    if (isX) { art = 'x'; const P = pairs.map(clean).filter(l => pair.test(l)); const g = P.find(l => club.test(l)) || (P.length > 1 ? P[0] : ''); t = g || ''; n = 'X ' + (P.find(l => l !== g) || ''); }
    else if (isS) { art = 'duell'; t = pairs.map(clean)[0] || ''; n = words.filter(l => !pair.test(l)).map(clean).find(l => /\p{L}{3}/u.test(l) && !/bundesliga|liga|fu(ß|ss)ball|league|serie/i.test(l)) || ''; }
    else t = [...new Set(words.map(l => l.trim()))].slice(0, 3).join(' · ');
    const d = T.match(/\b(\d{1,2})\.(\d{1,2})\.(20\d{2}|\d{2})\b/);
    let at = Date.now(); if (d) { const x = new Date(+d[3] % 100 + 2000, d[2] - 1, +d[1], 12).getTime(); if (x < at + 864e5) at = x; }
    return e || q ? { art, t, at, sure, leg: { n: n.trim(), q, e, st, ...(st === 'gewonnen' && sure ? { r: pay } : {}) } } : null;
  }
};
