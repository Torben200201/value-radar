// Kleine Schritte, die nacheinander im Merkur-Tab laufen (übernommen aus M8src). Gewartet wird im Hintergrunddienst,
// weil Chrome Wartezeiten in unsichtbaren Tabs stark ausbremst.
export const MERKUR_START = 'https://sports2.merkurbets.de/de/sport/fussball/1/deutschland/54/location';

export const mk = {
  go: function (u) { history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate')); return true; },
  countries: function () {
    const rx = /^(deutschland|england|spanien|italien|turkei|frankreich|portugal|niederlande|osterreich|belgien|danemark|griechenland|kroatien|mexiko|norwegen|polen|saudi-arabien|schottland|schweiz|serbien|slovakei|tschechische-republik|zypern|europa)$/;
    const nz = s => decodeURIComponent(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return [...new Set([...document.querySelectorAll('a')].map(a => a.getAttribute('href'))
      .filter(h => h && /fussball\/1\/[^/]+\/\d+\/location/.test(h)))].filter(h => rx.test(nz(h.split('/')[5] || '')));
  },
  day: function (name) {
    const e = [...document.querySelectorAll('div')].find(x => !x.children.length && x.textContent.trim() === name);
    if (e) e.click();
    return !!e;
  },
  events: function () {
    return [...new Set([...document.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(h => h && /\/de\/event\/1\//.test(h)))];
  },
  open: function () {
    const e = [...document.querySelectorAll('*')].find(x => !x.children.length && x.textContent.trim() === 'Torschützen');
    if (e) e.click();
    return !!e;
  },
  expand: function () { const b = [...document.querySelectorAll('.Market__CollapseOddsBtn')]; b.forEach(x => x.click()); return true; },
  read: function () {
    const h = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Torschütze');
    if (!h) return {};
    let c = h, n = 0;
    while (c && !c.querySelector('.Market__CollapseOddsBtn') && n++ < 8) c = c.parentElement;
    if (!c) c = h.parentElement.parentElement;
    const L = c.innerText.split('\n').map(s => s.trim()).filter(Boolean), sc = {};
    for (let k = 0; k < L.length - 1; k++) {
      if (/^\d+([.,]\d+)?$/.test(L[k]) || !/^\d+[.,]\d+$/.test(L[k + 1])) continue;
      if (!/oder mehr|^Kein/.test(L[k])) sc[L[k]] = parseFloat(L[k + 1].replace(',', '.'));
      k++;
    }
    return sc;
  }
};
