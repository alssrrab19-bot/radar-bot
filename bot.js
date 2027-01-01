import { readFileSync, writeFileSync } from 'node:fs';
import './engine.js';
const R = globalThis.Radar;
const read = (f, d) => { try { return JSON.parse(readFileSync(new URL(f, import.meta.url))); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const { TELEGRAM_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;
if (!token || !chat) { console.error('لازم TELEGRAM_TOKEN و TELEGRAM_CHAT_ID'); process.exit(1); }
const cfg = read('./config.json'), state = read('./state.json', { sent: null, day: '', offset: 0 });
const send = async texts => { for (const text of texts) await R.tg(token, 'sendMessage', { chat_id: chat, text, disable_notification: !!cfg.silent }); };
const save = () => writeFileSync(new URL('./state.json', import.meta.url), JSON.stringify(state));

/* هل طلبت «ملخص» من البوت؟ */
const updates = await R.tg(token, 'getUpdates', { offset: state.offset, timeout: 0 });
let asked = false;
for (const u of updates) { state.offset = u.update_id + 1; if (String(u.message?.chat.id) === chat.split('/')[0].trim() && /ملخص/.test(u.message.text || '')) asked = true; }

const symbols = await R.topSymbols(cfg.limit || 60);
if (Array.isArray(cfg.coins)) for (const c of cfg.coins) if (!symbols.includes(c)) symbols.push(c);
const { results, total, failed } = await R.scan(symbols, Object.keys(R.TFS));
console.log(`فحص ${total} طلب، تعذّر ${failed}، إشارات ${results.length}`);
if (failed > total / 2) { console.error('أغلب طلبات Binance فشلت'); process.exit(1); }
const match = results.filter(s => R.matches(s, cfg));

if (cfg.instant) {
  const seen = new Set(state.sent || []);
  const fresh = state.sent ? match.filter(s => !seen.has(R.sigId(s))) : [];
  if (fresh.length) await send(R.alertMessages(fresh));
  if (!state.sent) await send([`✅ البوت اشتغل. في ${match.length} إشارة حالياً، ومن هلأ رح يوصلك الجديد بس. اكتب «ملخص» بأي وقت.`]);
  state.sent = [...new Set([...seen, ...match.map(R.sigId)])].slice(-5000);
  save();
}
const local = new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone || 'UTC', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23' }).formatToParts(new Date());
const part = t => local.find(p => p.type === t).value;
const day = `${part('year')}-${part('month')}-${part('day')}`;
const due = cfg.daily != null && +part('hour') >= cfg.daily && state.day !== day;
if (asked || due) await send(R.summaryMessages(match));
if (due) state.day = day;
save();
