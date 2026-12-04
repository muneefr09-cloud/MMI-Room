/* Progress sync between devices through the user's own free Supabase project.
   Only the public anon key lives here; row-level security limits each signed-in user to their own rows.
   Table progress(user_id, key, value, updated): one row per record, last write wins per record.
   Records: set:<field> (date, reminder, uni, decks), card:<id> (schedule), day:<date> (streak/XP), att:<id> (attempts). */
window.MMI_SYNC_CONFIG = window.MMI_SYNC_CONFIG || { url: '', anonKey: '' };
window.MMISync = (() => {
  'use strict';
  const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };
  let app = null, timer = 0, busy = false, onStatus = () => {};
  const cfg = () => { const c = window.MMI_SYNC_CONFIG, u = LS('mmi-sync-cfg') || {}; return { url: String(c.url || u.url || '').replace(/\/+$/, ''), key: c.anonKey || u.anonKey || '' }; };
  const ready = () => { const c = cfg(); return !!(c.url && c.key); };
  const state = () => LS('mmi-sync') || { last: {}, stamp: {}, pending: [], since: 0 };
  const auth = () => LS('mmi-auth');
  const status = (msg, kind) => onStatus(msg, kind || '');

  async function call(path, opts = {}, needAuth = true) {
    const c = cfg(); if (!ready()) throw { code: 'nocfg' };
    if (!navigator.onLine) throw { code: 'offline' };
    const h = { apikey: c.key, 'content-type': 'application/json', ...(opts.headers || {}) };
    if (needAuth) { const a = await token(); h.authorization = 'Bearer ' + a.access_token; }
    let r; try { r = await fetch(c.url + path, { ...opts, headers: h }); } catch (e) { throw { code: 'offline' }; }
    let j = null; const t = await r.text(); try { j = t ? JSON.parse(t) : null; } catch (e) {}
    if (r.status === 401 && needAuth) { LS('mmi-auth', { ...auth(), expires_at: 0 }); throw { code: 'auth' }; }
    if (!r.ok) throw { code: 'http', status: r.status, msg: j?.msg || j?.message || j?.error_description || j?.error || '' };
    return j;
  }
  function keep(j) {
    if (!j?.access_token) throw { code: 'http', msg: 'No session returned.' };
    const s = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000, user: { id: j.user?.id, email: j.user?.email } };
    LS('mmi-auth', s); return s;
  }
  async function token() {
    const a = auth(); if (!a?.refresh_token) throw { code: 'signedout' };
    if (a.expires_at - Date.now() > 60000) return a;
    try { return keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: a.refresh_token }) }, false)); }
    catch (e) { if (e.code === 'http' && e.status >= 400 && e.status < 500) { LS('mmi-auth', null); throw { code: 'signedout' }; } throw e; }
  }

  /* ---- records <-> app state ---- */
  function attId(a, i) { return a.at || `old-${a.date}-${a.id}-${a.score}-${i}`; }
  function records(S) {
    const out = {};
    for (const f of Object.keys(DEF)) out['set:' + f] = S[f] ?? DEF[f];
    for (const [k, v] of Object.entries(S.cards || {})) out['card:' + k] = v;
    for (const [k, v] of Object.entries(S.days || {})) out['day:' + k] = v;
    (S.attempts || []).forEach((a, i) => { out['att:' + attId(a, i)] = a; });
    out[SECRET] = localStorage.getItem('mmi-gemini-key') || '';
    return out;
  }
  /* a day is counters from possibly two devices: keep the larger of each, so neither device's practice is lost */
  function mergeDay(a, b) {
    if (!a) return b; if (!b) return a;
    const o = { ...a, ...b };
    for (const f of ['xp', 'stations', 'cards', 'deck']) o[f] = Math.max(Number(a[f]) || 0, Number(b[f]) || 0);
    o.deckDone = !!(a.deckDone || b.deckDone); return o;
  }
  function apply(S, key, v) {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (key === SECRET) { try { if (v) localStorage.setItem('mmi-gemini-key', String(v)); else localStorage.removeItem('mmi-gemini-key'); } catch (e) {} }
    else if (kind === 'set') { if (id in DEF) S[id] = v ?? DEF[id]; }
    else if (kind === 'card') S.cards[id] = v;
    else if (kind === 'day') S.days[id] = mergeDay(S.days[id], v);
    else if (kind === 'att') { const have = new Set((S.attempts || []).map(attId)); if (!have.has(id)) { S.attempts.push(v); S.attempts.sort((x, y) => String(x.at || x.date).localeCompare(String(y.at || y.date))); } }
  }

  /* settings, one record each; a value still at its default never beats the other device's */
  const DEF = { interview: '', remind: '19:00', uni: 'general', deckOff: [], fwRead: '' };
  /* the user's Gemini key: kept in their own rows (RLS: owner only); a device with no key never wipes the synced one */
  const SECRET = 'secret:gemini';
  const isDefault = (k, j) => (k.startsWith('set:') && j === JSON.stringify(DEF[k.slice(4)])) || (k === SECRET && j === '""');
  /* called by the app after every save: stamps the records that changed */
  function changed() {
    if (!app) return;
    const S = app.get(), st = state(), now = Date.now(), pend = new Set(st.pending);
    for (const [k, v] of Object.entries(records(S))) {
      const j = JSON.stringify(v); if (st.last[k] === j) continue;
      /* first look at a record on this device: untouched settings must not beat the other device's */
      const first = st.last[k] === undefined;
      st.last[k] = j; st.stamp[k] = first ? (isDefault(k, j) ? 0 : (S.updated || now)) : now; pend.add(k);
    }
    st.pending = [...pend]; LS('mmi-sync', st);
    if (auth()) { clearTimeout(timer); timer = setTimeout(sync, 2500); }
  }

  async function sync() {
    if (busy || !app || !auth() || !ready()) return;
    if (!navigator.onLine) { status('Offline. Changes are kept and will sync when you are back online.'); return; }
    busy = true; status('Syncing…');
    try {
      const st = state(), uid = (await token()).user.id;
      /* 1. pull rows changed since the last sync; a newer row replaces the local record (days merge) */
      const rows = await call(`/rest/v1/progress?select=key,value,updated,seen&seen=gt.${st.since || 0}&order=seen.asc`, { method: 'GET' });
      const S = app.get(), uniBefore = S.uni; let got = 0, maxU = st.since;
      for (const r of rows || []) {
        maxU = Math.max(maxU, Number(r.seen) || 0);
        const local = st.stamp[r.key] || 0, isPending = st.pending.includes(r.key);
        const rj = JSON.stringify(r.value);
        if (r.key.startsWith('day:')) { if (st.last[r.key] !== rj) got++; apply(S, r.key, r.value); st.last[r.key] = rj; st.pending = st.pending.filter((k) => k !== r.key); continue; }
        if (Number(r.updated) > local || !isPending) { if (st.last[r.key] !== rj) { apply(S, r.key, r.value); got++; } st.last[r.key] = rj; st.stamp[r.key] = Math.max(local, Number(r.updated)); st.pending = st.pending.filter((k) => k !== r.key); }
      }
      S.xp = Math.max(0, Object.values(S.days || {}).reduce((a, d) => a + (Number(d.xp) || 0), 0));
      /* anything that now differs from what the server has (local edits, merged days) goes up */
      const recs = records(S), pend = new Set(st.pending);
      for (const [k, v] of Object.entries(recs)) { const j = JSON.stringify(v); if (st.last[k] !== j) { st.last[k] = j; st.stamp[k] = Date.now(); pend.add(k); } }
      /* 2. push local records newer than the server's */
      const up = [...pend].filter((k) => k in recs && st.stamp[k] > 0).map((k) => ({ user_id: uid, key: k, value: recs[k], updated: st.stamp[k] || Date.now() }));
      for (let i = 0; i < up.length; i += 200) {
        await call('/rest/v1/progress?on_conflict=user_id,key', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(up.slice(i, i + 200)) });
      }
      st.pending = []; st.since = maxU; LS('mmi-sync', st);
      app.set(S, got > 0, S.uni !== uniBefore);
      status(`Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${got ? ` · ${got} update${got === 1 ? '' : 's'} from your other device` : ''}.`, 'ok');
    } catch (e) {
      status({ offline: 'Offline. Changes are kept and will sync later.', signedout: 'Signed out. Sign in again to sync.', auth: 'Sign-in expired. Trying again shortly.', nocfg: 'Sync is not set up yet.' }[e.code] || `Sync failed${e.msg ? ': ' + e.msg : ''}. Will retry.`, 'bad');
    } finally { busy = false; }
  }

  return {
    ready, changed, sync, cfg,
    user: () => auth()?.user || null,
    setConfig(url, anonKey) { LS('mmi-sync-cfg', { url: String(url || '').trim(), anonKey: String(anonKey || '').trim() }); },
    async sendCode(email) {
      const back = location.origin + location.pathname;
      await call(`/auth/v1/otp?redirect_to=${encodeURIComponent(back)}`, { method: 'POST', body: JSON.stringify({ email, create_user: true }) }, false);
      LS('mmi-auth-email', email);
    },
    async verify(code) {
      const email = LS('mmi-auth-email'), raw = String(code).trim();
      /* a pasted sign-in link from the email (default Supabase template has no code): verify its token hash */
      const m = /[?&]token=([^&#\s]+)/.exec(raw);
      const body = m
        ? { type: (/[?&]type=([^&#\s]+)/.exec(raw) || [, 'magiclink'])[1], token_hash: decodeURIComponent(m[1]) }
        : { type: 'email', email, token: raw };
      keep(await call('/auth/v1/verify', { method: 'POST', body: JSON.stringify(body) }, false));
      LS('mmi-sync', { ...state(), since: 0, pending: Object.keys(state().last) });
      await sync();
    },
    signOut() { LS('mmi-auth', null); status('Signed out. Progress stays on this device.'); },
    /* magic link opened in this browser: Supabase returns the session in the URL hash */
    catchLink() {
      const h = location.hash;
      if (!/access_token=/.test(h)) return false;
      const p = new URLSearchParams(h.slice(1));
      try { keep({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: p.get('expires_in'), user: (() => { try { const b = JSON.parse(atob(p.get('access_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return { id: b.sub, email: b.email }; } catch (e) { return {}; } })() }); } catch (e) {}
      history.replaceState(null, '', location.pathname + '#today');
      LS('mmi-sync', { ...state(), since: 0, pending: Object.keys(state().last) });
      return true;
    },
    start(a, statusFn) {
      app = a; onStatus = statusFn || onStatus;
      changed();
      window.addEventListener('online', sync);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
      setInterval(sync, 120000);
      sync();
    },
  };
})();
