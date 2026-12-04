{
'use strict';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arr = (v) => (Array.isArray(v) ? v : []);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (k) => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const LEVEL_XP = 300;

const CRITERIA = [
  ['answers', 'Answers it'], ['structure', 'Structure'], ['content', 'Covers key points'],
  ['insight', 'Insight and empathy'], ['medicine', 'Link to medicine'], ['delivery', 'Delivery'],
];
const FILLERS = ['um', 'uh', 'erm', 'er', 'like,', 'you know', 'kind of', 'sort of', 'basically', 'literally', 'i guess', 'and stuff', 'i mean'];
const CLICHES = ['taught me the importance', 'passion for', 'passionate about', "i've always wanted", 'always wanted to be', 'help people', 'invaluable', 'at the end of the day', 'i believe that', 'first and foremost', 'in conclusion', 'furthermore'];
const REFLECT = /\b(learn(ed|t)|realis(ed|e)|next time|would (do|change)|differently|looking back|showed me|made me (realise|think|more)|i('d| would) now)\b/i;

/* ---------- state ---------- */
const BLANK = { v: 1, updated: 0, xp: 0, days: {}, interview: '', remind: '19:00', cards: {}, attempts: [], fwRead: '', uni: 'general', deck: null, deckOff: [] };
let S = { ...BLANK };
try { const raw = localStorage.getItem('mmi-state'); if (raw) S = { ...BLANK, ...JSON.parse(raw) }; } catch (e) {}
let C = { manchester: {}, frameworks: [], stations: [], stories: [], phrases: [], flashcards: [], lawNotes: [] };
let BASE = null, IV = null, NATION = 'uk';
const PACKS = {};
let DECKS = null; /* extra decks from decks/index.json: [{ id, name, flashcards, stations }] */
const UNIS = [['general', 'General'], ['qmul', 'QMUL'], ['edinburgh', 'Edinburgh'], ['manchester', 'Manchester'], ['st-andrews', 'St Andrews']];
const uniId = () => (UNIS.some((u) => u[0] === S.uni) ? S.uni : 'general');
const uniName = () => UNIS.find((u) => u[0] === uniId())[1];

function save() {
  S.updated = Date.now();
  try { localStorage.setItem('mmi-state', JSON.stringify(S)); } catch (e) {}
  window.MMISync?.changed();
}
function today() { const t = (S.days[dayKey()] ||= { xp: 0, stations: 0, cards: 0, deck: 0 }); t.deck ??= 0; return t; }
/* a day counts when the 40-card deck is finished or a station is done; days from before the deck existed count by XP */
const dayCounts = (d) => !!d && (d.deckDone || d.stations > 0 || (!('deck' in d) && d.xp > 0));
function gain(xp, what) {
  const lvl = Math.floor(S.xp / LEVEL_XP);
  S.xp += xp; const t = today(); t.xp += xp; if (what) t[what] = (t[what] || 0) + 1;
  save(); renderToday();
  if (Math.floor(S.xp / LEVEL_XP) > lvl) toast(`Level ${Math.floor(S.xp / LEVEL_XP) + 1}! Keep going.`);
}
function streak() {
  let n = 0, d = new Date();
  if (!dayCounts(S.days[dayKey(d)])) d = addDays(d, -1);
  while (dayCounts(S.days[dayKey(d)])) { n++; d = addDays(d, -1); }
  return n;
}
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------- routing ---------- */
const VIEWS = ['today', 'mock', 'type', 'learn'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today';
  for (const n of VIEWS) $('#v-' + n).hidden = n !== v;
  document.querySelectorAll('nav.tabs a').forEach((a) => (a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (v === 'today') renderToday();
  if (v === 'learn') renderCard();
  if (v === 'type' && !ty && C.stations.length) { let id = ''; try { id = localStorage.getItem('mmi-ty-id') || ''; } catch (e) {} tyOpen(C.stations.find((s) => s.id === id) || tyPick()); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ---------- today ---------- */
function daysLeft() {
  if (!S.interview) return null;
  return Math.round((parseDay(S.interview) - parseDay(dayKey())) / 864e5);
}
function renderToday() {
  const dl = daysLeft();
  $('#iDate').value = S.interview || '';
  $('#cdNum').textContent = dl == null ? '–' : dl < 0 ? 'Done' : String(dl);
  const iv = uniId() === 'general' ? 'interview' : `${uniName()} interview`;
  $('#cdLabel').textContent = dl == null ? 'Set your interview date to start the countdown' : dl === 0 ? 'Your interview is today. You have prepared for this.' : dl === 1 ? `Day until your ${iv}` : `Days until your ${iv}`;
  $('#pillCount').textContent = dl == null ? 'Set your date' : dl < 0 ? 'Interview done' : `${dl} day${dl === 1 ? '' : 's'} to go`;
  const st = streak();
  $('#stStreak').textContent = st;
  $('#stLevel').textContent = Math.floor(S.xp / LEVEL_XP) + 1;
  $('#stStations').textContent = S.attempts.length;
  const into = S.xp % LEVEL_XP;
  $('#xpLabel').textContent = `${S.xp} XP`;
  $('#xpNext').textContent = `${LEVEL_XP - into} XP to level ${Math.floor(S.xp / LEVEL_XP) + 2}`;
  $('#xpFill').style.width = (into / LEVEL_XP * 100) + '%';
  const start = addDays(new Date(), -27);
  $('#ribbon').innerHTML = Array.from({ length: 28 }, (_, i) => {
    const d = addDays(start, i), k = dayKey(d), day = S.days[k], x = day?.xp || 0;
    return `<i class="${dayCounts(day) ? (day.deckDone && day.stations ? 'on big' : 'on') : ''}${i === 27 ? ' today' : ''}" title="${esc(k)}: ${x} XP"></i>`;
  }).join('');
  const t = S.days[dayKey()] || {}, dk = deckState();
  $('#deckNum').textContent = `${dk.done} / ${dk.target}`;
  $('#deckFill').style.width = (dk.target ? dk.done / dk.target * 100 : 0) + '%';
  const plan = [
    [t.stations >= 1, `Do one mock station${t.stations ? ` (${t.stations} done)` : ''}`, '#mock'],
    [dk.complete, `Daily deck: ${dk.done} of ${dk.target} cards`, '#learn'],
    [S.fwRead === dayKey(), 'Read one framework card', '#learn'],
  ];
  $('#plan').innerHTML = plan.map(([done, txt, href]) => `<li class="${done ? 'done' : ''}"><span class="tick">${done ? '✓' : ''}</span><span>${esc(txt)}</span><a href="${href}">${done ? 'More' : 'Go'}</a></li>`).join('');
  $('#hist').innerHTML = S.attempts.length ? S.attempts.slice(-6).reverse().map((a) =>
    `<li><span>${esc(a.title)}<br><small class="mut">${esc(a.date)}${a.follow ? ' · follow-up' : ''}</small></span><b>${esc(a.score)} / ${esc(a.max)}</b></li>`).join('')
    : '<li><span class="mut">No stations yet. Your first one takes about 7 minutes.</span></li>';
  const sums = {}, cnt = {};
  for (const a of S.attempts) for (const [k] of CRITERIA) if (a.marks && a.marks[k] != null) { sums[k] = (sums[k] || 0) + a.marks[k]; cnt[k] = (cnt[k] || 0) + 1; }
  $('#avgs').innerHTML = CRITERIA.map(([k, lab]) => {
    const av = cnt[k] ? sums[k] / cnt[k] : null;
    return `<div class="crit"><span>${lab}</span><span class="bar"><i style="width:${av == null ? 0 : av / 2 * 100}%"></i></span><em>${av == null ? '–' : av.toFixed(1)}</em></div>`;
  }).join('') + '<p class="mut small">Each out of 2.</p>';
  $('#rTime').value = S.remind || '19:00';
  updateCal();
}
$('#iDate').addEventListener('change', (e) => { S.interview = e.target.value; save(); renderToday(); });
$('#rTime').addEventListener('change', (e) => { S.remind = e.target.value || '19:00'; save(); updateCal(); });

/* ---------- reminders ---------- */
function calRange() {
  const [h, m] = (S.remind || '19:00').split(':').map(Number);
  let d = new Date(); d.setHours(h, m, 0, 0);
  if (d < new Date()) d = addDays(d, 1);
  const end = S.interview ? parseDay(S.interview) : addDays(d, 30);
  const f = (x) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
  const until = `${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}T235900`;
  return { start: f(d), stop: f(new Date(d.getTime() + 20 * 60000)), until };
}
function updateCal() {
  const r = calRange();
  const u = new URL('https://calendar.google.com/calendar/render');
  u.searchParams.set('action', 'TEMPLATE');
  u.searchParams.set('text', 'MMI practice: one station + flashcards');
  u.searchParams.set('dates', `${r.start}/${r.stop}`);
  u.searchParams.set('recur', `RRULE:FREQ=DAILY;UNTIL=${r.until}`);
  u.searchParams.set('details', 'Open MMI Room: one mock station and your due flashcards. 20 minutes.');
  $('#gcal').href = u.toString();
}
function icsText() {
  const r = calRange();
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MMI Room//EN', 'BEGIN:VEVENT', `UID:mmi-room-daily-${r.start}@mmi-room`,
    `DTSTAMP:${r.start}`, `DTSTART:${r.start}`, `DTEND:${r.stop}`, `RRULE:FREQ=DAILY;UNTIL=${r.until}`,
    'SUMMARY:MMI practice: one station + flashcards', 'DESCRIPTION:Open MMI Room. One mock station and your due flashcards. 20 minutes.',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:MMI practice time', 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
$('#icsSave').addEventListener('click', () => {
  try {
    const u = URL.createObjectURL(new Blob([icsText()], { type: 'text/calendar' }));
    const l = document.createElement('a'); l.href = u; l.download = 'mmi-daily-reminder.ics'; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
    $('#icsMsg').textContent = 'Open the file to add the daily event to your calendar.';
  } catch (e) { $('#icsMsg').textContent = 'Saving failed. Use Google Calendar, or Copy .ics text.'; }
});
$('#icsCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(icsText()); $('#icsMsg').textContent = 'Copied. Paste into a file named reminder.ics and open it.'; }
  catch (e) { $('#icsMsg').textContent = 'Copy was blocked by the browser.'; }
});

/* ---------- mock ---------- */
let typeFilter = 'All', run = null, tick = 0, rec = null;
const TYPE_LABEL = { nhs: 'NHS', gmc: 'GMC', roleplay: 'Role-play', data: 'Data and calculation', qmul: 'QMUL', 'st-andrews': 'St Andrews', 'st andrews': 'St Andrews', ai: 'AI', amr: 'AMR', nice: 'NICE', 'nhs scotland': 'NHS Scotland', 'scots law': 'Scots law', 'social care': 'Social care', 'public health': 'Public health' };
const tl = (t) => (t === 'why' ? `Why ${uniName()}` : null) || TYPE_LABEL[String(t || '').toLowerCase()] || (String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1));
function fwById(id) { return C.frameworks.find((f) => f.id === id || f.name === id); }
function renderPick() {
  const types = ['All', ...new Set(C.stations.map((s) => s.type).filter(Boolean))];
  $('#typeChips').innerHTML = types.map((t) => `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === typeFilter}">${esc(t === 'All' ? 'All' : tl(t))}</button>`).join('');
  const done = new Map(); for (const a of S.attempts) if (!a.follow) done.set(a.id, Math.max(done.get(a.id) ?? -1, a.score));
  const list = C.stations.filter((s) => typeFilter === 'All' || s.type === typeFilter);
  $('#stList').innerHTML = list.length ? list.map((s) => `<button class="panel" style="text-align:left;display:block;color:var(--ink);background:var(--card);border-color:var(--line);font-weight:400" data-s="${esc(s.id)}">
    <span class="mut small">${esc(tl(s.type))}${done.has(s.id) ? ` · best ${esc(done.get(s.id))}/12` : ''}</span><h3 style="margin:4px 0">${esc(s.title)}</h3><span class="small mut">${esc(String(s.prompt || '').slice(0, 110))}${String(s.prompt || '').length > 110 ? '…' : ''}</span></button>`).join('')
    : '<p class="mut">No stations loaded yet.</p>';
}
$('#typeChips').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { typeFilter = b.dataset.t; renderPick(); } });
$('#stList').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) startStation(C.stations.find((s) => s.id === b.dataset.s)); });
$('#randBtn').addEventListener('click', () => {
  const list = C.stations.filter((s) => typeFilter === 'All' || s.type === typeFilter);
  if (list.length) startStation(list[Math.floor(Math.random() * list.length)]);
});
function show(stage) { for (const id of ['stPick', 'stRun', 'stFb']) $('#' + id).hidden = id !== stage; window.scrollTo(0, 0); }
function startStation(st, follow) {
  if (!st) return;
  run = { st, follow: follow || '', phase: 'read' };
  $('#runType').textContent = follow ? 'Follow-up' : (tl(st.type) || 'Station');
  $('#runTitle').textContent = st.title || '';
  $('#runPrompt').textContent = follow || st.prompt || '';
  const fw = fwById(st.framework);
  const stories = arr(st.storyIds).map((id) => C.stories.find((x) => x.id === id)).filter(Boolean);
  $('#runHelpBody').innerHTML = (fw ? `<p><b>${esc(fw.name)}</b>: ${arr(fw.steps).map((x) => esc(x.label)).join(' → ')}</p>` : '<p class="mut">No framework set.</p>') +
    (arr(st.mustCover).length ? '<p><b>Examiners look for:</b></p><ul>' + arr(st.mustCover).map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '') +
    (stories.length ? '<p><b>Stories:</b></p><ul>' + stories.map((x) => `<li>${esc(x.label)}: ${esc(x.summary)}</li>`).join('') + '</ul>' : '');
  $('#runHelp').open = false;
  $('#ans').value = '';
  $('#ansBox').hidden = true; $('#skipRead').hidden = false;
  show('stRun');
  const r = follow ? 0 : Number($('#tRead').value);
  if (r > 0) countdown(r, 'reading', beginAnswer); else beginAnswer();
}
function countdown(sec, label, done) {
  clearInterval(tick);
  const end = Date.now() + sec * 1000, total = sec;
  $('#clockLbl').textContent = label;
  $('#arc').style.stroke = label === 'reading' ? 'var(--g)' : 'var(--co)';
  const draw = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    $('#clockNum').textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
    $('#arc').style.strokeDashoffset = String(276.46 * (1 - left / total));
    if (left <= 0) { clearInterval(tick); done && done(); }
  };
  draw(); tick = setInterval(draw, 250);
}
function beginAnswer() {
  run.phase = 'answer';
  $('#skipRead').hidden = true; $('#ansBox').hidden = false;
  $('#ansLbl').textContent = run.follow ? 'Answer the follow-up' : 'Your answer';
  const sec = run.follow ? 90 : Number($('#tAns').value);
  countdown(sec, 'answering', () => { $('#clockLbl').textContent = "time's up"; toast("Time's up. Finish your sentence, then mark it."); });
  $('#ans').focus({ preventScroll: true });
}
$('#skipRead').addEventListener('click', () => { if (run) beginAnswer(); });
$('#quitBtn').addEventListener('click', () => { clearInterval(tick); stopMic(); show('stPick'); renderPick(); });
$('#ans').addEventListener('input', () => { try { localStorage.setItem('mmi-draft', $('#ans').value); } catch (e) {} });

/* speech: browser speech if Safari offers it, keyboard mic always */
let listening = false, base = '';
function setMic(on) { listening = on; $('#micBtn').setAttribute('aria-pressed', String(on)); $('#micBtn').textContent = on ? 'Stop' : 'Speak'; }
function appendText(t) { const a = $('#ans'); base = (base ? base.replace(/\s*$/, ' ') : '') + t.trim(); a.value = base; }
$('#micBtn').addEventListener('click', () => {
  if (listening) { stopMic(); return; }
  base = $('#ans').value;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  try {
    rec = new SR(); rec.lang = 'en-GB'; rec.continuous = true; rec.interimResults = true;
    rec.onresult = (ev) => { let fin = '', mid = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else mid += r[0].transcript; } if (fin) appendText(fin); $('#ans').value = base + (mid ? ' ' + mid : ''); };
    rec.onerror = () => { $('#micMsg').textContent = 'Speech is not available here. Tap the mic on your keyboard, or type.'; $('#micBtn').hidden = true; setMic(false); };
    rec.onend = () => setMic(false);
    rec.start(); setMic(true);
  } catch (e) { $('#micMsg').textContent = 'Speech is not available here. Use your keyboard mic key or type.'; }
});
function stopMic() { if (!listening) return; setMic(false); try { rec?.stop(); } catch (e) {} }

/* ---------- grading ----------
   grade(answer, station, follow): Gemini marking with the user's own key (localStorage only, never synced).
   Resolves to { g:{marks,wentWell,change,framework,rephrased,medicineLink,followUp}, m, notes, score },
   or null (no key / offline / error) so markAnswer falls back to the self-check. */
const AI_KEY = 'mmi-gemini-key', AI_MODEL = 'gemini-3.5-flash-lite';
const aiKey = () => { try { return localStorage.getItem(AI_KEY) || ''; } catch (e) { return ''; } };
let aiLastErr = '';
async function gemini(prompt, key, ms = 25000) {
  if (!navigator.onLine) throw { code: 'offline' };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  let r;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
    });
  } catch (e) { throw { code: ctl.signal.aborted ? 'timeout' : 'offline' }; } finally { clearTimeout(t); }
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = j?.error?.message || '', st = j?.error?.status || '';
    if (r.status === 429 || st === 'RESOURCE_EXHAUSTED') throw { code: 'rate' };
    if (r.status === 401 || r.status === 403 || /api key/i.test(msg)) throw { code: 'badkey' };
    throw { code: 'http', msg: msg || 'HTTP ' + r.status };
  }
  const text = (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw { code: 'http', msg: 'Empty reply' + (j?.promptFeedback?.blockReason ? ' (' + j.promptFeedback.blockReason + ')' : '') };
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
}
const AI_ERR = { offline: 'No signal, so you get the self-check instead.', timeout: 'Gemini took too long, so you get the self-check.', badkey: 'Gemini rejected the key. Check it in AI marking on Today.', rate: 'Gemini rate limit reached. Wait a minute; self-check for now.' };
const aiErrText = (e) => AI_ERR[e?.code] || `Gemini error${e?.msg ? ': ' + e.msg : ''}. Using the self-check.`;
async function grade(answer, station, follow) {
  aiLastErr = ''; const key = aiKey(); if (!key) return null;
  const fw = fwById(station.framework);
  const prompt = `You are an experienced UK medical school MMI examiner. Mark the candidate's answer strictly but kindly.
Station type: ${station.type || ''}
Question: ${follow ? 'Follow-up: ' + follow + ' (station: ' + station.prompt + ')' : station.prompt}
Examiner checklist: ${arr(station.mustCover).join('; ') || 'none'}
Suggested framework: ${fw ? fw.name + ' (' + arr(fw.steps).map((s) => s.label).join(', ') + ')' : 'any clear structure'}
Candidate answer: """${answer.slice(0, 6000)}"""
Score each criterion 0, 1 or 2: answers (answers the question asked), structure, content (covers key points), insight (insight and empathy), medicine (link to medicine), delivery (concise, no fillers or cliches).
Do not invent experiences for the candidate; in the rephrased answer only reuse what they said, with clear signposting.
Reply with JSON only: {"marks":{"answers":0,"structure":0,"content":0,"insight":0,"medicine":0,"delivery":0},"wentWell":["..."],"change":["..."],"framework":"framework name","rephrased":"a better 150-220 word version with signposting","medicineLink":"one or two sentences","followUp":"one follow-up question"}`;
  let g;
  try { g = await gemini(prompt, key); } catch (e) { aiLastErr = aiErrText(e); return null; }
  const marks = {}; for (const [k] of CRITERIA) marks[k] = Math.max(0, Math.min(2, Math.round(Number(g?.marks?.[k]) || 0)));
  const { m, notes } = moderate(marks, answer, station);
  return { g: { ...g, wentWell: arr(g.wentWell), change: arr(g.change) }, m, notes, score: CRITERIA.reduce((a, [k]) => a + m[k], 0) };
}
function renderAi(msg, kind) {
  const k = aiKey(); $('#aiKey').value = ''; $('#aiKey').placeholder = k ? 'Saved (…' + k.slice(-4) + ')' : 'AIza…';
  $('#aiMsg').textContent = msg ?? (k ? 'Key saved. Mock and Type it use Gemini marking.' : 'No key: self-check marking.');
  $('#aiMsg').className = 'small ' + (kind || 'mut');
}
/* the key syncs to the user's own Supabase rows (owner-only by row-level security) as record secret:gemini */
const aiSet = (v) => { try { if (v) localStorage.setItem(AI_KEY, v); else localStorage.removeItem(AI_KEY); } catch (e) {} window.MMISync?.changed(); };
$('#aiSave').addEventListener('click', () => { const v = $('#aiKey').value.trim(); if (!v) { renderAi('Paste a key first.', 'bad'); return; } aiSet(v); renderAi(); });
$('#aiClear').addEventListener('click', () => { aiSet(''); renderAi(window.MMISync?.user() ? 'Key forgotten here and on your other signed-in devices.' : 'Key removed from this device.'); });
$('#aiTest').addEventListener('click', async () => {
  const v = $('#aiKey').value.trim() || aiKey(); if (!v) { renderAi('Paste a key first.', 'bad'); return; }
  $('#aiMsg').textContent = 'Testing…';
  try { await gemini('Reply with JSON only: {"ok":true}', v, 15000); if (v !== aiKey()) aiSet(v); renderAi('Key works. Saved on this device.', 'ok'); }
  catch (e) { renderAi({ offline: 'No signal. Try again when online.', timeout: 'No reply in time. Try again.', badkey: 'That key was rejected. Copy it again from aistudio.google.com/apikey.', rate: 'Key works but the rate limit is reached. Wait a minute.' }[e.code] || 'Error: ' + (e.msg || 'unknown'), e.code === 'rate' ? 'mut' : 'bad'); }
});
renderAi();
function moderate(marks, answer, st) {
  const m = { ...marks }, notes = [];
  const lower = ' ' + answer.toLowerCase().replace(/[.!?]/g, ' ') + ' ';
  const fillers = FILLERS.filter((f) => lower.includes(' ' + f.replace(',', '') + ' ') || lower.includes(' ' + f));
  const cliches = CLICHES.filter((c) => lower.includes(c));
  const issues = [...new Set([...fillers.map((f) => f.replace(',', '')), ...cliches])];
  if (issues.length && m.delivery > (issues.length >= 3 ? 0 : 1)) { m.delivery = issues.length >= 3 ? 0 : 1; notes.push('Delivery capped for: ' + issues.map((x) => `"${x}"`).join(', ')); }
  if (/personal|motivation|experience|teamwork|leadership/i.test(st.type || '') && !REFLECT.test(answer) && m.insight > 1) { m.insight = 1; notes.push('Insight capped: no clear "what I learned or would change".'); }
  const words = answer.trim().split(/\s+/).length;
  if (words < 60 && m.content > 1) { m.content = 1; notes.push(`Content capped: only ${words} words.`); }
  return { m, notes };
}
/* offline delivery hints for the self-check (no marks changed) */
function autoNotes(answer, st) {
  const lower = ' ' + answer.toLowerCase().replace(/[.!?]/g, ' ') + ' ', out = [];
  const issues = [...new Set([...FILLERS.filter((f) => lower.includes(' ' + f.replace(',', '') + ' ')).map((f) => f.replace(',', '')), ...CLICHES.filter((c) => lower.includes(c))])];
  if (issues.length) out.push('Cut: ' + issues.map((x) => `"${x}"`).join(', ') + '.');
  if (/personal|motivation|experience|teamwork|leadership/i.test(st.type || '') && !REFLECT.test(answer)) out.push('Add what you learned or would do differently.');
  const w = answer.trim().split(/\s+/).length;
  if (w < 60) out.push(`Only ${w} words: aim for 150 to 220.`);
  return out;
}
const vsHtml = (prev, now) => `<div class="vs">${prev == null ? '' : `<div><span class="mut small">Before</span><br><b>${esc(prev)}</b><span class="mut">/12</span></div><div aria-hidden="true">→</div>`}<div class="now"><span class="mut small">${prev == null ? 'Score' : 'Now'}</span><br><b>${esc(now)}</b><span class="mut">/12</span></div>${prev == null ? '' : `<span class="${now > prev ? 'ok' : now < prev ? 'bad' : 'mut'}">${now > prev ? `+${now - prev}` : now < prev ? now - prev : 'same'}</span>`}</div>`;
const listHtml = (xs) => arr(xs).map((x) => `<li>${esc(x)}</li>`).join('');
/* the station's own reference material: model answer, framework steps, signposts, medicine link */
function refHtml(st, sayText, fwName, medText) {
  const fw = fwById(st.framework);
  return `${sayText ? `<h3 style="margin-top:0">Say it like this ${fwName ? `<span class="mut small">(${esc(fwName)})</span>` : ''}</h3><div class="say">${esc(sayText)}</div><div class="row" style="margin-top:8px"><button class="ghost" data-copy>Copy</button></div>` : ''}
    <h3 ${sayText ? '' : 'style="margin-top:0"'}>Model answer</h3><div class="say">${esc(st.modelAnswer || 'No model answer for this station.')}</div>
    ${fw ? `<h3>Framework: ${esc(fw.name)}</h3><ol>${arr(fw.steps).map((s) => `<li><b>${esc(s.label)}</b>: ${esc(s.say)}</li>`).join('')}</ol>` : ''}
    ${fw && arr(fw.signposts).length ? `<h3>Signposting phrases</h3><ul>${listHtml(fw.signposts)}</ul>` : ''}
    <h3>Link it to medicine</h3><p>${esc(medText || st.medicineLink || '—')}</p>`;
}
/* runs one marking: Claude first, self-check if that fails. onScore(score, marks, typed) records it once. */
async function markAnswer({ box, ref, st, answer, follow, prev, onScore, onFollow }) {
  ref.innerHTML = ''; if (aiKey()) box.innerHTML = '<p class="mut">Gemini is marking…</p>';
  let r = null;
  try { r = await grade(answer, st, follow); } catch (e) { r = null; }
  if (r) {
    box.innerHTML = vsHtml(prev, r.score) + `<p class="mut">${r.score >= 10 ? 'Interview-ready. Polish the small things.' : r.score >= 7 ? 'Solid. The fixes below lift it to a top band.' : 'A good start. Work on the first fix, then try again.'}</p>` +
      CRITERIA.map(([k, lab]) => `<div class="crit"><span>${lab}</span><span class="bar"><i style="width:${r.m[k] * 50}%"></i></span><em>${r.m[k]}/2</em></div>`).join('') +
      `<p class="notes">${esc(r.notes.join(' '))}</p><h3>What went well</h3><ul>${listHtml(r.g.wentWell)}</ul><h3>What to change</h3><ul>${listHtml(r.g.change)}</ul>` +
      (arr(st.mustCover).length ? `<h3>Examiner's checklist</h3><ul>${listHtml(st.mustCover)}</ul>` : '');
    ref.innerHTML = refHtml(st, r.g.rephrased, r.g.framework, r.g.medicineLink);
    onFollow(r.g.followUp || arr(st.followups)[0] || '');
    onScore(r.score, r.m);
    return;
  }
  const must = arr(st.mustCover), notes = autoNotes(answer, st);
  box.innerHTML = (aiLastErr ? `<p class="small bad">${esc(aiLastErr)}</p>` : '') + `<h3>Tick what you covered</h3><p class="small mut">Compare with the model answer, then tick each point you really made.</p>` +
    (must.length ? `<ul class="check">${must.map((x, i) => `<li><label><input type="checkbox" data-i="${i}"><span>${esc(x)}</span></label></li>`).join('')}</ul>` : '<p class="mut">No checklist for this station. Compare with the model answer, then pick a score.</p>') +
    (must.length ? '' : `<label class="small mut">Your score <select data-own>${Array.from({ length: 13 }, (_, i) => `<option>${i}</option>`).join('')}</select></label>`) +
    `<div data-live></div>${notes.length ? `<p class="notes">${esc(notes.join(' '))}</p>` : ''}<div class="row"><button data-save>Save score</button></div>`;
  ref.innerHTML = refHtml(st, '', '', '');
  onFollow(arr(st.followups)[0] || '');
  const calc = () => must.length ? Math.round(12 * box.querySelectorAll('input[data-i]:checked').length / must.length) : Number(box.querySelector('[data-own]').value);
  const live = () => { box.querySelector('[data-live]').innerHTML = vsHtml(prev, calc()); };
  box.addEventListener('change', live); live();
  box.querySelector('[data-save]').addEventListener('click', (e) => {
    e.target.disabled = true; e.target.textContent = 'Saved';
    box.querySelectorAll('input,select').forEach((x) => { x.disabled = true; });
    onScore(calc(), null);
  }, { once: true });
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.parentElement.previousElementSibling.textContent); toast('Copied'); } catch (x) { toast('Copy blocked'); }
});
function record(st, score, marks, follow, typed) {
  S.attempts.push({ at: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, id: st.id, title: st.title, date: dayKey(), score, max: 12, marks: marks || null, follow: !!follow, typed: !!typed, self: !marks });
  if (S.attempts.length > 200) S.attempts = S.attempts.slice(-200);
  const xp = 20 + Math.round(score / 12 * 30); gain(xp, follow ? null : 'stations'); toast(`+${xp} XP`);
}
$('#submitBtn').addEventListener('click', () => {
  const answer = $('#ans').value.trim();
  if (answer.split(/\s+/).length < 8) { toast('Say or type a bit more first.'); return; }
  stopMic(); clearInterval(tick);
  const { st, follow } = run;
  show('stFb');
  $('#fbTitle').textContent = (follow ? 'Follow-up: ' : '') + st.title;
  $('#fbAns').textContent = answer;
  $('#fbFollow').textContent = ''; $('#doFollow').disabled = true;
  const last = [...S.attempts].reverse().find((a) => a.id === st.id && !!a.follow === !!follow);
  try { localStorage.removeItem('mmi-draft'); } catch (e) {}
  markAnswer({ box: $('#fbCheck'), ref: $('#fbRef'), st, answer, follow, prev: last ? last.score : null,
    onFollow: (fu) => { $('#fbFollow').textContent = fu; $('#doFollow').disabled = !fu; },
    onScore: (score, marks) => record(st, score, marks, follow, false) });
});
$('#doFollow').addEventListener('click', () => startStation(run.st, $('#fbFollow').textContent));

/* ---------- Type it: typed answers, no timer pressure, try again to beat your score ---------- */
let ty = null, tyTick = 0;
const TY_KEY = 'mmi-ty-draft';
function tyPick(exclude) {
  const list = C.stations.filter((s) => s.id !== exclude);
  return list[Math.floor(Math.random() * list.length)] || C.stations[0];
}
function tyOpen(st, keepFb) {
  if (!st) { $('#tyQ').textContent = 'No stations loaded yet.'; return; }
  const prev = ty && ty.st.id === st.id ? ty : null;
  ty = { st, scores: prev ? prev.scores : [], last: prev ? prev.last : '' };
  $('#tyType').textContent = tl(st.type) || 'Station';
  $('#tyTitle').textContent = st.title || '';
  $('#tyQ').textContent = st.prompt || '';
  let draft = '';
  try { const d = JSON.parse(localStorage.getItem(TY_KEY) || 'null'); if (d && d.id === st.id) draft = d.text || ''; } catch (e) {}
  $('#tyAns').value = draft;
  tyCount();
  $('#tyFb').hidden = true;
  $('#tyLast').hidden = !(keepFb && ty.last);
  $('#tyLastText').textContent = ty.last;
  $('#tyLast').open = false;
  $('#tyMsg').textContent = '';
  tyTimer();
  try { localStorage.setItem('mmi-ty-id', st.id); } catch (e) {}
}
function tyCount() { const n = $('#tyAns').value.trim().split(/\s+/).filter(Boolean).length; $('#tyWords').textContent = `${n} word${n === 1 ? '' : 's'}${n ? ` · about ${Math.max(1, Math.round(n / 130 * 60))} s spoken` : ''}`; }
function tyTimer() {
  clearInterval(tyTick); const sec = Number($('#tyTime').value);
  if (!sec) { $('#tyClock').textContent = ''; return; }
  const end = Date.now() + sec * 1000;
  const draw = () => { const l = Math.max(0, Math.round((end - Date.now()) / 1000)); $('#tyClock').textContent = l ? `${Math.floor(l / 60)}:${pad(l % 60)} left` : "Time's up (keep going if you like)"; if (!l) clearInterval(tyTick); };
  draw(); tyTick = setInterval(draw, 1000);
}
$('#tyTime').addEventListener('change', tyTimer);
$('#tyAns').addEventListener('input', () => { tyCount(); try { localStorage.setItem(TY_KEY, JSON.stringify({ id: ty?.st.id, text: $('#tyAns').value })); } catch (e) {} });
const tyNextQ = () => { const id = ty?.st.id; ty = null; tyOpen(tyPick(id)); window.scrollTo(0, 0); };
$('#tyNext').addEventListener('click', tyNextQ);
$('#tyNext2').addEventListener('click', tyNextQ);
$('#tyAgain').addEventListener('click', () => { tyOpen(ty.st, true); $('#tyAns').focus(); window.scrollTo(0, 0); });
$('#tySubmit').addEventListener('click', () => {
  const answer = $('#tyAns').value.trim();
  if (!ty || answer.split(/\s+/).length < 8) { toast('Type a bit more first.'); return; }
  clearInterval(tyTick);
  const cur = ty, prev = cur.scores.length ? cur.scores[cur.scores.length - 1] : null;
  cur.last = answer;
  $('#tyFb').hidden = false; $('#tyLast').hidden = true;
  try { localStorage.removeItem(TY_KEY); } catch (e) {}
  markAnswer({ box: $('#tyCheck'), ref: $('#tyRef'), st: cur.st, answer, follow: '', prev, onFollow: () => {},
    onScore: (score, marks) => { cur.scores.push(score); record(cur.st, score, marks, '', true); } });
  $('#tyFb').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#again').addEventListener('click', () => startStation(run.st));
$('#next').addEventListener('click', () => { const l = C.stations.filter((s) => s.id !== run.st.id); startStation(l[Math.floor(Math.random() * l.length)] || run.st); });

/* ---------- flashcards: SM-2 scheduling (Anki-style) + a daily deck of 40 ---------- */
const GAPS = [0, 1, 3, 7, 14];
const DAILY = 40;
const RATES = [['Again', 1], ['Hard', 2], ['Good', 3], ['Easy', 4]];
let topic = 'Daily', cur = null, flipped = false;
const cardKey = (c) => { let h = 0; for (const ch of c.front + '|' + c.topic) h = (h * 31 + ch.charCodeAt(0)) | 0; return 'c' + (h >>> 0).toString(36); };
function roundRobin(a, b) { const out = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) out.push(a[i]); if (i < b.length) out.push(b[i]); } return out; }
/* card memory: { due, ivl (days), ease, reps, lapses, first }; older Leitner records ({ box }) are read as an interval */
function mem(k) {
  const m = S.cards[k]; if (!m) return null;
  if (m.ivl == null) { m.ivl = GAPS[m.box || 0] || 0; m.ease = 2.5; m.reps = m.box || 0; m.lapses = 0; }
  return m;
}
/* SM-2 as Anki does it: Again resets to today, Hard ×1.2, Good ×ease, Easy ×ease×1.3; ease moves -0.2/-0.15/0/+0.15, floor 1.3 */
function schedule(m, r) {
  const ivl = m?.ivl || 0, ease = m?.ease || 2.5;
  if (r === 1) return { ivl: 0, ease: Math.max(1.3, ease - 0.2) };
  if (r === 2) return { ivl: ivl === 0 ? 1 : Math.max(ivl + 1, Math.round(ivl * 1.2)), ease: Math.max(1.3, ease - 0.15) };
  if (r === 3) return { ivl: ivl === 0 ? 1 :Math.max(ivl + 1, Math.round(ivl * ease)), ease };
  return { ivl: ivl === 0 ? 4 : Math.max(ivl + 2, Math.round(ivl * ease * 1.3)), ease: ease + 0.15 };
}
function ivlText(d) { return d <= 0 ? '<10m' : d < 30 ? `${d}d` : d < 365 ? `${(d / 30).toFixed(d < 60 ? 1 : 0).replace(/\.0$/, '')}mo` : `${(d / 365).toFixed(1).replace(/\.0$/, '')}y`; }
/* which decks feed the daily 40: 'core' (content.json + packs) and every extra deck; all on unless switched off */
const deckOn = (c) => !arr(S.deckOff).includes(c._deck || 'core');
/* builds today's deck once per day (again if the uni or deck choice changes): due cards first, most overdue first,
   then new cards (uni and general alternating), then the soonest-due cards if the pool is still short of 40 */
function deckState() {
  const t = dayKey(), u = uniId(), byKey = new Map(C.flashcards.map((c) => [cardKey(c), c]));
  const pool = C.flashcards.filter(deckOn), sig = `${u}|${arr(S.deckOff).join(',')}|${pool.length}`;
  if (!pool.length && !(S.deck?.day === t && S.deck.done?.length)) return { keys: [], done: 0, target: DAILY, complete: false, byKey };
  if (!S.deck || S.deck.day !== t || S.deck.sig !== sig) {
    const done = S.deck?.day === t ? arr(S.deck.done) : [];
    const keys = [...done], has = new Set(keys);
    const add = (c) => { const k = cardKey(c); if (keys.length < DAILY && !has.has(k)) { keys.push(k); has.add(k); } };
    const info = (c) => mem(cardKey(c));
    pool.filter((c) => info(c) && info(c).due <= t).sort((a, b) => info(a).due.localeCompare(info(b).due) || info(a).ease - info(b).ease).forEach(add);
    const fresh = pool.filter((c) => !info(c));
    roundRobin(fresh.filter((c) => c._uni), fresh.filter((c) => !c._uni)).forEach(add);
    pool.filter((c) => info(c) && info(c).due > t).sort((a, b) => info(a).due.localeCompare(info(b).due)).forEach(add);
    S.deck = { day: t, uni: u, sig, keys, done };
  }
  const done = S.deck.done.length, target = Math.min(DAILY, S.deck.keys.length);
  return { keys: S.deck.keys, done, target, complete: target > 0 && done >= target, byKey };
}
function dueCards() {
  const t = dayKey();
  if (topic === 'Daily') { const d = deckState(), fin = new Set(S.deck?.done || []); return d.keys.filter((k) => !fin.has(k)).map((k) => d.byKey.get(k)).filter(Boolean); }
  const pool = C.flashcards.filter((c) => c.topic === topic);
  return [...pool.filter((c) => mem(cardKey(c))?.due <= t), ...pool.filter((c) => !S.cards[cardKey(c)])];
}
function srcHtml(s) {
  if (!s) return '';
  const url = typeof s === 'string' ? s : s.url, lab = typeof s === 'string' ? s : (s.label || s.title || s.url);
  if (/^https:\/\//.test(url || '')) { let host = lab; try { if (lab === url) host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {} return `<a class="src" href="${esc(url)}" target="_blank" rel="noopener">Source: ${esc(host)}</a>`; }
  return `<span class="src">Source: ${esc(lab)}</span>`;
}
function renderDecks() {
  const counts = new Map();
  for (const c of C.flashcards) { const d = c._deck || 'core'; counts.set(d, (counts.get(d) || 0) + 1); }
  const list = [{ id: 'core', name: uniId() === 'general' ? 'Core cards' : `Core + ${uniName()}` }, ...arr(DECKS).map((d) => ({ id: d.id, name: d.name || d.id }))];
  $('#deckPick').innerHTML = list.map((d) => `<label class="dk"><input type="checkbox" data-dk="${esc(d.id)}" ${arr(S.deckOff).includes(d.id) ? '' : 'checked'}><span>${esc(d.name)}</span><em>${counts.get(d.id) || 0}</em></label>`).join('');
}
function renderCard() {
  const topics = ['Daily', ...new Set(C.flashcards.map((c) => c.topic).filter(Boolean))];
  $('#topicChips').innerHTML = topics.map((t) => `<button class="chip" data-tp="${esc(t)}" aria-pressed="${t === topic}">${esc(t === 'Daily' ? `Today's ${DAILY}` : tl(t))}</button>`).join('');
  const due = dueCards(), dk = deckState();
  $('#dueLabel').textContent = topic === 'Daily' ? `Daily deck: ${dk.done} of ${dk.target}` : `${tl(topic)}: ${due.length} card${due.length === 1 ? '' : 's'} due`;
  $('#deckFill2').style.width = (dk.target ? dk.done / dk.target * 100 : 0) + '%';
  renderDecks();
  cur = due[0] || null; flipped = false;
  const fc = $('#flash'); fc.classList.remove('flipped', 'empty'); fc.style.transform = '';
  $('#rateRow').hidden = true;
  if (!cur) {
    fc.classList.add('empty');
    $('#fcFront').innerHTML = topic === 'Daily' && dk.complete ? `<div class="q">Daily deck done</div><p class="a">${dk.target} cards reviewed. Today counts towards your streak.</p>`
      : `<div class="q">All caught up</div><p class="a">No cards due${topic === 'Daily' ? '' : ' in ' + esc(tl(topic))}. Come back tomorrow, or do a mock station.</p>`;
    $('#fcBack').innerHTML = '';
    return;
  }
  const chip = `<span class="tchip">${esc(tl(cur.topic))}</span>`, left = topic === 'Daily' ? `<span class="cnt">${dk.target - dk.done} left</span>` : '';
  $('#fcFront').innerHTML = `<div class="fh">${chip}${left}</div><div class="q">${esc(cur.front)}</div><div class="hint">Tap, or press Space, to show the answer</div>`;
  $('#fcBack').innerHTML = `<div class="fh">${chip}${left}</div><div class="qs">${esc(cur.front)}</div><hr><div class="a">${esc(cur.back)}</div>${srcHtml(cur.source)}`;
  const m = mem(cardKey(cur));
  $('#rateRow').innerHTML = RATES.map(([lab, r]) => `<button class="rate r${r}" data-r="${r}"><span>${lab}</span><small>${ivlText(schedule(m, r).ivl)}</small><kbd>${r}</kbd></button>`).join('');
}
function flip() {
  if (!cur || flipped) return; flipped = true;
  $('#flash').classList.add('flipped');
  $('#rateRow').hidden = false;
}
function rate(r) {
  if (!cur || !flipped) return;
  const k = cardKey(cur), m = mem(k), nx = schedule(m, r);
  S.cards[k] = { due: dayKey(addDays(new Date(), nx.ivl)), ivl: nx.ivl, ease: Math.round(nx.ease * 100) / 100, reps: r === 1 ? 0 : (m?.reps || 0) + 1, lapses: (m?.lapses || 0) + (r === 1 && m?.ivl ? 1 : 0), first: m?.first || dayKey() };
  if (r === 1) C.flashcards.push(C.flashcards.splice(C.flashcards.indexOf(cur), 1)[0]);
  const dk = deckState();
  if (S.deck.keys.includes(k)) {
    if (r === 1) { S.deck.keys = [...S.deck.keys.filter((x) => x !== k), k]; }
    else if (!S.deck.done.includes(k)) {
      S.deck.done.push(k);
      const t = today(); t.deck = S.deck.done.length;
      if (!t.deckDone && S.deck.done.length >= dk.target) { t.deckDone = true; toast(`Daily deck done. Day ${streak()} of your streak!`); }
    }
  }
  gain(r >= 3 ? 3 : 1, 'cards'); renderCard();
}
/* tap flips; on a phone, swipe a flipped card left for Again or right for Good */
{
  const fc = $('#flash'); let x0 = null, y0 = 0, dx = 0, moved = false;
  fc.addEventListener('pointerdown', (e) => { if (e.target.closest('a')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; });
  fc.addEventListener('pointermove', (e) => {
    if (x0 == null || !flipped) return;
    dx = e.clientX - x0;
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - y0)) { moved = true; fc.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`; fc.dataset.swipe = dx < -60 ? 'again' : dx > 60 ? 'good' : ''; }
  });
  const end = () => {
    if (x0 == null) return; x0 = null; fc.style.transform = ''; fc.dataset.swipe = '';
    if (moved && Math.abs(dx) > 90) rate(dx < 0 ? 1 : 3);
  };
  fc.addEventListener('pointerup', end); fc.addEventListener('pointercancel', end); fc.addEventListener('pointerleave', end);
  fc.addEventListener('click', (e) => { if (e.target.closest('a') || moved) { moved = false; return; } flip(); });
}
$('#flash').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); flip(); } });
/* laptop keys while the flashcards pane is open: Space shows the answer (then means Good), 1-4 rate */
document.addEventListener('keydown', (e) => {
  if ($('#v-learn').hidden || $('#l-cards').hidden || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === ' ') { e.preventDefault(); flipped ? rate(3) : flip(); }
  else if (/^[1-4]$/.test(e.key) && flipped) { e.preventDefault(); rate(Number(e.key)); }
});
$('#rateRow').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) rate(Number(b.dataset.r)); });
$('#deckPick').addEventListener('change', (e) => {
  const id = e.target.dataset.dk; if (!id) return;
  const off = new Set(arr(S.deckOff)); e.target.checked ? off.delete(id) : off.add(id);
  S.deckOff = [...off]; save(); renderCard(); renderToday();
});
$('#topicChips').addEventListener('click', (e) => { const b = e.target.closest('[data-tp]'); if (b) { topic = b.dataset.tp; renderCard(); } });

/* ---------- learn panes ---------- */
$('#learnTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-l]'); if (!b) return;
  for (const x of document.querySelectorAll('#learnTabs .chip')) x.setAttribute('aria-pressed', String(x === b));
  for (const p of document.querySelectorAll('.lp')) p.hidden = p.id !== 'l-' + b.dataset.l;
  if (b.dataset.l === 'fw' && S.fwRead !== dayKey()) { S.fwRead = dayKey(); gain(5); }
});
function renderLearn() {
  $('#fwList').innerHTML = C.frameworks.map((f) => `<article class="panel fw"><h3>${esc(f.name)}</h3><p class="mut small">${esc(f.when)}</p>
    <ol>${arr(f.steps).map((s) => `<li><b>${esc(s.label)}</b>: ${esc(s.say)}</li>`).join('')}</ol>
    ${arr(f.signposts).length ? `<p class="small"><b>Signposts:</b> ${arr(f.signposts).map(esc).join(' · ')}</p>` : ''}
    ${f.example ? `<details><summary>Example answer</summary><p class="small" style="white-space:pre-wrap">${esc(f.example)}</p></details>` : ''}</article>`).join('') || '<p class="mut">No frameworks loaded.</p>';
  const mc = IV || {};
  $('#ivTab').textContent = uniId() === 'general' ? 'Interview' : `${uniName()} interview`;
  $('#mHead').textContent = uniId() === 'general' ? 'Interview format' : `${uniName()} interview format`;
  $('#mFormat').textContent = (Array.isArray(mc.format) ? mc.format.join('\n') : mc.format) || (uniId() === 'general' ? 'Pick your university in the top corner to see its interview format.' : `No format notes for ${uniName()} yet.`);
  $('#lawList').innerHTML = C.lawNotes.length ? C.lawNotes.map((n) => `<article class="panel"><p class="mut small">${({ scotland: 'Scotland', england: 'England and Wales' })[nationOf(n, true)] || 'UK'}</p><h3>${esc(n.topic)}</h3><p>${esc(n.rule)}</p>${n.source ? `<p class="mut small">Source: ${esc(n.source)}</p>` : ''}</article>`).join('')
    : '<p class="mut">No law notes for this university yet.</p>';
  $('#mSrc').innerHTML = arr(mc.sources).map((s) => {
    const url = typeof s === 'string' ? s : s.url, lab = typeof s === 'string' ? s : (s.label || s.title || s.url);
    return /^https:\/\//.test(url || '') ? `<li><a href="${esc(url)}" target="_blank" rel="noopener">${esc(lab)}</a></li>` : `<li>${esc(lab)}</li>`;
  }).join('');
  $('#phrList').innerHTML = arr(C.phrases).map((p) => `<article class="panel"><p class="mut small">${esc(p.use)}</p><p style="font-size:18px;font-weight:500">"${esc(p.say)}"</p></article>`).join('');
  $('#spSel').innerHTML = '<option value="">Any station</option>' + C.stations.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
  renderStories();
}
function renderStories() {
  const st = C.stations.find((s) => s.id === $('#spSel').value);
  const words = ($('#spQ').value + ' ' + (st ? `${st.type} ${st.title} ${st.prompt}` : '')).toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  const ranked = C.stories.map((s) => {
    let sc = st && arr(st.storyIds).includes(s.id) ? 10 : 0;
    const hay = (arr(s.bestFor).join(' ') + ' ' + s.label + ' ' + s.summary).toLowerCase();
    for (const w of words) if (hay.includes(w)) sc++;
    return { s, sc };
  }).filter((x) => x.sc > 0 || !words.length).sort((a, b) => b.sc - a.sc);
  $('#spList').innerHTML = ranked.length ? ranked.map(({ s, sc }) => `<article class="panel story"><h3>${esc(s.label)}${sc >= 10 ? ' <span class="small" style="color:var(--g)">best fit</span>' : ''}</h3><p>${esc(s.summary)}</p>${storyExtras(s)}<p class="mut small">Good for: ${arr(s.bestFor).map(esc).join(', ')}</p></article>`).join('')
    : '<p class="mut">No story matches that. Try a broader word like "team", "mistake" or "patient".</p>';
}
function storyExtras(s) {
  const fu = typeof s.followupPrepared === 'string' ? [s.followupPrepared] : arr(s.followupPrepared);
  const fuItem = (x) => typeof x === 'string' ? `<li>${esc(x)}</li>` : `<li><b>${esc(x.q || x.question || '')}</b><br>${esc(x.a || x.answer || '')}</li>`;
  return (s.insight ? `<p><b>Insight:</b> ${esc(s.insight)}</p>` : '') +
    (s.reflection ? `<p><b>Reflection</b>${s.reflectionIsSuggestion ? ' <span class="badge" title="Suggested wording, not from your own answers. Put it in your own words before using it.">suggested</span>' : ''}: ${esc(s.reflection)}</p>` : '') +
    (s.medicineLink ? `<p><b>Link to medicine:</b> ${esc(s.medicineLink)}</p>` : '') +
    (fu.length ? `<details><summary>Prepared follow-ups (${fu.length})</summary><ul class="small">${fu.map(fuItem).join('')}</ul></details>` : '');
}
$('#spSel').addEventListener('change', renderStories);
$('#spQ').addEventListener('input', renderStories);

/* ---------- boot ---------- */
async function loadContent() {
  for (const f of ['content.json', 'content.stub.json']) {
    try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); C = { ...C, ...j }; for (const k of ['frameworks', 'stations', 'stories', 'phrases', 'flashcards', 'lawNotes']) C[k] = arr(C[k]); BASE = C; return; } } catch (e) {}
  }
  BASE = C;
  toast('Could not load the station content.');
}
/* England/Scotland law: an explicit `nation` on a card or note wins; otherwise law-type items are tagged from their wording */
const LAWISH = /law|legal|consent|capacity|confidential|mental health/i;
const ENG = /England|English|Wales|Mental Capacity Act|Mental Health Act 1983|Suicide Act|Deemed Consent|Gillick|Fraser|Children Act 1989|Family Law Reform/i;
const SCO = /Scotland|Scottish|Adults with Incapacity|Age of Legal Capacity|Care and Treatment\) \(Scotland|Human Tissue \(Authorisation\)/i;
function nationOf(c, lawish) {
  const n = String(c.nation || '').toLowerCase();
  if (n === 'england' || n === 'scotland' || n === 'uk') return n;
  if (!lawish && !LAWISH.test(c.topic || '')) return 'uk';
  const t = `${c.front || ''} ${c.topic || ''} ${c.source || ''} ${lawish ? String(c.rule || '').slice(0, 120) : ''}`;
  const e = ENG.test(t), s = SCO.test(t);
  return e && !s ? 'england' : s && !e ? 'scotland' : 'uk';
}
const fitsNation = (c, lawish) => { const n = nationOf(c, lawish); return NATION === 'uk' || n === 'uk' || n === NATION; };
async function loadPack(id) {
  if (id in PACKS) return PACKS[id];
  let p = null;
  try { const r = await fetch(`packs/${id}.json`, { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); if (j && typeof j === 'object' && !Array.isArray(j)) p = j; } } catch (e) {}
  return (PACKS[id] = p);
}
async function getJson(path) {
  try { const r = await fetch(path, { cache: 'no-cache' }); if (r.ok) return await r.json(); } catch (e) {}
  return null;
}
async function loadDecks() {
  if (DECKS) return DECKS;
  const idx = await getJson('decks/index.json');
  const files = arr(idx).map((x) => (typeof x === 'string' ? x : x?.file)).filter((f) => typeof f === 'string' && /^[\w.-]+\.json$/.test(f));
  const got = await Promise.all(files.map((f) => getJson('decks/' + f)));
  DECKS = got.map((d, i) => (d && typeof d === 'object' && !Array.isArray(d) ? { ...d, id: String(d.id || files[i].replace(/\.json$/, '')), name: d.name || d.id || files[i] } : null)).filter(Boolean);
  return DECKS;
}
/* content.json + packs/general.json + the chosen uni's pack + extra decks, merged; stations with the same id are replaced */
async function applyUni() {
  const id = uniId();
  const [gen, uni] = await Promise.all([loadPack('general'), id === 'general' ? null : loadPack(id), loadDecks()]);
  const B = BASE || C;
  NATION = String((id === 'general' ? gen?.nation : uni?.nation) || 'uk').toLowerCase();
  /* content.json's Manchester-specific cards and stations show only when Manchester is picked */
  const forUni = (x) => String(x.topic || x.type || '').toLowerCase() !== 'manchester' || id === 'manchester';
  const seen = new Set(), cards = [], stations = new Map(B.stations.filter(forUni).map((s) => [s.id, s])), laws = [...B.lawNotes];
  /* topics arrive as "public-health", "Public health" etc.; one spelling each so the chips don't repeat */
  const normTopic = (t) => String(t || '').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const addCard = (c, isUni) => { if (!c || !c.front) return; const x = { ...c, topic: normTopic(c.topic), _uni: isUni }; const k = cardKey(x); if (!seen.has(k)) { seen.add(k); cards.push(x); } };
  B.flashcards.filter(forUni).forEach((c) => addCard(c, id === 'manchester' && String(c.topic).toLowerCase() === 'manchester'));
  for (const [p, isUni] of [[gen, false], [uni, true]]) {
    if (!p) continue;
    arr(p.flashcards).forEach((c) => addCard(c, isUni));
    arr(p.whyUni).forEach((w) => addCard({ front: w.front, back: w.back, source: w.source, topic: 'why' }, true));
    for (const s of arr(p.stations)) if (s && s.id) stations.set(s.id, s);
    laws.push(...arr(p.lawNotes).filter((n) => n && n.rule));
  }
  /* extra decks: a card or station tagged england/scotland shows only when the chosen uni is in that nation */
  const strict = (x) => { const n = String(x?.nation || '').toLowerCase(); return (n !== 'england' && n !== 'scotland') || n === NATION; };
  for (const d of DECKS) {
    arr(d.flashcards).filter(strict).forEach((c) => addCard({ ...c, _deck: d.id }, false));
    for (const s of arr(d.stations)) if (s && s.id && strict(s)) stations.set(s.id, s);
  }
  for (const c of cards) if (!c._deck) c._deck = 'core';
  C = { ...B, flashcards: cards.filter((c) => fitsNation(c, false)), stations: [...stations.values()], lawNotes: laws.filter((n) => fitsNation(n, true)) };
  IV = uni?.interview || (id === 'manchester' ? B.manchester : null) || (id === 'general' ? gen?.interview : null) || null;
  if (id !== 'general' && !uni) toast(`The ${uniName()} pack isn't ready yet. Showing general content.`);
  if (!C.stations.some((s) => s.type === typeFilter)) typeFilter = 'All';
  if (topic !== 'Daily' && !C.flashcards.some((c) => c.topic === topic)) topic = 'Daily';
}
$('#uniSel').innerHTML = UNIS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
$('#uniSel').addEventListener('change', async (e) => {
  S.uni = e.target.value; save();
  await applyUni(); renderPick(); renderLearn(); route();
});
/* ---------- sync between devices (sync.js, the user's own Supabase project) ---------- */
const SY = window.MMISync;
function renderSync(msg, kind) {
  if (!SY) return;
  const u = SY.user(), on = SY.ready();
  $('#syCfg').hidden = !!window.MMI_SYNC_CONFIG.url || (on && !!u);
  $('#syIn').hidden = !on || !!u; $('#syOut').hidden = !u;
  $('#syWho').textContent = u ? `Signed in as ${u.email || 'you'}` : '';
  if (msg != null) { $('#syMsg').textContent = msg; $('#syMsg').className = 'small ' + (kind || 'mut'); }
}
if (SY) {
  const c = SY.cfg(); $('#syUrl').value = c.url; $('#syKey').value = window.MMI_SYNC_CONFIG.anonKey ? '' : c.key;
  $('#sySaveCfg').addEventListener('click', () => { SY.setConfig($('#syUrl').value, $('#syKey').value); renderSync(SY.ready() ? 'Saved. Now sign in with your email.' : 'Paste both the Project URL and the anon key.', SY.ready() ? 'ok' : 'bad'); });
  $('#sySend').addEventListener('click', async () => {
    const e = $('#syEmail').value.trim(); if (!/^\S+@\S+\.\S+$/.test(e)) { renderSync('Type your email address.', 'bad'); return; }
    renderSync('Sending…');
    try { await SY.sendCode(e); $('#syCodeRow').hidden = false; renderSync('Check your email. In the home-screen app: press and hold the link in the email, tap Copy, and paste it here (or type the code if the email has one).', 'ok'); }
    catch (x) { renderSync(x.code === 'offline' ? 'No signal. Try again when online.' : `Could not send: ${x.msg || 'check the Project URL and key'}.`, 'bad'); }
  });
  $('#syVerify').addEventListener('click', async () => {
    renderSync('Checking…');
    try { await SY.verify($('#syCode').value); $('#syCodeRow').hidden = true; renderSync(); }
    catch (x) { renderSync(x.code === 'offline' ? 'No signal. Try again when online.' : 'That code did not work. Codes expire after an hour; send a new one.', 'bad'); }
  });
  $('#syNow').addEventListener('click', () => SY.sync());
  $('#syOutBtn').addEventListener('click', () => { SY.signOut(); renderSync(); });
}
(async () => {
  if (SY?.catchLink()) toast('Signed in. Syncing your progress…');
  $('#uniSel').value = uniId();
  route();
  await loadContent();
  await applyUni();
  renderPick(); renderLearn(); route();
  if (!window.SpeechRecognition && !window.webkitSpeechRecognition) $('#micMsg').textContent = 'Tip: on a phone, tap the mic on your keyboard to dictate.';
  else $('#micBtn').hidden = false;
})();
if (SY) {
  renderSync();
  SY.start({
    get: () => S,
    set: async (next, changedSome, uniChanged) => {
      S = next; try { localStorage.setItem('mmi-state', JSON.stringify(S)); } catch (e) {}
      if (!changedSome) return;
      if (uniChanged) { $('#uniSel').value = uniId(); await applyUni(); renderLearn(); }
      renderToday(); renderPick(); renderAi(); if (!$('#v-learn').hidden) renderCard();
    },
  }, (m, k) => renderSync(m, k));
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
