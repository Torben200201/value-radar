import { telegram } from './telegram.js';
import { readBet365 } from './bet365.js';

const $ = id => document.getElementById(id);

chrome.storage.local.get(['token', 'chatName']).then(s => {
  if (s.token) $('token').value = s.token;
  if (s.chatName) $('tstat').textContent = `Verbunden mit ${s.chatName}.`;
});

// Sofort merken: Das Popup schließt sich, sobald man woanders hinklickt.
// Ein anderer Token gehört zu einem anderen Bot, also Chat vergessen.
$('token').addEventListener('input', () => {
  chrome.storage.local.set({ token: $('token').value.trim() });
  chrome.storage.local.remove(['chatId', 'chatName', 'boardId']);
  $('tstat').textContent = '';
});

$('test').addEventListener('click', async () => {
  const out = $('tstat'), token = $('token').value.trim();
  if (!/^\d+:[\w-]{30,}$/.test(token)) {
    out.textContent = 'Das sieht nicht nach einem vollständigen Token aus.';
    return;
  }
  $('test').disabled = true;
  out.textContent = 'Verbinde …';
  try {
    let { chatId, chatName } = await chrome.storage.local.get(['chatId', 'chatName']);
    if (!chatId) {
      const updates = await telegram(token, 'getUpdates');
      const chat = updates.map(u => u.message?.chat).filter(c => c?.type === 'private').pop();
      if (!chat) throw new Error('Schreib deinem Bot in Telegram kurz „Hallo“ und klick dann nochmal.');
      chatId = chat.id;
      chatName = chat.first_name || chat.username || 'dir';
    }
    await telegram(token, 'sendMessage', {
      chat_id: chatId,
      text: '✅ Value-Radar ist verbunden.\n\nSo sieht ein Alarm aus (BEISPIEL, keine echte Wette):\n\n⚽ Bayern Meister (Bundesliga)\nWinamax 1,60 · Modell 75 % · EV +20 %\nLohnt sich bis Quote 1,34'
    });
    await chrome.storage.local.set({ token, chatId, chatName });
    out.textContent = `Verschickt an ${chatName}. Schau auf dein Handy.`;
  } catch (e) {
    out.textContent = e.message;
  } finally {
    $('test').disabled = false;
  }
});

// Nur Einträge, deren Name auf "src" endet: das ist der Programmcode der Scans.
// Login-Daten und alles andere im Speicher der Seite bleiben unberührt.
function readScripts() {
  const o = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (/src$/.test(k)) o[k] = localStorage.getItem(k);
  }
  return { host: location.hostname, scripts: o };
}

$('exp').addEventListener('click', async () => {
  const out = $('estat');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readScripts });
    const names = Object.keys(result.scripts);
    if (!names.length) {
      out.textContent = `Auf ${result.host} liegen keine Scan-Skripte.`;
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 1)], { type: 'application/json' }));
    a.download = `scan-skripte-${result.host}.json`;
    a.click();
    out.textContent = `${names.length} gespeichert: ${names.join(', ')}`;
  } catch {
    out.textContent = 'Auf dieser Seite geht das nicht. Öffne zuerst die Seite mit deinen Scans.';
  }
});

async function show() {
  const { on, status, top = [], chatId, lstatus } = await chrome.storage.local.get(['on', 'status', 'top', 'chatId', 'lstatus']);
  $('on').textContent = on ? 'Automatik ausschalten' : 'Automatik einschalten';
  $('on').disabled = $('now').disabled = $('lang').disabled = !chatId;
  $('lstat').textContent = lstatus ? `${new Date(lstatus.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}: ${lstatus.text}` : '';
  $('sstat').textContent = !chatId ? 'Verbinde zuerst Telegram.' : status
    ? `${new Date(status.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}: ${status.text}` : 'Noch kein Scan.';
  $('top').replaceChildren(...top.map(d => {
    const li = document.createElement('li');
    li.textContent = `${d.a} – ${d.b}: k80 ${d.k80}, X-Abw. ${d.xAbw.toLocaleString('de-DE')} %`;
    return li;
  }));
}
chrome.storage.onChanged.addListener(show);
show();

$('on').addEventListener('click', async () => {
  const { on } = await chrome.storage.local.get('on');
  chrome.runtime.sendMessage(on ? 'off' : 'on');
});
$('now').addEventListener('click', () => chrome.runtime.sendMessage('scan'));
$('lang').addEventListener('click', () => chrome.runtime.sendMessage('lang'));

// bet365: nur auf Klick, nur die gerade offene Seite.
$('b3').addEventListener('click', async () => {
  const out = $('b3stat');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!/^https:\/\/(www\.)?bet365\.(de|com)\//.test(tab.url || '')) throw new Error('Öffne zuerst bei bet365 die Seite mit den Torschützen-Quoten.');
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readBet365 });
    const n = Object.keys(result?.games || {}).length;
    if (!n) throw new Error('Keine Torschützen-Quoten gefunden. Die Spiele müssen auf der Seite aufgeklappt sein.');
    const { b3 } = await chrome.storage.local.get('b3');
    // Mehrere Seiten kurz nacheinander ergänzen sich, ältere Quoten fliegen raus.
    const keep = b3 && Date.now() - b3.at < 10 * 60000 ? b3 : { at: Date.now(), games: {} };
    await chrome.storage.local.set({ b3: { at: keep.at, games: { ...keep.games, ...result.games } } });
    out.textContent = `${n} Spiele übernommen${result.skipped ? `, ${result.skipped} nicht lesbar („Mehr anzeigen“ anklicken)` : ''}. Gilt 2 Stunden.`;
  } catch (e) { out.textContent = e.message; }
});
