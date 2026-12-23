export async function telegram(token, method, body) {
  let r;
  try {
    r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
  } catch {
    throw new Error('Telegram ist nicht erreichbar. Prüf deine Internetverbindung.');
  }
  const j = await r.json().catch(() => ({}));
  if (j.ok) return j.result;
  if (r.status === 401 || r.status === 404) throw new Error('Der Token stimmt nicht. Kopier ihn nochmal komplett beim BotFather.');
  if (r.status === 403) throw new Error('Der Bot darf dir nicht schreiben. Öffne ihn in Telegram und tippe auf Starten.');
  throw new Error(`Telegram meldet: ${j.description || r.status}`);
}
