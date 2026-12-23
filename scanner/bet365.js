// Läuft nur, wenn du im Fenster der Erweiterung auf den Knopf klickst, und liest nur die Seite, die du gerade offen hast.
export function readBet365() {
  const L = document.body.innerText.split('\n').map(s => s.trim()), games = {};
  let skipped = 0;
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^(.+) v (.+)$/);
    if (!m || !/\d\d:\d\d$/.test(L[i + 1] || '')) continue;
    const names = [], odds = [];
    let j = i + 2;
    for (; j < L.length && L[j] !== 'Belieb. Zeitpunkt' && j < i + 600; j++)
      if (/[A-Za-zÀ-ž]/.test(L[j]) && L[j] !== 'N/V' && !/^Spieler/.test(L[j]) && L[j] !== 'Kein Torschütze') names.push(L[j]);
    for (j++; j < L.length && L[j] !== 'Erster' && j < i + 1000; j++)
      if (/^\d+[.,]\d+$/.test(L[j])) odds.push(parseFloat(L[j].replace(',', '.')));
    // Passt die Anzahl nicht, wären Quoten den falschen Spielern zugeordnet: Spiel lieber auslassen.
    if (names.length && names.length === odds.length) games[`${m[1]} - ${m[2]}`] = Object.fromEntries(names.map((n, k) => [n, odds[k]]));
    else skipped++;
  }
  return { games, skipped };
}
