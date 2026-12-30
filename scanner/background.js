import { telegram } from './telegram.js';
import { evaluate, findEvent, matchGame, isValue, MIN_K80, spiele, gleiches } from './logic.js';
import { mk, MERKUR_START } from './merkur.js';
import { winamax, betano, oddspedia, LEAGUES } from './collect.js';
import * as LZ from './langzeit.js';
import { zaehle, fasse, ligaVon, kennt, lies } from './wert.js';
import { liesWoche, rechne, zuordnen } from './woche.js';

const HOURS = 72;             // Torschützen-Duelle der nächsten 72 Stunden
const SIEG_H = 72;            // Siegwetten der nächsten 72 Stunden vergleichen
const OPS_MAX = 40;           // höchstens so viele Spiele je Scan bei Oddspedia nachfragen
const OPS_FRESH = 45 * 6e4;   // Quoten von dort höchstens so lange verwenden
const FULL_EVERY = 2 * 36e5;  // alle Spiele nur alle 2 Stunden durchsehen, sonst nur die mit Duellen
const FROM = 9, TO = 23;      // nachts Pause
const MERKUR_MAX = 4 * 6e4;   // höchstens 4 Minuten je Scan bei Merkur, der Rest folgt beim nächsten
const MERKUR_FRESH = 45 * 6e4; // Merkur-Quoten so lange weiterverwenden
const BET365_FRESH = 2 * 36e5; // von dir übernommene bet365-Quoten so lange nutzen
const PACE = 1;               // Wartezeiten bei Merkur (1 = wie im alten Skript)
const LANG_AT = [9, 15];      // Langzeit-Scan zu diesen Stunden
const LANG_EV = .15;          // Langzeitwetten ab 15 % Vorteil melden
const OP_PACE = 1800;         // Pause zwischen je fünf Abfragen bei Oddspedia
const OP_PAUSE = 2 * 6e4;     // Pause, wenn Oddspedia bremst, jedes Mal länger
const RECHECK = 15000;        // Funde nach 15 Sekunden nochmal prüfen

const local = chrome.storage.local;
const de = (n, d = 2) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const wait = ms => new Promise(r => setTimeout(r, ms));
const hm = (t = Date.now()) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const day = ts => new Date(ts * 1000).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const status = (text, extra) => local.set({ status: { text, at: Date.now() }, ...extra });

class Stop extends Error {}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
async function setup() {
  const { on, ver } = await local.get(['on', 'ver']), v = chrome.runtime.getManifest().version;
  // Neue Version: Liga-Nummern neu suchen und den Langzeit-Scan gleich nachholen.
  if (ver !== v) { await local.set({ ver: v, langTry: 0 }); await local.remove('opIds'); if (ver && on) send(`🔧 Scanner aktualisiert: ${ver} → ${v}`, true).catch(() => {}); }
  if (!on) return;
  if (!await chrome.alarms.get('scan')) await chrome.alarms.create('scan', { delayInMinutes: 1, periodInMinutes: 15 });
  await planLang();
}
// Nächster Termin für den Langzeit-Scan. War der Computer zu der Zeit aus, holt ihn der nächste normale Scan nach.
async function planLang() {
  const t = [0, 1].flatMap(d => LANG_AT.map(h => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.getTime(); })).find(x => x > Date.now());
  await chrome.alarms.create('lang', { when: t });
}
async function langDue() {
  const now = new Date(), h = LANG_AT.filter(x => x <= now.getHours()).pop();
  if (h == null || now.getHours() >= TO) return false;
  const slot = new Date(now); slot.setHours(h, 0, 0, 0);
  const { on, langTry = 0 } = await local.get(['on', 'langTry']);
  return !!on && langTry < slot.getTime();
}

chrome.alarms.onAlarm.addListener(async a => {
  const h = new Date().getHours();
  if (a.name === 'lang') await planLang();
  else if (a.name !== 'scan') return;
  if (!running && !langRunning && await newVersion()) return chrome.runtime.reload();
  if (await langDue()) langzeit();
  else { const { langRest, on } = await local.get(['langRest', 'on']); if (on && langRest?.keys.length && langRest.at < Date.now() && h >= FROM && h < TO) langzeit(false, langRest.keys); else { const { woche } = await local.get('woche'); if (on && woche?.weiter && woche.at < Date.now() - 30 * 6e4 && h >= FROM && h < TO) nachholen(); } }
  if (a.name === 'scan' && !running && h >= FROM && h < TO) return scan();
});
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m === 'scan') { scan(); reply(true); }
  else if (m === 'lang') { langzeit(true); reply(true); }
  else if (m === 'on') local.set({ on: true, fails: 0 }).then(() => chrome.alarms.create('scan', { periodInMinutes: 15 })).then(planLang).then(async () => { reply(true); scan(); if (await langDue()) langzeit(); });
  else if (m === 'off') turnOff().then(() => reply(true));
  else return;
  return true;
});
// Liegen im Ordner neuere Dateien, lädt sich die Erweiterung selbst neu. Der runde Pfeil in Chrome ist dann nicht nötig.
async function newVersion() {
  try { return (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version !== chrome.runtime.getManifest().version; }
  catch { return false; }
}
async function turnOff() { await chrome.alarms.clear('scan'); await chrome.alarms.clear('lang'); await local.set({ on: false }); }

async function send(text, quiet) {
  const { token, chatId } = await local.get(['token', 'chatId']);
  if (!token || !chatId) throw new Error('Telegram ist noch nicht verbunden.');
  await telegram(token, 'sendMessage', { chat_id: chatId, text, link_preview_options: { is_disabled: true }, disable_notification: !!quiet });
}

// Eine einzige angepinnte Nachricht mit dem aktuellen Stand. Sie wird bei jedem Scan lautlos überschrieben.
async function board(duelText) {
  if (duelText) await local.set({ duelText });
  const { token, chatId, boardId, duelText: d, lang } = await local.get(['token', 'chatId', 'boardId', 'duelText', 'lang']), { woche } = await local.get('woche');
  const text = withLang(d || '📋 AKTUELLER SCAN\nNoch kein Torschützen-Scan.', lang, woche);
  if (!token || !chatId) return;
  const body = { chat_id: chatId, text, link_preview_options: { is_disabled: true } };
  if (boardId) {
    try { await telegram(token, 'editMessageText', { ...body, message_id: boardId }); return; }
    catch (e) {
      if (/not modified/i.test(e.message)) return;
      // Nur neu anlegen, wenn die alte Nachricht weg ist, sonst kämen bei jeder Störung neue dazu.
      if (!/not found|can't be edited|MESSAGE_ID_INVALID/i.test(e.message)) throw e;
    }
  }
  const m = await telegram(token, 'sendMessage', { ...body, disable_notification: true });
  await local.set({ boardId: m.message_id });
  await telegram(token, 'pinChatMessage', { chat_id: chatId, message_id: m.message_id, disable_notification: true }).catch(() => {});
}

// Zusätzlich zur Tafel kommt jeder Duell-Scan als neue Nachricht. Die vorige wird gelöscht, damit der Chat nicht vollläuft.
async function fresh(text) {
  const { token, chatId, scanMsg } = await local.get(['token', 'chatId', 'scanMsg']);
  if (!token || !chatId) return;
  const m = await telegram(token, 'sendMessage', { chat_id: chatId, text: text.slice(0, 4090), link_preview_options: { is_disabled: true }, disable_notification: true });
  await local.set({ scanMsg: m.message_id });
  if (scanMsg) await telegram(token, 'deleteMessage', { chat_id: chatId, message_id: scanMsg }).catch(() => {});
}

// Langzeitliste an die Tafel anhängen, höchstens so lang, wie Telegram es erlaubt (4096 Zeichen).
function withLang(text, lang, woche) {
  if (!lang?.at) { if (!woche?.at) return text; lang = { at: woche.at, info: 'Der erste Langzeit-Scan läuft noch.', list: [], wert: { at: woche.at, p: {} } }; }
  const head = `\n\n🏆 LANGZEIT · ${new Date(lang.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }).split(',')[0]}, ${hm(lang.at)} Uhr\n${lang.info}`;
  // Eine Zeile Daten für die App: Chance jeder offenen Wette in Promille.
  const w = Object.entries({ ...(woche?.voll ? woche.p : {}), ...(lang.wert?.voll ? lang.wert.p : {}) }).map(([id, p]) => `${id}=${Math.round(p * 1000)}`).join(' ');
  let out = text + (w && text.length + head.length + w.length < 3950 ? `\n\n💼 OFFENE WETTEN (für die App) · ${Math.max(lang.wert?.at || 0, woche?.at || 0)}\n${w}` : '') + head;
  for (const b of lang.list) { const l = '\n' + langLine(b); if (out.length + l.length > 4000) break; out += l; }
  return out.slice(0, 4090);
}
const langLine = b => `${b.r ? '⚠️' : '🔹'} ${b.t} | ${b.l} | ${b.a} ${de(b.q)} | ${de(b.p * 100, 1)} % | +${Math.round(b.ev * 100)} % | Puffer ${de(puffer(b) * 100, 1)}`;
// Puffer: so viele Prozentpunkte darf die Chance zu hoch geschätzt sein, bevor die Wette Verlust macht.
const puffer = b => b.p - b.p / (1 + b.ev);

// Eine Zeile je Spieler: Winamax-Torschützenquote gegen die höchste externe Quote.
const oddsLine = (n, w, e, b3at) => `${n}: Winamax ${w ? de(w) : '–'} | ${e.a} ${de(e.q)}${e.a === 'Betano' ? ` (netto ${de(e.net)})` : e.a === 'bet365' && b3at ? ` (Stand ${hm(b3at)})` : ''}`;
const oddsLines = d => [oddsLine(d.a, d.wa, d.ea, d.b3at), oddsLine(d.b, d.wb, d.eb, d.b3at)];

// Eine Zeile je Spiel: Einsatz in % der Rückzahlung, dann der beste Anbieter je Ausgang. ❗ = auffällig billig, Quote prüfen.
const siegLine = s => `${s.kosten < 960 ? '❗' : s.kosten < 1000 ? '✅' : '▫️'} ${de(s.kosten / 10, 1)} % | ${s.t.replace(' - ', ' – ')} | ${day(s.ts)} | ${s.l.map((x, i) => `${'1X2'[i]} ${x.a} ${de(x.q)}`).join(' | ')}`;
// So viele Zeilen, wie in max Zeichen passen, aber immer mindestens drei.
function siegText(sieg, platz, max) {
  if (!sieg?.length) return [];
  const L = [`⚽ SPIELE 1X2 · Einsatz für 100 % Rückzahlung`];
  for (const s of sieg.slice(0, max)) { const z = siegLine(s); if (L.length > 3 && L.join('\n').length + z.length > platz) break; L.push(z); }
  return [L.join('\n'), ''];
}
function boardText(info, duels, sieg, voll) {
  const list = duels.slice(0, 8).map(d => `${isValue(d) ? '✅' : '▫️'} ${d.a} – ${d.b}\n${d.t}, ${day(d.ts)}\nX ${de(d.x)} · k80 ${d.k80} · X-Abw. ${d.xAbw > 0 ? '+' : ''}${de(d.xAbw, 1)} %\n${oddsLines(d).join('\n')}`);
  return [`📋 AKTUELLER SCAN · ${hm()} Uhr`, info, '', ...(list.length ? [list.join('\n\n'), ''] : []),
    ...siegText(sieg, (voll ? 3950 : 2300) - list.join('\n\n').length - info.length, voll ? 20 : 8),
    'Quoten je Spieler: Winamax | beste externe Quote', `✅ = Value (k80 über ${MIN_K80} und X-Abw. über 0)`,
    `Automatisch alle 15 Minuten von ${FROM} bis ${TO} Uhr. Ist die Uhrzeit oben deutlich älter, ist der Computer oder Chrome aus oder die Automatik nicht an.`].join('\n');
}

async function openTab(url) {
  let tab;
  try { tab = await chrome.tabs.create({ url, active: false }); }
  catch { tab = (await chrome.windows.create({ url, state: 'minimized' })).tabs[0]; }
  for (let i = 0; i < 60; i++) {
    await wait(500);
    if ((await chrome.tabs.get(tab.id)).status === 'complete') return tab.id;
  }
  await chrome.tabs.remove(tab.id).catch(() => {});
  throw new Error('Seite lädt nicht: ' + new URL(url).hostname);
}

async function run(tabId, site, func, args, world = 'ISOLATED') {
  // Hängt eine Seite, darf der Scanner nicht ewig warten.
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(site + ' antwortet nicht rechtzeitig')), 9e4); });
  const [{ result }] = await Promise.race([chrome.scripting.executeScript({ target: { tabId }, func, args: args || [], world }), late]).finally(() => clearTimeout(timer));
  if (!result) throw new Error(site + ' antwortet nicht');
  if (result.stop) throw new Stop(`${site} lehnt den Zugriff ab (${result.stop})`);
  if (result.error) throw new Error(`${site}: ${result.error}`);
  return result;
}

// In kleinen Gruppen statt alles auf einmal, um die Seiten nicht zu belasten.
async function inGroups(list, size, f) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(await f(list.slice(i, i + size)));
  return out;
}

async function loadGames(tab, ids) {
  const r = await inGroups(ids, 3, g => run(tab, 'Winamax', winamax, [g, HOURS]));
  const games = r.flatMap(x => x.games), errors = r.reduce((s, x) => s + x.errors, 0);
  if (ids.length && errors === ids.length) throw new Error('Winamax-Spiele nicht lesbar');
  return games;
}

// Merkur: alle 2 Stunden die Spiele je Land suchen, dazwischen nur die Quoten der passenden Spiele auffrischen.
// Fehler hier stoppen den Scan nicht; nach einem Fehler ist 2 Stunden Pause.
async function merkur(games, tabs) {
  const now = Date.now();
  let { mkc = {} } = await local.get('mkc');
  if (mkc.pause > now) return mkc;
  const step = async (name, ms, ...args) => { const r = await run(tab, 'Merkur', mk[name], args, 'MAIN').catch(e => { if (/antwortet nicht/.test(e.message)) return null; throw e; }); await wait(ms * PACE); return r; };
  let tab;
  try {
    const need = () => games.filter(g => mkc.map?.[g.id] && !(mkc.odds?.[g.id]?.at > now - MERKUR_FRESH));
    if (!mkc.at || now - mkc.at > FULL_EVERY) mkc = { at: now, list: null, next: 0, hrefs: [], map: {}, odds: mkc.odds || {} };
    const remap = () => { mkc.map = {}; for (const g of games) { const h = matchGame(g.t, mkc.hrefs.map(slug)); if (h) mkc.map[g.id] = mkc.hrefs.find(x => slug(x) === h); } };
    remap();
    if (mkc.list && mkc.next >= mkc.list.length && !need().length) { await local.set({ mkc }); return mkc; }
    tab = await openTab(MERKUR_START);
    tabs.push(tab);
    await wait(4000 * PACE);
    if (!mkc.list) {
      mkc.list = await step('countries', 0) || [];
      if (!mkc.list.length) throw new Error('Länderliste nicht lesbar');
    }
    const inTime = () => Date.now() - now < MERKUR_MAX;
    for (; mkc.next < mkc.list.length && inTime(); mkc.next++) {
      await status(`Merkur: Land ${mkc.next + 1} von ${mkc.list.length} …`);
      await step('go', 2500, mkc.list[mkc.next]);
      for (const d of ['Heute', 'Morgen']) { await step('day', 1800, d); mkc.hrefs = [...new Set([...mkc.hrefs, ...(await step('events', 0) || [])])]; }
    }
    remap();
    let last = '';
    for (const g of need()) {
      if (!inTime()) break;
      await status(`Merkur: ${g.t} …`);
      await step('go', 3000, mkc.map[g.id]);
      if (!await step('open', 1800)) { mkc.odds[g.id] = { at: Date.now(), sc: {} }; continue; }
      await step('expand', 1500);
      const sc = await step('read', 0) || {}, txt = JSON.stringify(sc);
      // Exakt dieselben Quoten wie eben heißt: Die Seite hat noch nicht gewechselt.
      mkc.odds[g.id] = { at: Date.now(), sc: txt === last ? {} : sc };
      last = txt;
    }
    mkc.fail = '';
  } catch (e) { mkc = { odds: {}, pause: Date.now() + FULL_EVERY, fail: e.message }; }
  const ids = new Set(games.map(g => String(g.id)));
  mkc.odds = Object.fromEntries(Object.entries(mkc.odds || {}).filter(([k]) => ids.has(k)));
  await local.set({ mkc });
  return mkc;
}
const slug = h => decodeURIComponent(h.split('/')[7] || h.split('/').pop() || '');

// Merkur und bet365 für die Siegwetten, beide nur aus dem Quotenvergleich von Oddspedia.
// Lehnt Oddspedia ab oder bremst, pausiert nur dieser Teil, der übrige Scan läuft weiter.
const OPS_ANBIETER = [['Merkur', /merkur/i], ['bet365', /bet ?365/i]];
async function opSieg(wx, bt, tabs) {
  let { ops = {} } = await local.get('ops');
  const now = Date.now(), nur = o => Object.fromEntries(OPS_ANBIETER.flatMap(([a, rx]) => { const k = Object.keys(o).find(n => rx.test(n)); return k ? [[a, o[k]]] : []; }));
  const frisch = () => Object.fromEntries(wx.flatMap(w => { const e = ops.q?.[`${w.t}|${w.ts}`]; return e && Date.now() - e.at < OPS_FRESH ? [[w.t, nur(e.o)]] : []; }));
  let note = '';
  try {
    if (ops.pause > now) note = `Oddspedia pausiert bis ${hm(ops.pause)} (${ops.fail})`;
    else if (langRunning) note = 'Oddspedia ist gerade mit dem Langzeit-Scan beschäftigt';
    else {
      const tab = await openTab('https://oddspedia.com/de/fussball'), q = '&language=de&geoCode=DE';
      tabs.push(tab);
      const hol = async urls => { const out = {}; for (const g of chunk(urls, 5)) { const r = await run(tab, 'Oddspedia', oddspedia, [g]); Object.assign(out, r.res); if (r.brake) throw Object.assign(new Error('bremst'), { out, kurz: true }); await wait(OP_PACE); } return out; };
      if (!ops.liste || now - ops.at > FULL_EVERY) {
        await status('Spielliste bei Oddspedia …');
        const iso = t => new Date(t).toISOString().slice(0, 19) + 'Z', von = iso(now), bis = iso(now + SIEG_H * 36e5);
        const lu = (sport, p) => `/api/v1/getMatchList?excludeSpecialStatus=0&sortBy=default&perPageDefault=100&startDate=${von}&endDate=${bis}&status=all&sport=${sport}&popularLeaguesOnly=0&page=${p}&perPage=100${q}`;
        let L = [];
        for (const sport of ['fussball', 'football']) {
          const u = lu(sport, 1), e = (await hol([u]))[u];
          if (!e?.m.length) continue;
          L = e.m;
          const mehr = Array.from({ length: Math.min(e.pages, 20) - 1 }, (_, i) => lu(sport, i + 2));
          for (const x of Object.values(await hol(mehr))) L.push(...x.m);
          break;
        }
        if (!L.length) throw new Error('Spielliste leer');
        ops.liste = L.map(m => ({ id: m.id, n: m.n, ts: +new Date(String(m.md).replace(' ', 'T').replace(/\+00$/, 'Z')) })).filter(m => m.ts);
        ops.at = now;
      }
      // Zuerst die günstigsten Spiele auffrischen, danach die, die noch keine Quote haben.
      const rang = new Map(spiele(wx, bt, frisch()).map((s, i) => [s.t, i])), alt = w => now - (ops.q?.[`${w.t}|${w.ts}`]?.at || 0);
      const paare = wx.map(w => [w, gleiches(w, ops.liste)]).filter(p => p[1]).sort((a, b) => (rang.get(a[0].t) ?? 999) - (rang.get(b[0].t) ?? 999));
      const oben = paare.slice(0, OPS_MAX / 2), rest = paare.slice(OPS_MAX / 2).filter(p => alt(p[0]) > 25 * 6e4).sort((a, b) => alt(b[0]) - alt(a[0]));
      const want = [...oben, ...rest].slice(0, OPS_MAX), ou = m => `/api/v1/getMatchOdds?matchId=${m.id}&oddGroupId=1&geoState=&bookmakerGeoCode=DE&bookmakerGeoState=&wettsteuer=0&inplay=0${q}`;
      await status(`Merkur und bet365 über Oddspedia, ${want.length} Spiele …`);
      let r, brems;
      try { r = await hol(want.map(p => ou(p[1]))); } catch (e) { if (!e.kurz) throw e; r = e.out; brems = e; }
      ops.q = Object.fromEntries(Object.entries(ops.q || {}).filter(([, v]) => now - v.at < OPS_FRESH));
      for (const [w, m] of want) { const o = r[ou(m)]; if (o) ops.q[`${w.t}|${w.ts}`] = { at: Date.now(), o }; }
      if (brems) throw brems;
      note = `${paare.length} Spiele bei Oddspedia`;
    }
  } catch (e) { ops.pause = Date.now() + (e.kurz ? 30 * 6e4 : FULL_EVERY); ops.fail = e.message.replace('Oddspedia ', ''); note = e.message.startsWith('Oddspedia') ? e.message : `Oddspedia: ${e.message}`; }
  await local.set({ ops });
  const op = frisch(), alle = [...new Set(Object.values(ops.q || {}).flatMap(e => Object.keys(e.o)))], z = OPS_ANBIETER.map(([a]) => [a, Object.values(op).filter(o => o[a]).length]);
  const fehlt = alle.length ? z.filter(x => !x[1]).map(x => x[0]) : [];
  return { op, note: `${z.filter(x => x[1]).map(([a, n]) => `, ${n} bei ${a}`).join('')}, ${note}${fehlt.length ? `. Ohne ${fehlt.join(' und ')}, Oddspedia zeigt nur: ${alle.slice(0, 12).join(', ')}` : ''}` };
}

let running = false;
async function scan() {
  if (running) return;
  running = true;
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  const tabs = [];
  try {
    await status('Scan läuft …');
    const st = await local.get(['full', 'sent', 'fails']);
    const wTab = await openTab('https://www.winamax.de/sportwetten');
    tabs.push(wTab);

    const full = !st.full || Date.now() - st.full.at > FULL_EVERY;
    const ids = full ? (await run(wTab, 'Winamax', winamax, [null, HOURS])).ids : st.full.ids;
    const now = Date.now() / 1000;
    let games = (await loadGames(wTab, ids)).filter(g => g.du.length && g.ts > now + 300);
    const known = { at: full ? Date.now() : st.full.at, ids: games.map(g => g.id) };

    let duels = [], matched = 0, mNote = '', bNote = '', sieg = [], sNote = '', parts = null;
    const ligen = async () => {
      const t = await openTab('https://www.betano.de/sport/fussball/');
      tabs.push(t);
      parts = await inGroups(LEAGUES, 4, l => run(t, 'Betano', betano, [l, [], SIEG_H]));
      if (parts.reduce((s, p) => s + p.errors, 0) === LEAGUES.length) throw new Error('Betano-Ligen nicht lesbar');
      return t;
    };
    if (games.length) {
      const t0 = Date.now(), M = await merkur(games, tabs);
      if (Date.now() - t0 > 6e4) games = (await loadGames(wTab, games.map(g => g.id))).filter(g => g.du.length);
      const mSc = id => M.odds?.[id]?.sc;
      mNote = M.pause > Date.now() ? ' · Merkur pausiert bis ' + hm(M.pause) + ' (' + M.fail + ')' : M.next < M.list?.length ? `, Merkur wird noch eingelesen (${M.next}/${M.list.length} Länder)` : `, ${games.filter(g => Object.keys(mSc(g.id) || {}).length).length} bei Merkur`;
      const { b3 } = await local.get('b3'), B3 = b3 && Date.now() - b3.at < BET365_FRESH ? b3 : null;
      const b3Sc = t => { const k = B3 && matchGame(t, Object.keys(B3.games)); return k ? B3.games[k] : null; };
      if (B3) bNote = `, ${games.filter(g => b3Sc(g.t)).length} bei bet365 (Stand ${hm(B3.at)})`;
      const src = (g, p) => ({ bt: p[url.get(g.id)], mk: mSc(g.id), b3: b3Sc(g.t) });
      await status('Scan läuft …');
      const bTab = await ligen();
      const events = [...new Map(parts.flatMap(p => p.events).map(e => [e.u, e])).values()];
      const url = new Map(games.map(g => [g.id, findEvent(events, g)?.u]).filter(e => e[1]));
      matched = url.size;
      const prices = async urls => Object.assign({}, ...(await inGroups([...new Set(urls)], 3, u => run(bTab, 'Betano', betano, [[], u, HOURS]))).map(r => r.odds));
      const rateAll = (gs, p) => gs.flatMap(g => evaluate(g, src(g, p)).map(d => ({ ...d, b3at: B3?.at })));
      duels = rateAll(games, await prices(url.values())).sort((a, b) => b.k80 - a.k80);

      const sent = Object.fromEntries(Object.entries(st.sent || {}).filter(([, v]) => v.ts > now));
      const fresh = duels.filter(d => isValue(d) && !(sent[d.key] && d.k80 < sent[d.key].k80 + 50));
      if (fresh.length) {
        await status(`${fresh.length} Fund(e), prüfe nochmal …`);
        await wait(RECHECK);
        const gid = [...new Set(fresh.map(d => d.id))];
        const again = rateAll(await loadGames(wTab, gid), await prices(gid.map(i => url.get(i)).filter(Boolean)));
        for (const f of fresh) {
          const d = again.find(x => x.key === f.key);
          if (!d || !isValue(d)) { duels = duels.filter(x => x.key !== f.key); continue; }
          await send(message(d));
          sent[d.key] = { k80: d.k80, ts: d.ts };
          await local.set({ sent });
        }
      }
      await local.set({ sent });
    }
    // Siegwetten vergleichen. Klappt das nicht, bleibt der Duell-Scan trotzdem gültig.
    try {
      let bFehler = '';
      if (!parts) await ligen().catch(e => { if (e instanceof Stop) throw e; bFehler = `. ${e.message}`; });
      const { sieg: wx, n } = await run(wTab, 'Winamax', winamax, ['sieg', SIEG_H]), bt = [...new Map((parts || []).flatMap(p => p.events).map(e => [e.u, e])).values()];
      const o = wx.length ? await opSieg(wx, bt, tabs) : { op: {}, note: '' };
      sieg = spiele(wx, bt, o.op);
      sNote = `. Siegwetten: ${sieg.length} Spiele verglichen (${wx.length} bei Winamax, ${bt.filter(e => e.q).length} bei Betano${o.note})${bFehler}`;
      // Heißt die Wette anders als erwartet, steht es hier, statt still zu fehlen.
      if (n && !wx.length) sNote += `. Winamax-Siegquoten nicht erkannt (${n} Spiele)`;
      if (bt.length && !bt.some(e => e.q)) sNote += `. Betano-Siegquoten nicht erkannt, vorhanden: ${[...new Set(bt.flatMap(e => e.m))].slice(0, 4).join(', ') || 'keine Wetten in der Übersicht'}`;
    } catch (e) { if (e instanceof Stop) throw e; sNote = `. Siegwetten: ${e.message}`; }
    const hits = duels.filter(isValue).length;
    const info = (games.length ? `${games.length} Spiele mit Duellen, ${matched} bei Betano${mNote}${bNote}, ${duels.length} Duelle berechnet, ${hits} mit Value` : `Keine Duelle in den nächsten ${HOURS} Stunden`) + sNote;
    await status(info, { full: known, top: duels.slice(0, 4), fails: 0 });
    await board(boardText(info, duels, sieg)).catch(() => {});
    if (games.length || sieg.length) await fresh(boardText(info, duels, sieg, true).replace('📋 AKTUELLER SCAN', '🔄 NEUER SCAN').split('\n\nQuoten je Spieler')[0]).catch(() => {});
  } catch (e) {
    const { fails = 0, on } = await local.get(['fails', 'on']);
    await status('Fehler: ' + e.message, { fails: fails + 1 });
    await board(`📋 AKTUELLER SCAN · ${hm()} Uhr\n${e instanceof Stop ? '⛔ Gestoppt' : '⚠️ Dieser Scan hat nicht geklappt'}: ${e.message}`).catch(() => {});
    if (e instanceof Stop) {
      await turnOff();
      await status(`Gestoppt: ${e.message}`);
      await send(`⛔ Value-Radar ist gestoppt.\n${e.message}. Bitte nicht gleich wieder einschalten.`).catch(() => {});
    } else if (on && fails + 1 === 3) {
      await send(`⚠️ Value-Radar: Drei Scans hintereinander sind fehlgeschlagen.\n${e.message}`).catch(() => {});
    }
  } finally {
    clearInterval(alive);
    for (const t of tabs) await chrome.tabs.remove(t).catch(() => {});
    running = false;
  }
}

function message(d) {
  const when = new Date(d.ts * 1000).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  // Je Spieler die bessere Quote; Betano zählt mit seinem Nettowert, angezeigt wird die Quote wie auf der Seite.
  const best = (n, w, e) => w > e.net ? { n, a: 'Winamax', q: w, net: w } : { n, ...e, a: e.a === 'bet365' && d.b3at ? `bet365 (Stand ${hm(d.b3at)})` : e.a };
  const legs = [best(d.a, d.wa, d.ea), { n: 'X', a: 'Winamax', q: d.x, net: d.x }, best(d.b, d.wb, d.eb)]
    .map(l => ({ ...l, e: Math.round(1000 / l.net) }));
  const sum = legs.reduce((s, l) => s + l.e, 0);
  return [`⚽ Torschützen-Duell mit Value`, `${d.t} (${when})`, `${d.a} – ${d.b}`, '',
    `1️⃣ X ALLEIN`, `200 € auf X, Winamax ${de(d.x)}`, `k80: ${d.k80} · X-Abw.: +${de(d.xAbw, 1)} %`, '',
    `📊 TORSCHÜTZENQUOTEN (Winamax | beste externe)`, ...oddsLines(d), '',
    `2️⃣ GANZES DUELL (je 1.000 € Auszahlung)`, ...legs.map(l => `${l.n}: ${l.e} € bei ${l.a} zu ${de(l.q)}`), `Einsatz zusammen: ${de(sum, 0)} €`, '',
    ...(d.k80 > 500 ? ['⚠️ Ungewöhnlich hoch, oft steckt ein Fehler dahinter.'] : []),
    `Winamax und Betano zweimal geprüft, ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr. Vor dem Setzen Quote und Aufstellung ansehen.`,
    `https://www.winamax.de/sportwetten/match/${d.id}`].join('\n');
}

/* ---------- Langzeit-Scan um 9 und 15 Uhr ---------- */

let langRunning = false;
const lstat = text => local.set({ lstatus: { text, at: Date.now() } });
const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

async function langzeit(manual, only) {
  if (langRunning) return;
  langRunning = true;
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  const tabs = [], errs = [], ligen = {}, odd = {}, sample = {};
  // Prüfbericht: was gelesen wurde und was nicht. Enthält nur Quoten und Titel, keine Kontodaten.
  const note = (why, m) => { const l = odd[why] ||= {}, k = `${m.a} | ${m.ev} | ${m.t}`; if (l[k] || Object.keys(l).length < 60) l[k] = (m.s || []).slice(0, 4).map(x => x.slice(0, 2)); };
  try {
    if (!only) await local.set({ langTry: Date.now() });
    await local.remove('langRest');
    const LIGEN = LZ.LIGEN.filter(l => !only || only.includes(l.key)).map(l => ({ ...l }));
    if (!only) await wochenlauf(manual).catch(e => errs.push('Wochen-Update: ' + e.message));
    await lstat('Langzeit-Scan läuft …');
    const part = async (name, f) => { try { return await f(); } catch (e) { if (e instanceof Stop && !/Oddspedia|Merkur/.test(name)) throw e; errs.push(`${name}: ${e.message}`); return null; } };

    // 1. Langzeitquoten der Anbieter
    const M = [];   // { a, lig: [Liga-Schlüssel], ev, t, h2h, many, s }
    await part('Betano', async () => {
      const tab = await openTab('https://www.betano.de/sport/fussball/'); tabs.push(tab);
      const found = (await run(tab, 'Betano', LZ.btLigen)).urls, urls = [...new Set([...found, ...LEAGUES.map(l => '/sport/fussball/' + l)])];
      sample.betanoLigen = found.length;
      const mine = LIGEN.flatMap(l => urls.filter(u => new RegExp('^/sport/fussball/' + l.bt).test(u) && !/pokal|cup|copa|coppa|coupe|frauen|u19|u21|reserve/.test(u)).slice(0, 4).map(u => [l.key, u]));
      let n = 0;
      for (const g of chunk(mine, 3)) {
        await lstat(`Langzeit: Betano ${n += g.length} von ${mine.length} …`);
        const r = await run(tab, 'Betano', LZ.btMarkte, [g.map(x => x[1])]);
        for (const m of r.m) M.push({ ...m, a: 'Betano', h2h: m.bt === 'h2h', lig: g.filter(x => x[1] === m.url).map(x => x[0]) });
      }
    });
    await part('Winamax', async () => {
      const tab = await openTab('https://www.winamax.de/sportwetten'); tabs.push(tab);
      const list = (await run(tab, 'Winamax', LZ.wmMarkte, [null])).list;
      sample.winamax = list.slice(0, 80).map(x => `${x.l} | ${x.t}`);
      const mine = list.map(x => ({ ...x, lig: LIGEN.filter(l => LZ.ligaPasst(l, x.l) || LZ.ligaPasst(l, x.t)).map(l => l.key) })).filter(x => x.lig.length);
      let n = 0;
      for (const g of chunk(mine, 4)) {
        await lstat(`Langzeit: Winamax ${n += g.length} von ${mine.length} …`);
        const r = await run(tab, 'Winamax', LZ.wmMarkte, [g.map(x => x.id)]);
        for (const m of r.m) M.push({ ...m, a: 'Winamax', lig: g.find(x => x.id === m.id).lig });
        await wait(400);
      }
    });
    await part('Merkur', async () => {
      const tab = await openTab(MERKUR_START); tabs.push(tab);
      await wait(4000 * PACE);
      const step = (f, ...a) => run(tab, 'Merkur', LZ.mkl[f] || mk[f], a, 'MAIN').catch(e => { if (/lehnt/.test(e.message)) throw e; return null; });
      const all = await step('countries') || [];
      if (!all.length) throw new Error('Länderliste nicht lesbar');
      const land = h => nzl(h.split('/').at(-3)), mine = all.filter(h => LIGEN.some(l => land(h).startsWith(l.land)));
      let n = 0;
      for (const h of mine) {
        await lstat(`Langzeit: Merkur Land ${++n} von ${mine.length} …`);
        await step('go', h); await wait(2500 * PACE);
        if (!await step('tab')) continue;
        await wait(1800 * PACE);
        for (const [cur, sel] of Object.entries(await step('read') || {})) {
          const [t, ...rest] = cur.split(/, Gesamte Veranstaltung/), l = rest.join(' ').replace(/^[\s–-]+/, '');
          M.push({ a: 'Merkur', ev: l, t, s: sel, lig: LIGEN.filter(x => land(h).startsWith(x.land) && LZ.ligaPasst(x, l)).map(x => x.key) });
        }
      }
    });
    if (!M.length) throw new Error('Keine Langzeitquoten lesbar. ' + errs.join(' · '));

    sample.maerkte = Object.fromEntries(['Betano', 'Winamax', 'Merkur'].map(a => [a, [...new Set(M.filter(m => m.a === a).map(m => `${m.lig.join('/') || 'ohne Liga'} | ${m.ev} | ${m.t} | ${m.s.length}`))].slice(0, 400)]));
    // 2. Einzelspielquoten je Liga, nur für Ligen mit Langzeitquoten
    // und für Ligen, in denen eine offene Wette läuft.
    const offen = await offeneWetten().catch(e => { errs.push('Offene Wetten: ' + e.message); return []; }), eigen = new Set(offen.flatMap(w => ligaVon(w.t)));
    const need = LIGEN.filter(l => eigen.has(l.key) || M.some(m => m.lig.includes(l.key)));
    // Ergebnisse je Liga merken, damit nach einer Pause nur die fehlenden nachgeholt werden.
    let { langLig = {} } = await local.get('langLig');
    langLig = Object.fromEntries(Object.entries(langLig).filter(([, v]) => v.v === chrome.runtime.getManifest().version && Date.now() - v.at < 20 * 36e5));
    const rest = []; opWaits = 0;
    const oTab = await openTab('https://oddspedia.com/de/fussball'); tabs.push(oTab);
    const ids = await ligaIds(oTab, need, sample.oddspedia = {});
    let { opOdds = {} } = await local.get('opOdds'), done = 0;
    for (const l of need) {
      if (rest.length) { rest.push(l.key); continue; }
      await lstat(`Langzeit: ${l.name} (${++done} von ${need.length}) …`);
      try {
        if (!ids[l.key]?.length) throw new Error('nicht bei Oddspedia gefunden');
        const D = await ligaDaten(oTab, l, ids[l.key], opOdds, tab => M.some(m => m.lig.includes(l.key) && m.s.length > 1 && LZ.passtZu(m, tab)) || eigen.has(l.key) && kennt(offen, tab, l));
        // Läuft hier eine offene Wette, zählt nur ein vollständiger Satz Quoten der ganzen Saison.
        let luecke = '';
        if (offen.some(w => lies(w.t)?.some(c => c.teams.some(x => { const j = LZ.teamIdx(x, D.tab); return j >= 0 && LZ.genau(x, D.tab[j].n); })))) try { await ergaenze(oTab, D, opOdds); } catch (e) { if (!e.luecke) throw e; luecke = e.message; }
        else if (D.ms.some(m => m.hs != null && !D.od[m.id] && Date.now() - new Date(m.md.slice(0, 10)) < 98 * 864e5)) luecke = 'Quoten unvollständig';
        const F = LZ.fit(D);
        if (!F) throw new Error('zu wenige Spielquoten');
        if (!F.seen) throw new Error('Teams ohne Spielquoten');
        D.nobs = F.nobs;
        const S = LZ.simulate(D, F, l), mk = M.filter(m => m.lig.includes(l.key) && LZ.passtZu(m, D.tab));
        const b = LZ.bewerten(l, D, S, mk, note).map(x => luecke ? { ...x, r: 1 } : x);
        langLig[l.key] = { at: Date.now(), v: chrome.runtime.getManifest().version, list: b, w: luecke ? {} : zaehle(offen, D, S, l), luecke };
        ligen[l.name] = `ok, ${F.nobs} Spielquoten, ${mk.length} Märkte, ${b.length} Wetten${luecke ? ', ' + luecke : ''}`;
      } catch (e) {
        if (e instanceof Stop) { errs.push(e.message); break; }
        if (e.brake) { rest.push(l.key); continue; }
        ligen[l.name] = e.message; delete langLig[l.key];
      } finally { await local.set({ opOdds, langLig }); }
      await wait(50);
    }
    const old = Date.now() - 330 * 864e5;
    await local.set({ opOdds: Object.fromEntries(Object.entries(opOdds).filter(([, v]) => v[3] > old)) });

    // 3. Melden
    if (rest.length) await local.set({ langRest: { at: Date.now() + 30 * 6e4, keys: rest } });
    const good = Object.keys(langLig).length, finds = Object.values(langLig).flatMap(x => x.list);
    if (!good && !rest.length) throw new Error('Keine Liga berechenbar. ' + (Object.entries(ligen)[0] || []).join(': ') + (errs.length ? ' · ' + errs.join(' · ') : ''));
    const hits = finds.filter(b => b.ev >= LANG_EV && b.p >= .02).sort((a, b) => a.r - b.r || puffer(b) - puffer(a)), list = hits.slice(0, 60);
    const { lang = {} } = await local.get('lang'), was = new Set(lang.keys || []), key = b => b.t + '|' + b.a;
    const neu = list.filter(b => !was.has(key(b)));
    const miss = ['Betano', 'Winamax', 'Merkur'].filter(a => !M.some(m => m.a === a));
    const info = `${good} von ${LZ.LIGEN.length} Ligen, ${finds.length} Wetten verglichen, ${hits.length} ab +15 %${rest.length ? `, ${rest.length} Ligen folgen` : ''}${miss.length ? `, ohne ${miss.join(' und ')}` : ''}`;
    const quelle = ['Betano', 'Winamax', 'Merkur'].map(a => `${a} ${M.filter(m => m.a === a && m.lig.length).length}`).join(', ');
    const fehlt = Object.entries(ligen).filter(x => !x[1].startsWith('ok')), ohne = LIGEN.filter(l => !need.some(n => n.key === l.key));
    await local.set({ lang: { at: Date.now(), info, list, wert: { at: Date.now(), voll: 1, p: { ...Object.fromEntries(Object.entries(lang.wert?.voll ? lang.wert.p : {}).filter(([id]) => offen.some(w => w.id === id))), ...fasse(offen, Object.values(langLig).map(x => x.w)) } }, keys: [...new Set([...(rest.length ? was : []), ...list.map(key)])] } });
    await lstat(info);
    await board().catch(() => {});
    const zeilen = [`🏆 LANGZEIT-SCAN · ${hm()} Uhr`, info, '', ...(list.length ? list.map(b => (neu.includes(b) ? '🆕 ' : '') + langLine(b)) : ['Gerade keine Langzeitwette ab +15 %.']),
      ...(list.length ? ['', 'Wette | Liga | Anbieter und Quote | Modell | Vorteil (Betano nach Abzug) | Puffer','Größter Puffer zuerst. Puffer = so viele Prozentpunkte darf die Chance zu hoch geschätzt sein, bevor du Verlust machst.', '⚠️ = wackliger Fund. Vor dem Setzen Quote und Wettbedingungen ansehen, mehrere Wetten auf dasselbe Team hängen zusammen.'] : []),
      '', `Gelesene Märkte: ${quelle}`, ...(rest.length ? [`Oddspedia hat gebremst. Diese Ligen folgen ab ${hm(Date.now() + 30 * 6e4)} Uhr: ${rest.map(k => LIGEN.find(l => l.key === k).name).join(', ')}`] : []),
      ...Object.values(LZ.LIGEN).filter(l => langLig[l.key]?.luecke && offen.length && langLig[l.key].luecke !== 'Quoten unvollständig').map(l => `⏸️ Offene Wetten in ${l.name} nicht gerechnet: ${langLig[l.key].luecke}`),
      ...(ohne.length ? [`Ohne Langzeitquoten: ${ohne.map(l => l.name).join(', ')}`] : []), ...(fehlt.length ? [`Nicht berechnet: ${fehlt.map(x => `${x[0]} (${x[1]})`).join(', ')}`] : []), ...(errs.length ? [`Störungen: ${errs.join(', ')}`] : [])];
    // Lange Listen auf mehrere Nachrichten verteilen.
    let teil = '';
    for (const z of zeilen) { if (teil.length + z.length > 3900) { await send(teil, !neu.length); teil = ''; } teil += z.slice(0, 1500) + '\n'; }
    await send(teil.trim(), !neu.length);
  } catch (e) {
    await lstat('Fehler: ' + e.message);
    if (e instanceof Stop) {
      await turnOff();
      await send(`⛔ Value-Radar ist gestoppt.\n${e.message}. Bitte nicht gleich wieder einschalten.`).catch(() => {});
    } else await send(`⚠️ Der Langzeit-Scan hat nicht geklappt.\n${e.message}`.slice(0, 1000)).catch(() => {});
    errs.push(e.message);
  } finally {
    clearInterval(alive);
    for (const t of tabs) await chrome.tabs.remove(t).catch(() => {});
    const { langRep } = await local.get('langRep');
    if (manual || langRep !== chrome.runtime.getManifest().version) { await report({ version: chrome.runtime.getManifest().version, fehler: errs, ligen, sample, ungenutzt: odd }).then(async () => (await local.get('langRest')).langRest ? null : local.set({ langRep: chrome.runtime.getManifest().version })).catch(() => {}); }
    langRunning = false;
  }
}
const nzl = s => decodeURIComponent(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase().replace('slovak', 'slowak');

// Die App legt deine offenen Wetten als Datei in den Telegram-Chat und merkt sich im Bot, welche die neueste ist.
const POST = 'eo';
async function offeneWetten() {
  const { token } = await local.get('token');
  const m = (await telegram(token, 'getMyDescription', { language_code: POST })).description?.match(/^vr1:(\S+)$/);
  if (!m) return [];
  const f = await telegram(token, 'getFile', { file_id: m[1] });
  const r = await fetch(`https://api.telegram.org/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('Datei nicht lesbar');
  const j = await r.json();
  return (Array.isArray(j.offen) ? j.offen : []).filter(x => /^[\w-]{1,40}$/.test(x?.id) && typeof x.t === 'string').map(x => ({ id: x.id, t: x.t, q: +x.q || 0 })).slice(0, 100);
}

/* ---------- Einmal pro Woche: Wetten ohne Ligatabelle neu rechnen ---------- */

const WOCHE = 6.5 * 864e5;
const HAND = {
  HBL: { key: 'HBL', name: 'Handball-Bundesliga', n: 18, k: 2, sieg: 2, xmin: .04, ids: ['2338'] },
  ASO: { key: 'ASO', name: 'Liga Asobal', n: 16, k: 2, sieg: 2, xmin: .04, land: 'spanien', rx: /asobal/ }
};
async function nachholen() {
  if (langRunning) return; langRunning = true;
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  try { await wochenlauf(); await lstat('Wochen-Update fertig'); } catch (e) { await lstat('Fehler: ' + e.message); }
  finally { clearInterval(alive); langRunning = false; }
}
async function wochenlauf(manual) {
  const { woche: alt = { at: 0, p: {} } } = await local.get('woche'), v = chrome.runtime.getManifest().version, now = Date.now();
  // Ältere Werte beruhten nicht auf vollständigen Oddspedia-Quoten und gelten nicht mehr.
  if (!alt.voll) alt.p = {};
  const offen = (await offeneWetten()).map(w => ({ ...w, c: liesWoche(w.t) })).filter(w => w.c);
  if (!offen.length) return;
  const neu = offen.some(w => !(w.id in alt.p) && !alt.fehlt?.[w.id] || alt.fehlt?.[w.id] === 'Quote fehlt' && w.q > 1), kaputt = Object.keys(alt.fehlt || {}).length > 0;
  if (!(alt.v !== v || neu || now - alt.at > (alt.weiter ? 30 * 6e4 : kaputt ? 3 * 864e5 : WOCHE) || manual && now - alt.at > 36e5)) return;
  await lstat('Wochen-Update läuft …');
  let frei = 4, stop = 0; const an = [], mem = {};
  // Höchstens vier Abfragen gleichzeitig. Lehnt die Seite ab, wird nicht weiter gefragt.
  const hole = u => mem[u] ||= (async () => {
    if (frei > 0) frei--; else await new Promise(r => an.push(r));
    try { for (let i = 0; i < 2 && !stop; i++) try { const r = await fetch(u, { signal: AbortSignal.timeout(25000) }); if (r.status === 429 || r.status === 403) { stop = r.status; break; } if (r.ok) return await r.json(); if (r.status < 500) break; } catch {} return null; }
    finally { const r = an.shift(); r ? r() : frei++; }
  })();
  opBrems = false; const Q = opQuoten();
  const R = await rechne(offen, hole, Q.hol, lstat); await Q.zu();
  if (stop) R.info.push(`ESPN lehnt Abfragen ab (${stop})`);
  await handball(offen.filter(w => w.c.k === 'hand'), R, alt);
  // Klappt eine Rechnung nicht, bleibt der letzte Wert stehen.
  const p = {}; for (const w of offen) { const x = R.p[w.id] ?? alt.p[w.id]; if (x != null) p[w.id] = x; }
  const weiter = opBrems;
  await local.set({ woche: { at: Date.now(), v, p, fehlt: R.fehlt, voll: 1, weiter } });
  await local.remove('espn');
  await board().catch(() => {});
  const z = offen.filter(w => p[w.id] != null).map(w => `${R.fehlt[w.id] ? '⏸️' : '🔹'} ${w.t}: ${de(p[w.id] * 100, 1)} %${alt.p[w.id] != null && !R.fehlt[w.id] ? ` (vorher ${de(alt.p[w.id] * 100, 1)} %)` : ''}`);
  const f = offen.filter(w => R.fehlt[w.id]).map(w => `${w.t}: ${R.fehlt[w.id]}`);
  await send([`📆 WOCHEN-UPDATE · ${hm()} Uhr`, 'Chancen deiner offenen Wetten, simuliert nur aus vollständigen Oddspedia-Quoten:', '', ...z, ...(f.length ? ['', '⏸️ Nicht neu berechnet:', ...f] : []), ...(weiter ? ['', 'Oddspedia hat gebremst. Der Rest folgt automatisch in etwa 30 Minuten.'] : []), '', ...R.info].join('\n').slice(0, 4000), true).catch(() => {});
}

// Saisonquoten von Oddspedia zu den Spielen aus dem Spielplan. Einmal gefundene Quoten beendeter Spiele bleiben gespeichert.
let opBrems = false;
const SLUG = { 'ger.1': 'BL', 'eng.1': 'PL', 'esp.1': 'ES', 'fra.1': 'FR', 'ita.1': 'IT' };
function opQuoten() {
  let tab, sehen;
  const auf = async () => { if (!tab) { tab = await openTab('https://oddspedia.com/de/fussball'); opWaits = 0; } return tab; };
  // Die Champions League steht auf keiner Länderseite. Deshalb die Übersicht und die internationalen Seiten durchsehen.
  const cl = async () => {
    if (sehen) return sehen; await auf(); sehen = [];
    const poll = async f => { for (let i = 0; i < 12; i++) { const r = await run(tab, 'Oddspedia', f).catch(() => []); if (r.length) return r; await wait(700); } return []; };
    const links = await poll(LZ.opLinks), such = links.filter(u => /europ|international|champions|welt|world|frauen|women|uefa/.test(nzl(u.split('/fussball/')[1]))).slice(0, 8);
    if (!such.some(u => /europa/.test(u))) such.push('https://oddspedia.com/de/fussball/europa');
    sehen.push(...await run(tab, 'Oddspedia', LZ.opIds).catch(() => []));
    for (const url of such) { await chrome.tabs.update(tab, { url }); await wait(600); for (let i = 0; i < 40 && (await chrome.tabs.get(tab)).status !== 'complete'; i++) await wait(500); sehen.push(...await poll(LZ.opIds)); }
    return sehen;
  };
  const hol = async (slug, M, T) => {
    const { opSaison = {} } = await local.get('opSaison'), start = Math.min(...M.map(m => m.z)) - 30 * 864e5;
    for (const [k, x] of Object.entries(opSaison)) if (x.z < Date.now() - 330 * 864e5) delete opSaison[k];
    const fertig = m => opSaison[m.id]?.f, bald = m => !m.f && m.z < Date.now() + 14 * 864e5 && m.z > Date.now() - 6 * 36e5;
    const aus = () => Object.fromEntries(M.filter(m => opSaison[m.id] && (opSaison[m.id].f || bald(m))).map(m => [m.id, opSaison[m.id].q]));
    if (M.every(m => m.f ? fertig(m) : !bald(m))) return aus();
    try {
      await auf();
      let { opIds = { at: Date.now(), map: {} } } = await local.get('opIds'), cand = opIds.map[slug];
      if (!cand?.length) {
        if (slug === 'ksa.1') cand = ['1101'];
        else if (SLUG[slug]) cand = (await ligaIds(tab, LZ.LIGEN.filter(l => l.key === SLUG[slug]), {}))[SLUG[slug]];
        else { const fr = /wchamp/.test(slug), l = (await cl()).filter(x => /champions league/.test(nzl(x[1])) && /frauen|women/.test(nzl(x[1])) === fr && !/afc|caf|concacaf|jugend|youth|u19|asia|afri|ehf/.test(nzl(x[1]))); cand = [...new Set(l.map(x => x[0]))].slice(0, 6); if (!cand.length) throw new Error(`${fr ? 'Frauen-CL' : 'Champions League'} bei Oddspedia nicht gefunden (${[...new Set(sehen.map(x => x[1]))].filter(x => /champ/i.test(x)).slice(0, 5).join(', ') || sehen.length + ' Ligen gelesen'})`); }
      }
      const base = '/api/v1/', q = '&language=de&geoCode=DE'; let zu = {}, id;
      for (const c of cand || []) {
        const su = `${base}getLeagueStandings?leagueId=${c}${q}`, t = (await opGet(tab, [su]))[su] || []; if (t.length < 8) continue;
        await lstat(`Wochen-Update: ${slug}, Spielplan bei Oddspedia …`);
        const mu = t.map(x => `${base}getTeamLastMatches?upcomingMatchesLimit=40&finishedMatchesLimit=40&type=all&teamId=${x.id}${q}`), mr = await opGet(tab, mu), rest = mu.filter(u => !mr[u]);
        if (rest.length) Object.assign(mr, await opGet(tab, rest));
        const O = [...new Map(Object.values(mr).flat().filter(m => m.l == c).map(m => [m.id, { id: m.id, h: m.h, a: m.a, z: +new Date(m.md.replace(' ', 'T').replace(/\+00$/, 'Z')) }])).values()].filter(o => o.z > start);
        const z = zuordnen(M, T, O); if (Object.keys(z).length > Object.keys(zu).length) { zu = z; id = c; }
        if (M.filter(m => m.f && z[m.id]).length >= .6 * M.filter(m => m.f).length) break;
      }
      if (!id) throw new Error(`${slug}: Liga bei Oddspedia nicht gefunden`);
      { const { opIds: o = opIds } = await local.get('opIds'); o.map[slug] = [id]; await local.set({ opIds: o }); }
      const want = M.filter(m => zu[m.id] && (m.f ? !fertig(m) : bald(m))), ou = m => `${base}getMatchMaxOddsByGroup?r=si&inplay=0&matchId=${zu[m.id]}&marketGroupId=1${q}`;
      let n = 0;
      for (const g of chunk(want, 25)) { await lstat(`Wochen-Update: ${slug}, Quoten ${n} von ${want.length} …`); const or = await opGet(tab, g.map(ou)); for (const m of g) { const o = or[ou(m)]; if (o?.every(x => x > 1)) opSaison[m.id] = { q: o, z: m.z, f: m.f ? 1 : 0 }; } n += g.length; await local.set({ opSaison }); }
    } catch (e) { if (e.brake) { opBrems = true; throw new Error(`Oddspedia bremst, bisher ${M.filter(m => m.f && fertig(m)).length} von ${M.filter(m => m.f).length} Quoten`); } throw e; }
    return aus();
  };
  return { hol, zu: async () => { if (tab) await chrome.tabs.remove(tab).catch(() => {}); } };
}

// Fehlende Quoten der ganzen Saison nachholen. Bleibt eine Lücke, wird nicht gerechnet.
async function ergaenze(tab, D, cache) {
  const f = D.ms.filter(m => m.hs != null), da = m => cache[m.id]?.[4] && cache[m.id].slice(0, 3).every(x => x > 1);
  const ou = m => `/api/v1/getMatchMaxOddsByGroup?r=si&inplay=0&matchId=${m.id}&marketGroupId=1&language=de&geoCode=DE`;
  for (const g of chunk(f.filter(m => !da(m)), 25)) { const or = await opGet(tab, g.map(ou)); for (const m of g) { const o = or[ou(m)]; if (o) cache[m.id] = [...o, Date.now(), 1]; } }
  for (const m of f) if (da(m)) D.od[m.id] = cache[m.id].slice(0, 3);
  const l = f.filter(m => !da(m)), zahl = t => f.filter(m => m.h === t.n || m.a === t.n).length, kurz = D.tab.filter(t => t.pl > zahl(t));
  if (l.length) throw Object.assign(new Error(`unvollständig, Oddspedia-Quoten ${f.length - l.length} von ${f.length}. Es fehlen ${l.slice(0, 4).map(m => `${m.h} – ${m.a} (${m.md.slice(8, 10)}.${m.md.slice(5, 7)}.)`).join(', ')}${l.length > 4 ? ` und ${l.length - 4} weitere` : ''}`), { luecke: true });
  if (kurz.length) throw Object.assign(new Error(`unvollständig, im Spielplan fehlen Spiele von ${kurz.slice(0, 3).map(t => `${t.n} (${zahl(t)} von ${t.pl})`).join(', ')}`), { luecke: true });
}

// Handball gibt es nur bei Oddspedia, also im Tab wie die Fußball-Ligen.
async function handball(wetten, R, alt) {
  if (!wetten.length) return;
  let tab;
  const warum = (l, e) => { for (const w of wetten.filter(w => !l || w.c.liga === l)) { R.fehlt[w.id] = e.message; if (e.brake) opBrems = true; } };
  try {
    tab = await openTab('https://oddspedia.com/de/handball'); opWaits = 0;
    let { opOdds = {} } = await local.get('opOdds');
    for (const k of new Set(wetten.map(w => w.c.liga))) try {
      const l = { ...HAND[k] }, W = wetten.filter(w => w.c.liga === k);
      await lstat(`Wochen-Update: ${l.name} …`);
      if (!l.ids) {
        await chrome.tabs.update(tab, { url: 'https://oddspedia.com/de/handball/' + l.land });
        let all = []; for (let i = 0; i < 20 && !all.length; i++) { await wait(700); all = await run(tab, 'Oddspedia', LZ.opIds).catch(() => []); }
        l.ids = [...new Set(all.filter(x => l.rx.test(nzl(x[1]))).map(x => x[0]))]; if (!l.ids.length) throw new Error('Liga bei Oddspedia nicht gefunden');
      }
      const ix = (tab, n) => { const i = LZ.teamIdx(n, tab); return i >= 0 && LZ.genau(n, tab[i].n) ? i : -1; };
      const D = await ligaDaten(tab, l, l.ids, opOdds, t => W.some(w => w.c.teams.some(n => ix(t, n) >= 0)));
      D.tab.forEach(t => { t.p = parseFloat(t.p); t.gd = parseFloat(t.gd) || 0; });
      const quelle = LZ.handTabelle(D);
      await ergaenze(tab, D, opOdds);
      const F = LZ.fit(D); if (!F?.seen) throw new Error('zu wenige Spielquoten');
      const S = LZ.simulate(D, F, l);
      for (const w of W) {
        const t = w.c.teams.map(n => ix(D.tab, n)), o = w.c.ohne ? ix(D.tab, w.c.ohne) : -1;
        if (t.some(i => i < 0) || w.c.ohne && o < 0) { warum(k, new Error('Team nicht gefunden')); continue; }
        let z = 0; for (let s = 0; s < S.NS; s++) if (t.some(i => S.RK[s * S.n + i] === (o >= 0 && S.RK[s * S.n + o] === 0 ? 1 : 0))) z++;
        R.p[w.id] = z / S.NS;
      }
      R.info.push(`${l.name}: vollständig, ${F.nobs} Oddspedia-Quoten${quelle}`);
    } catch (e) { warum(k, e); } finally { await local.set({ opOdds }); }
  } catch (e) { warum(null, e); }
  finally { if (tab) await chrome.tabs.remove(tab).catch(() => {}); }
}

// Prüfbericht als Datei in den eigenen Telegram-Chat
async function report(o) {
  const { token, chatId } = await local.get(['token', 'chatId']);
  const f = new FormData();
  f.append('chat_id', chatId); f.append('disable_notification', 'true');
  f.append('caption', 'Prüfbericht zum Langzeit-Scan. Schick ihn Claude, wenn Ligen fehlen.');
  f.append('document', new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' }), 'langzeit-pruefbericht.json');
  await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: f });
}

// Liga-Nummern bei Oddspedia stehen auf den Länderseiten. Sie ändern sich kaum, also zwei Wochen merken.
async function ligaIds(tab, need, names) {
  let { opIds = { at: 0, map: {} } } = await local.get('opIds');
  if (Date.now() - opIds.at > 14 * 864e5) opIds = { at: Date.now(), map: {} };
  const miss = need.filter(l => !opIds.map[l.key]?.length);
  if (!miss.length) return opIds.map;
  const poll = async f => { for (let i = 0; i < 12; i++) { const r = await run(tab, 'Oddspedia', f).catch(() => []); if (r.length) return r; await wait(700); } return []; };
  const links = await poll(LZ.opLinks);
  for (const land of [...new Set(miss.map(l => l.land))]) {
    const url = links.find(u => u.replace(/\/$/, '').split('/').pop().replace('oe', 'o').replace('ae', 'a').replace('ue', 'u').startsWith(land)) || 'https://oddspedia.com/de/fussball/' + land;
    await chrome.tabs.update(tab, { url });
    await wait(600);
    for (let i = 0; i < 40 && (await chrome.tabs.get(tab)).status !== 'complete'; i++) await wait(500);
    const all = await poll(LZ.opIds);
    for (const l of miss.filter(x => x.land === land)) { // Passende Namen zuerst, danach die übrigen Ligen der Seite: Entscheidend ist, wessen Teams passen.
      const e = [...new Set([...all.filter(x => LZ.ligaPasst(l, x[1])), ...all.filter(x => !LZ.istPokal(x[1]))].map(x => x[0]))].slice(0, 14); if (e.length) opIds.map[l.key] = e; names[l.land] = all.slice(0, 40).map(x => x.join(' ')); }
  }
  await local.set({ opIds });
  return opIds.map;
}

// Gleichnamige Ligen gibt es mehrfach („Bundesliga“). Richtig ist die, deren Teams auch bei den Anbietern stehen.
async function ligaDaten(tab, l, cand, cache, passt) {
  const base = '/api/v1/', q = '&language=de&geoCode=DE', get = urls => opGet(tab, urls);
  const su = c => `${base}getLeagueStandings?leagueId=${c}${q}`;
  // Teams entscheiden. Eine Kandidatin nach der anderen, damit keine unnötigen Abfragen entstehen.
  let hit = null, any = false;
  for (let k = 0; k < cand.length && hit?.[1].length !== l.n; k++) {
    const t = (await get([su(cand[k])]))[su(cand[k])] || [];
    if (t.length >= 8) { any = true; if (passt(t) && (!hit || t.length === l.n)) hit = [cand[k], t]; }
  }
  if (!hit) throw new Error(any ? 'Teams der Tabelle passen nicht zu den Wetten' : 'Tabelle nicht lesbar');
  const [id, tab1] = hit;
  if (cand.length > 1) { const { opIds } = await local.get('opIds'); if (opIds) { opIds.map[l.key] = [id]; await local.set({ opIds }); } }
  // Bei anderer Teamzahl als erwartet ist unklar, wie viele auf- und absteigen.
  if (tab1.length !== l.n) Object.assign(l, { rel: 0, up: 0 });
  const y = new Date(), since = `${y.getMonth() >= 6 ? y.getFullYear() : y.getFullYear() - 1}-07-01`;
  const mu = tab1.map(t => `${base}getTeamLastMatches?upcomingMatchesLimit=40&finishedMatchesLimit=40&type=all&teamId=${t.id}${q}`), mr = await get(mu);
  const lost = mu.filter(u => !mr[u]);
  if (lost.length) { await wait(1500); Object.assign(mr, await get(lost)); }
  // Jedes Spiel steht bei beiden Teams, ein fehlendes Team schadet also nicht.
  if (Object.keys(mr).length < mu.length - 1) throw new Error('Spielplan unvollständig');
  const ms = [...new Map(Object.values(mr).flat().filter(m => m.l == id && m.md > since).map(m => [m.id, m])).values()];
  { const { opPlan = {} } = await local.get('opPlan'), da = new Set(ms.map(m => m.id)); for (const m of opPlan[id] || []) if (!da.has(m.id) && m.md > since) ms.push(m); opPlan[id] = ms.filter(m => m.hs != null); await local.set({ opPlan }); }
  const iso = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10), from = iso(-100), to = iso(8);
  // Quoten beendeter Spiele ändern sich nicht mehr und werden nur einmal geholt.
  const want = ms.filter(m => m.md > from && m.md < to && !(cache[m.id]?.[4] && m.hs != null)), ou = m => `${base}getMatchMaxOddsByGroup?r=si&inplay=0&matchId=${m.id}&marketGroupId=1${q}`;
  // In Etappen, damit nach einer Pause nichts doppelt geholt wird.
  for (const g of chunk(want, 25)) { const or = await get(g.map(ou)); for (const m of g) { const o = or[ou(m)]; if (o) cache[m.id] = [...o, Date.now(), m.hs != null ? 1 : 0]; } }
  return { tab: tab1, ms, od: Object.fromEntries(ms.filter(m => cache[m.id]).map(m => [m.id, cache[m.id].slice(0, 3)])) };
}

// Ruhig abfragen: höchstens etwa zwei pro Sekunde. Bremst Oddspedia (429), wartet der Scanner und macht später weiter.
let opWaits = 0;
async function opGet(tab, urls) {
  const out = {};
  for (const g of chunk(urls, 5)) {
    let todo = g;
    for (;;) {
      const r = await run(tab, 'Oddspedia', LZ.opFetch, [todo]);
      Object.assign(out, r.res);
      if (!r.brake) break;
      if (++opWaits > 3) throw Object.assign(new Error('Oddspedia bremst'), { brake: true });
      await lstat(`Langzeit: Oddspedia bremst, Pause bis ${hm(Date.now() + Math.max(r.after * 1000, OP_PAUSE * opWaits))} Uhr …`);
      await wait(Math.max(r.after * 1000, OP_PAUSE * opWaits));
      todo = todo.filter(u => !(u in out));
      if (!todo.length) break;
    }
    await wait(OP_PACE);
  }
  return out;
}
