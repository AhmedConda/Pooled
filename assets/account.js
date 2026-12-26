// Pooled accounts: sign-in, sign-up and saved analyses, on Supabase.
// The site works fully without this: if assets/config.js has no project, nothing here shows.
// Saved analyses are the same document as a .pooled.json file, stored as one row per analysis.
import { SUPABASE_URL, SUPABASE_KEY, GOOGLE_SIGN_IN } from './config.js';
import { t, getLang } from './i18n.js';
import { colorOf } from './owner.js';

// Supabase's own file (dist/umd/supabase.js in the npm package), unchanged. Kept on this site: it holds each person's session.
const SDK = new URL('./vendor/supabase-js-2.120.1.js', import.meta.url).href;
const STORE = 'pooled.auth';
const MIN_PW = 8;
const CAP = { free: 200, pro: 5000 };   // saved analyses on each plan. The database decides: analyses_quota in supabase/schema.sql has the same numbers.
export const accountsOn = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const base = () => location.origin + location.pathname;

let host;                  // functions from app.js
let sb = null, sbLoading = null;
let user = null;           // { id, email, provider, hasPassword }
let plan = 'free';
let list = null;           // last loaded analyses (without their documents)
let pending = null;        // what to do once the person has signed in
let mode = 'signin';       // auth dialog: signin | signup | forgot | newpass | sent
let askOld = false;       // the new password is a change made from the profile, so the current one is asked for too
let sentTo = '', sentFor = 'signup';   // the address the last link went to, and what for: signup | forgot

// ---------------------------------------------------------------- the Supabase client, loaded only when needed
const loadSDK = () => new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = SDK;
  s.onload = () => ok(window.supabase); s.onerror = () => { s.remove(); no(new Error('Failed to fetch the account library')); };
  document.head.append(s);
});
function client() {
  if (sb) return Promise.resolve(sb);
  sbLoading ??= loadSDK().then(({ createClient }) => {
    sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: STORE },
    });
    sb.auth.onAuthStateChange((ev, session) => {
      // Supabase asks that no other call is awaited inside this callback.
      setTimeout(() => onAuth(ev, session), 0);
    });
    return sb;
  }).catch(e => { sbLoading = null; throw e; });
  return sbLoading;
}

// The session saved on this device, read without loading Supabase, so the header is right at once.
export function storedUser() {
  try {
    const j = JSON.parse(localStorage.getItem(STORE) || 'null');
    const u = j?.user || j?.currentSession?.user;
    return mapUser(u);
  } catch { return null; }
}
// Supabase lists every way an account can sign in (app_metadata.providers). An account has a
// Pooled password only if 'email' is among them; Google-only accounts do not.
function mapUser(u) {
  if (!u?.id) return null;
  const m = u.app_metadata || {};
  const providers = Array.isArray(m.providers) && m.providers.length ? m.providers : [m.provider || 'email'];
  return { id: u.id, email: u.email || '', provider: m.provider || 'email', hasPassword: providers.includes('email') };
}
// Offline, Supabase may give no session although this device still has one: the person stays signed in. It removes the stored one when they are not.
const fromSession = s => mapUser(s?.user) || storedUser();

function onAuth(ev, session) {
  const was = user?.id;
  user = fromSession(session);
  paint();   // first, so that what waited for the sign-in finds the page ready for this account
  if (ev === 'PASSWORD_RECOVERY') { openAuth('newpass'); }
  if (user && ev === 'SIGNED_IN' && $('dlg-auth').open && mode !== 'newpass') {
    closeAuth();
    host.toast(t('Signed in as {email}', { email: user.email }));
  }
  if (user && user.id !== was) {
    loadPlan();
    if (pending) { const p = pending; pending = null; p(); }
    refreshPages();
  }
  if (!user && was) { list = null; plan = 'free'; refreshPages(); }
  paint();
}

async function loadPlan() {
  try {
    const c = await client();
    const { data } = await c.from('profiles').select('plan').eq('id', user.id).maybeSingle();
    plan = data?.plan === 'pro' ? 'pro' : 'free';
  } catch { plan = 'free'; }
  paint();
  if (location.hash === '#profile') drawAccountBox();
}

// ---------------------------------------------------------------- messages for the person, from Supabase's error codes
function explain(err) {
  const code = err?.code || err?.error_code || '';
  const msg = String(err?.message || err || '');
  if (/fetch|network|load failed/i.test(msg) && !code) return t('Could not reach the account service. Check your connection and try again.');
  if (code === 'invalid_credentials') return t('That email and password do not match an account.');
  if (code === 'email_not_confirmed') return t('Confirm your email first: open the link we sent you.');
  if (code === 'user_already_exists' || code === 'email_exists') return t('An account with this email already exists. Sign in instead.');
  if (code === 'weak_password') return t('Choose a stronger password: at least {n} characters, not a common one.', { n: MIN_PW });
  if (code === 'same_password') return t('That is your current password. Choose a different one.');
  if (/over_.*rate_limit/.test(code) || err?.status === 429) return t('Too many attempts. Wait a minute, then try again.');
  if (code === 'email_address_invalid' || code === 'validation_failed') return t('Enter a valid email address.');
  if (code === 'email_address_not_authorized') return t(GOOGLE_SIGN_IN ? 'Pooled cannot send mail to this address at the moment. Continue with Google instead.' : 'Pooled cannot send mail to this address at the moment. Try again later.');
  if (code === 'signup_disabled') return t('New accounts are paused at the moment.');
  if (/account room/.test(msg)) return t('Your account is full: 25 MB for all saved analyses and projects. Delete some to save more.');
  if (code === 'P0001' || /quota/.test(msg)) return t('You have reached the limit of saved analyses for your plan. Delete some in My analyses to save more.');
  return t('Something went wrong: {msg}', { msg: msg.slice(0, 160) || code || '?' });
}

// ---------------------------------------------------------------- header: the account button and its menu
function paint() {
  const wrap = $('acct'); if (!wrap) return;
  wrap.hidden = false;
  const btn = $('b-acct');
  wrap.classList.toggle('in', Boolean(user));
  wrap.querySelector('.acct-in-t').textContent = t('Account');
  for (const el of document.querySelectorAll('[data-for]')) el.hidden = (el.dataset.for === 'in') !== Boolean(user);
  if (user) {
    const ch = (user.email || '?').trim()[0]?.toLocaleUpperCase() || '?';
    $('acct-av').textContent = ch; $('acct-av').dataset.color = colorOf(user.id);
    btn.setAttribute('aria-label', t('Account: {email}', { email: user.email }));
    btn.title = user.email;
    $('acct-email').textContent = user.email;
    $('acct-plan').textContent = plan === 'pro' ? t('Pro plan') : t('Free plan');
    $('acct-plan').classList.toggle('pro', plan === 'pro');
  } else {
    btn.setAttribute('aria-label', t('Account'));
    btn.title = t('Account');
    $('acct-email').textContent = '';
  }
  host.paintCloud?.();
  if (user?.id !== told) { told = user?.id; host.accountChanged?.(); }
}
let told;                  // who the rest of the page was last told is signed in

function menuSetup() {
  const wrap = $('acct'), btn = $('b-acct'), menu = $('acct-menu');
  const items = () => [...menu.querySelectorAll('[role=menuitem]:not([hidden])')];
  const isOpen = () => wrap.classList.contains('open');
  const open = at => {
    wrap.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => { const it = items(); it[((at ?? 0) + it.length) % it.length]?.focus(); });
  };
  const close = refocus => { if (!isOpen()) return; wrap.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); };
  btn.addEventListener('click', () => { isOpen() ? close(true) : open(); });
  btn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); open(0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); open(items().length - 1); }
  });
  menu.addEventListener('keydown', e => {
    const it = items(), i = it.indexOf(document.activeElement);
    const keys = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: it.length - 1 };
    if (e.key in keys) { e.preventDefault(); it[(keys[e.key] + it.length) % it.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close(false);
  });
  document.addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) close(false); });
  addEventListener('hashchange', () => close(false));
  menu.addEventListener('click', e => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    close(a.dataset.act === 'signin');   // the dialog gives the focus back to the button
    if (a.dataset.act === 'signin') openAuth('signin'); else signOut();
  });
  // Load Supabase while the pointer heads for the button, so the dialog is ready on click.
  btn.addEventListener('pointerenter', () => client().catch(() => {}), { once: true });
}

async function signOutEverywhere() {
  try {
    const { error } = await (await client()).auth.signOut({ scope: 'global' });
    if (error) throw error;
  } catch (err) { host.toast(explain(err)); return; }   // the other devices are still signed in, so do not say otherwise
  await signOut();
  host.toast(t('Signed out on all devices'));
}

async function signOut() {
  try { const c = await client(); await c.auth.signOut({ scope: 'local' }); } catch { /* signed out on this device anyway */ }
  try { localStorage.removeItem(STORE); } catch { /* fine */ }
  user = null; list = null; plan = 'free';
  paint();
  refreshPages();
  host.toast(t('Signed out'));
}

// ---------------------------------------------------------------- the sign-in dialog
const TEXT = {
  signin: () => [t('Sign in'), t('Welcome back. Your saved analyses are waiting.'), t('Sign in')],
  signup: () => [t('Create your account'), t('Free. Save your analyses and open them on any device.'), t('Create account')],
  forgot: () => [t('Reset your password'), t('Enter your email and we will send you a link to choose a new password.'), t('Send reset link')],
  newpass: () => [t('Choose a new password'), t('At least {n} characters.', { n: MIN_PW }), t('Save new password')],
};

function setMode(m) {
  mode = m;
  const d = $('dlg-auth');
  d.dataset.mode = m;
  const sent = m === 'sent';
  $('auth-main').hidden = sent;
  $('auth-sent').hidden = !sent;
  $('auth-err').hidden = true;
  if (sent) {
    // An address that already has an account gets no mail, and Supabase does not say so, or anyone could look up who has one.
    $('auth-sent-why').hidden = sentFor === 'forgot';
    $('auth-sent-p').innerHTML = t(sentFor === 'forgot' ? 'If {email} has an account, we sent it a link. Open it on this device to choose a new password. It can take a minute to arrive; check your spam folder too.' : 'If {email} is new to Pooled, we sent it a link. Open it on this device to finish. It can take a minute to arrive; check your spam folder too.', { email: `<b dir="ltr">${esc(sentTo)}</b>` });
    requestAnimationFrame(() => $('auth-resend').focus());
    return;
  }
  const [h, sub, go] = TEXT[m]();
  $('auth-h').textContent = h;
  $('auth-sub').textContent = sub;
  $('auth-go-t').textContent = go;
  const tabs = m === 'signin' || m === 'signup';
  $('auth-tabs').hidden = !tabs;
  for (const b of $('auth-tabs').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.m === m));
  $('auth-google').hidden = !(GOOGLE_SIGN_IN && tabs);
  $('auth-or').hidden = !(GOOGLE_SIGN_IN && tabs);
  $('auth-f-email').hidden = m === 'newpass';
  $('auth-f-old').hidden = !(m === 'newpass' && askOld);
  $('auth-f-pass').hidden = m === 'forgot';
  $('auth-forgot').hidden = !(m === 'signin' || (m === 'newpass' && askOld));
  $('auth-back').hidden = !(m === 'forgot');
  const pw = $('auth-pass');
  pw.autocomplete = m === 'signin' ? 'current-password' : 'new-password';
  $('auth-pass-l').textContent = m === 'newpass' ? t('New password') : t('Password');
  $('auth-pass-hint').hidden = !(m === 'signup' || m === 'newpass');
  $('auth-pass-hint').textContent = t('At least {n} characters.', { n: MIN_PW });
  $('auth-legal').hidden = m !== 'signup';
  requestAnimationFrame(() => (m !== 'newpass' ? $('auth-email') : askOld ? $('auth-old') : pw).focus());
}

export function openAuth(m = 'signin', why = '', old = false) {
  if (!accountsOn()) return;
  askOld = old; $('auth-old').value = '';
  client().catch(() => {});
  const d = $('dlg-auth');
  $('auth-why').textContent = why;
  $('auth-why').hidden = !why;
  $('auth-pass').value = '';
  $('auth-pass').type = 'password';
  $('auth-eye').setAttribute('aria-pressed', 'false');
  if (!d.open) d.showModal();
  setMode(m);
}
function closeAuth() { const d = $('dlg-auth'); if (d.open) d.close(); }

function busy(on) {
  const b = $('auth-go');
  b.disabled = on; b.classList.toggle('busy', on);
  $('auth-google').disabled = on;
}
function fail(err) {
  const e = $('auth-err');
  e.textContent = typeof err === 'string' ? err : explain(err);
  e.hidden = false;
  if (err?.code === 'email_not_confirmed') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'linkish'; b.textContent = t('Send the link again');
    b.addEventListener('click', () => resend($('auth-email').value.trim()));
    e.append(' ', b);
  }
}

// Whoever is at the keyboard knows the password. It also starts a new session, which the database wants before it deletes an account.
async function prove(password) {
  const { error } = await (await client()).auth.signInWithPassword({ email: user.email, password });
  if (error) throw error.code === 'invalid_credentials' ? t('That is not your current password.') : error;
}

async function submit(e) {
  e.preventDefault();
  const email = $('auth-email').value.trim(), pass = $('auth-pass').value, old = $('auth-old').value;
  $('auth-err').hidden = true;
  if (mode !== 'newpass' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fail(t('Enter a valid email address.')); $('auth-email').focus(); return; }
  if ((mode === 'signin') && !pass) { fail(t('Enter your password.')); $('auth-pass').focus(); return; }
  if ((mode === 'signup' || mode === 'newpass') && pass.length < MIN_PW) { fail(t('Choose a password of at least {n} characters.', { n: MIN_PW })); $('auth-pass').focus(); return; }
  if (mode === 'newpass' && askOld && !old) { fail(t('Enter your current password.')); $('auth-old').focus(); return; }
  busy(true);
  try {
    const c = await client();
    if (mode === 'signin') {
      const { error } = await c.auth.signInWithPassword({ email, password: pass });
      if (error) throw error;
    } else if (mode === 'signup') {
      const { data, error } = await c.auth.signUp({ email, password: pass, options: { emailRedirectTo: `${base()}#library`, data: { lang: getLang() } } });
      if (error) throw error;
      if (!data.session) { sentTo = email; sentFor = 'signup'; setMode('sent'); }
    } else if (mode === 'forgot') {
      const { error } = await sendReset(c, email);
      if (error) throw error;
      sentTo = email; sentFor = 'forgot'; setMode('sent');
    } else if (mode === 'newpass') {
      if (askOld) await prove(old);
      const { error } = await c.auth.updateUser(askOld ? { password: pass, current_password: old } : { password: pass });
      if (error) throw error;
      closeAuth();
      host.toast(t('Your new password is saved.'));
    }
  } catch (err) { fail(err); }
  finally { busy(false); }
}

const sendReset = (c, email) => c.auth.resetPasswordForEmail(email, { redirectTo: `${base()}#library` });
async function resend(email, what = 'signup') {
  if (!email) return;
  try {
    const c = await client();
    const { error } = await (what === 'forgot' ? sendReset(c, email) : c.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${base()}#library` } }));
    if (error) throw error;
    host.toast(t('If {email} is waiting for a link, we sent it again.', { email }));
  } catch (err) { host.toast(explain(err)); }
}

async function google() {
  busy(true);
  try {
    const c = await client();
    const back = location.hash && location.hash !== '#' ? location.hash : '#library';
    const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: base() + back } });
    if (error) throw error;
  } catch (err) { fail(err); busy(false); }
}

function dialogSetup() {
  const d = $('dlg-auth');
  $('auth-form').addEventListener('submit', submit);
  $('auth-tabs').addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) setMode(b.dataset.m); });
  $('auth-tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); setMode(mode === 'signin' ? 'signup' : 'signin');
    $('auth-tabs').querySelector('[aria-selected=true]').focus();
  });
  $('auth-forgot').addEventListener('click', () => setMode('forgot'));
  $('auth-back').addEventListener('click', () => setMode('signin'));
  $('auth-sent-back').addEventListener('click', () => setMode('signin'));
  $('auth-resend').addEventListener('click', () => resend(sentTo, sentFor));
  $('auth-google').addEventListener('click', google);
  $('auth-x').addEventListener('click', () => { pending = null; closeAuth(); });
  d.addEventListener('cancel', () => { pending = null; });
  d.addEventListener('click', e => { if (e.target === d) { pending = null; closeAuth(); } });
  $('auth-eye').addEventListener('click', () => {
    const pw = $('auth-pass'), show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    $('auth-eye').setAttribute('aria-pressed', String(show));
    $('auth-eye').setAttribute('aria-label', show ? t('Hide password') : t('Show password'));
  });
}

// ---------------------------------------------------------------- saving the current analysis to the account
// The data type's link: which saved analysis the table on screen came from, so Save updates it.
async function needUser(why, then) {
  if (user) return true;
  pending = then;
  openAuth('signin', why);
  return false;
}

function askName(title, label, name = host.defaultTitle()) {
  return new Promise(res => {
    const d = $('dlg-name'), inp = $('name-in');
    $('dlg-name-h').textContent = title;
    $('name-ok').textContent = label;
    inp.value = name;
    const done = v => { d.removeEventListener('close', onClose); res(v); };
    const onClose = () => done(d.returnValue === 'ok' ? inp.value.trim().slice(0, 200) : null);
    d.addEventListener('close', onClose);
    d.showModal(); inp.select();
  });
}

let saving = false;
export async function saveToAccount(asNew = false) {
  if (saving) return;
  if (!await needUser(t('Sign in or create a free account to keep this analysis.'), () => { if (host.takeOpen()) saveToAccount(asNew); })) return;   // the table on screen comes along first
  const link = asNew ? null : host.getLink(user.id);
  let title = link?.title;
  if (!link) {
    title = await askName(t('Save to your account'), t('Save'));
    if (!title) return;
  }
  saving = true; host.paintCloud?.('saving');
  try {
    const c = await client();
    const doc = host.analysis();
    const row = { title, type: doc.type, k: host.k(), summary: host.summary().slice(0, 300), doc };
    let id = link?.id;
    if (id) {
      const { data, error } = await c.from('analyses').update(row).eq('id', id).select('id');
      if (error) throw error;
      if (!data.length) id = null;          // deleted elsewhere: save it as a new one instead
    }
    if (!id) {
      const { data, error } = await c.from('analyses').insert(row).select('id').single();
      if (error) throw error;
      id = data.id;
    }
    host.setLink({ id, title, user: user.id });
    list = null;
    // Saved while R was still starting: add the exact result line once R has it, if nothing changed meanwhile.
    if (!row.summary) {
      const at = JSON.stringify(row.doc.studies), scn = row.type;
      host.whenExact(async done => {
        const s = host.summary();
        if (done !== scn || host.scn() !== scn || !s || JSON.stringify(host.analysis().studies) !== at) return;
        try { await c.from('analyses').update({ summary: s.slice(0, 300) }).eq('id', id); list = null; } catch { /* the line is only a label */ }
      });
    }
    host.toast(t('Saved to your account as “{title}”', { title }), { label: t('My analyses'), fn: () => { location.hash = 'library'; } });
  } catch (err) { host.toast(explain(err)); }
  finally { saving = false; host.paintCloud?.(); }
}

// ---------------------------------------------------------------- My analyses
const TYPE_NAMES = () => host.typeNames();
const when = iso => {
  const d = new Date(iso), now = new Date();
  const l = getLang() === 'en' ? 'en-GB' : getLang();
  const sameDay = d.toDateString() === now.toDateString();
  try {
    return sameDay ? t('Today, {time}', { time: d.toLocaleTimeString(l, { hour: '2-digit', minute: '2-digit' }) })
      : d.toLocaleDateString(l, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  } catch { return d.toISOString().slice(0, 10); }
};

// My Data without an account. waiting: a table from before accounts had their own is still in this browser.
export const dataGate = waiting => `<div class="lib-gate">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 10h34v28H7zM7 19h34M7 28h34M19 19v19"/></svg>
      <h2>${esc(t('Sign in to use My Data'))}</h2>
      <p>${esc(t('Each account has its own My Data, and nobody else who uses this browser sees it on Pooled.'))}${waiting ? ` ${esc(t('The table already in this browser is kept. Sign in and Pooled asks whether it is yours.'))}` : ''}</p>
      <div class="cta"><button class="btn primary" type="button" data-auth="signin">${esc(t('Sign in'))}</button><button class="btn ghost" type="button" data-auth="signup">${esc(t('Create a free account'))}</button></div>
    </div>`;

let query = '';
export async function renderLibrary() {
  const root = $('lib-root'); if (!root) return;
  if (!accountsOn()) { root.innerHTML = `<p class="lib-empty">${esc(t('Accounts are not switched on for this copy of Pooled.'))}</p>`; return; }
  const u = user || storedUser();
  if (!u) {
    root.innerHTML = `<div class="lib-gate">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 6h20l8 8v28H10z"/><path d="M30 6v8h8M16 22h16M16 28h16M16 34h10"/></svg>
      <h2>${esc(t('Keep every analysis in one place'))}</h2>
      <p>${esc(t('Sign in to save analyses to your account and open them on any device. Pooled still works without an account.'))}</p>
      <div class="cta"><button class="btn primary" type="button" data-auth="signup">${esc(t('Create a free account'))}</button><button class="btn ghost" type="button" data-auth="signin">${esc(t('Sign in'))}</button></div>
    </div>`;
    return;
  }
  if (!list) root.innerHTML = `<div class="lib-load" role="status"><span class="spin" aria-hidden="true"></span>${esc(t('Loading your analyses…'))}</div>`;
  try {
    if (!list) {
      const c = await client();
      if (!user) { const { data } = await c.auth.getSession(); user = fromSession(data.session); if (!user) { paint(); renderLibrary(); return; } }
      const { data, error } = await c.from('analyses').select('id,title,type,k,summary,created_at,updated_at').order('updated_at', { ascending: false });
      if (error) throw error;
      list = data;
    }
  } catch (err) {
    root.innerHTML = `<div class="lib-empty"><p>${esc(explain(err))}</p><button class="btn" type="button" data-lib="retry">${esc(t('Try again'))}</button></div>`;
    return;
  }
  drawList();
}

function drawList() {
  const root = $('lib-root');
  const names = TYPE_NAMES();
  const cap = CAP[plan];
  const q = query.trim().toLocaleLowerCase(getLang());
  const shown = q ? list.filter(a => (a.title + ' ' + (a.summary || '') + ' ' + (names[a.type] || '')).toLocaleLowerCase(getLang()).includes(q)) : list;
  const rows = shown.map(a => `
    <li class="lib-row" data-id="${esc(a.id)}">
      <button class="lib-open" type="button" data-lib="open">
        <span class="lib-title">${esc(a.title)}</span>
        <span class="lib-meta"><span>${esc(names[a.type] || a.type)}</span>${a.k != null ? `<span>${esc(t(a.k === 1 ? '1 study' : '{n} studies', { n: a.k }))}</span>` : ''}${a.summary ? `<span class="lib-sum" dir="ltr">${esc(a.summary)}</span>` : ''}</span>
      </button>
      <span class="lib-date">${esc(when(a.updated_at))}</span>
      <span class="lib-acts">
        <button class="ico" type="button" data-lib="rename" aria-label="${esc(t('Rename {title}', { title: a.title }))}" title="${esc(t('Rename'))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l1-4 8-8 3 3-8 8zM11.5 5.5l3 3"/></svg></button>
        <button class="ico" type="button" data-lib="delete" aria-label="${esc(t('Delete {title}', { title: a.title }))}" title="${esc(t('Delete'))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10"/></svg></button>
      </span>
    </li>`).join('');
  root.innerHTML = `
    <div class="lib-bar">
      <p class="lib-count">${esc(t('{n} of {cap} saved', { n: list.length, cap }))} · <span class="lib-plan">${esc(plan === 'pro' ? t('Pro plan') : t('Free plan'))}</span></p>
      ${list.length > 5 ? `<label class="lib-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13 13l4 4"/></svg><input type="search" id="lib-q" value="${esc(query)}" placeholder="${esc(t('Search your analyses'))}" aria-label="${esc(t('Search your analyses'))}"></label>` : ''}
    </div>
    ${list.length ? (shown.length ? `<ol class="lib-list">${rows}</ol>` : `<p class="lib-empty">${esc(t('No saved analysis matches “{q}”.', { q: query }))}</p>`)
      : `<div class="lib-empty"><p>${esc(t('Nothing saved yet. On the Analyze page, choose Save to account to keep an analysis here.'))}</p><a class="btn primary" href="#analyze">${esc(t('Start an analysis'))}</a></div>`}`;
  const qi = $('lib-q');
  if (qi) qi.addEventListener('input', () => { query = qi.value; const at = qi.selectionStart; drawList(); const n = $('lib-q'); n.focus(); n.setSelectionRange(at, at); });
  if (location.hash === '#profile') drawAccountBox();
}

// Redraw whichever account page is open after sign-in, sign-out, a plan change or a language switch.
function refreshPages() { if (location.hash === '#library') renderLibrary(); else if (location.hash === '#profile') renderProfile(); else if (location.hash === '#feedback') renderFeedback(); }

// The Profile page: who you are signed in as, your plan, and the account actions.
export async function renderProfile() {
  const gate = $('prof-gate'), box = $('lib-account'); if (!gate || !box) return;
  if (!accountsOn()) { box.hidden = true; gate.innerHTML = `<p class="lib-empty">${esc(t('Accounts are not switched on for this copy of Pooled.'))}</p>`; return; }
  const u = user || storedUser();
  if (!u) {
    box.hidden = true;
    gate.innerHTML = `<div class="lib-gate">
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="17" r="8"/><path d="M9 41c2-8 8-12 15-12s13 4 15 12"/></svg>
      <h2>${esc(t('You are not signed in'))}</h2>
      <p>${esc(t('Sign in to see your account, or create one to save analyses and open them on any device.'))}</p>
      <div class="cta"><button class="btn primary" type="button" data-auth="signin">${esc(t('Sign in'))}</button><button class="btn ghost" type="button" data-auth="signup">${esc(t('Create a free account'))}</button></div>
    </div>`;
    return;
  }
  gate.innerHTML = '';
  drawAccountBox();
  // The saved count needs the list; load it quietly if this is the first page opened.
  if (!list) {
    try {
      const c = await client();
      if (!user) { const { data } = await c.auth.getSession(); user = fromSession(data.session); if (!user) { paint(); renderProfile(); return; } }
      const { data, error } = await c.from('analyses').select('id,title,type,k,summary,created_at,updated_at').order('updated_at', { ascending: false });
      if (error) throw error;
      list = data;
    } catch { /* the count just stays a link */ }
    if (location.hash === '#profile') drawAccountBox();
  }
}

function drawAccountBox() {
  const box = $('lib-account'); if (!box) return;
  const u = user || storedUser();
  box.hidden = !u;
  if (!u) return;
  const cap = CAP[plan];
  $('lib-acc-used').innerHTML = list ? `${esc(t('{n} of {cap} saved', { n: list.length, cap }))} · <a href="#library">${esc(t('My analyses'))}</a>` : `<a href="#library">${esc(t('My analyses'))}</a>`;
  $('lib-acc-email').textContent = u.email;
  $('lib-acc-plan').textContent = plan === 'pro' ? t('Pro plan') : t('Free plan');
  $('lib-acc-via').textContent = u.provider === 'google' ? t('Signed in with Google') : t('Signed in with email and password');
  // No Pooled password to change for Google-only accounts.
  const pw = box.querySelector('[data-lib="password"]');
  if (pw) pw.hidden = !u.hasPassword;
}

// ---------------------------------------------------------------- the Feedback page
// supabase/functions/feedback mails the message to Pooled's mailbox, with the account's address to answer to.
const FB_MAX = 4000;       // characters; the function has the same number
let fbOf = null;           // whose message is in the box

export function renderFeedback() {
  const gate = $('fb-gate'), form = $('fb-form'), u = user || storedUser();
  if (u && u.id !== fbOf) { fbOf = u.id; form.reset(); $('fb-err').hidden = true; $('fb-done').hidden = true; }   // never the words of another account
  form.hidden = !u || !$('fb-done').hidden;
  if (!u) $('fb-done').hidden = true;
  gate.innerHTML = u ? '' : !accountsOn() ? `<p class="lib-empty">${esc(t('Accounts are not switched on for this copy of Pooled.'))}</p>` : `<div class="lib-gate">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 10h34v24H22l-9 7v-7H7zM15 18h18M15 25h11"/></svg>
      <h2>${esc(t('Sign in to send feedback'))}</h2>
      <p>${esc(t('Your message comes from your account, so that we can answer you.'))}</p>
      <div class="cta"><button class="btn primary" type="button" data-auth="signin">${esc(t('Sign in'))}</button><button class="btn ghost" type="button" data-auth="signup">${esc(t('Create a free account'))}</button></div>
    </div>`;
  if (!u) return;
  const email = `<b dir="ltr">${esc(u.email)}</b>`;
  $('fb-from').innerHTML = t('Sent from your account, {email}. Our answer goes there.', { email });
  $('fb-done-p').innerHTML = t('If it needs an answer, we write to {email}.', { email });
}

async function sendFeedback(e) {
  e.preventDefault();
  const go = $('fb-go'), box = $('fb-text'), err = $('fb-err'), message = box.value.trim(), who = fbOf;
  if (go.disabled) return;
  const wrong = text => { err.textContent = text; err.hidden = false; };
  err.hidden = true;
  if (!message) { wrong(t('Write your message first.')); box.focus(); return; }
  if (message.length > FB_MAX) { wrong(t('Your message has {n} characters. The most is {max}.', { n: message.length, max: FB_MAX })); box.focus(); return; }
  go.disabled = true; go.textContent = t('Sending…');
  try {
    const { error } = await (await client()).functions.invoke('feedback', { body: { kind: $('fb-form').elements.kind.value, message } });
    if (error) throw error;
    if (fbOf !== who) return;
    $('fb-form').reset(); $('fb-done').hidden = false; renderFeedback(); $('fb-done').focus();
  } catch (x) {
    if (fbOf !== who) return;
    const status = x?.context?.status;   // none when the service could not be reached
    wrong(status === 429 ? t('That is the most messages for one day. Your text stays here: send it tomorrow, or write to {email}.', { email: 'pooledmeta@gmail.com' })
      : status === 401 ? t('Your sign-in has ended. Sign in again, then send your message.')
      : status ? t('Your message could not be sent. Your text stays here: try again later, or write to {email}.', { email: 'pooledmeta@gmail.com' })
      : t('Could not reach the account service. Check your connection and try again.'));
  } finally { go.disabled = false; go.textContent = t('Send'); }
}

function feedbackSetup() {
  $('fb-form').addEventListener('submit', sendFeedback);
  $('fb-again').addEventListener('click', () => { $('fb-done').hidden = true; renderFeedback(); $('fb-text').focus(); });
}

async function openRow(id) {
  try {
    const c = await client();
    const { data, error } = await c.from('analyses').select('id,title,doc').eq('id', id).single();
    if (error) throw error;
    host.openDoc(data.doc, data.title, { id: data.id, title: data.title, user: user.id });
    location.hash = 'analyze';
  } catch (err) { host.toast(explain(err)); }
}

async function renameRow(id) {
  const a = list.find(x => x.id === id); if (!a) return;
  const d = $('dlg-name'), inp = $('name-in');
  $('dlg-name-h').textContent = t('Rename analysis');
  $('name-ok').textContent = t('Rename');
  inp.value = a.title;
  d.showModal(); inp.select();
  const v = await new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'ok' ? inp.value.trim().slice(0, 200) : null), { once: true }));
  if (!v || v === a.title) return;
  try {
    const c = await client();
    const { error } = await c.from('analyses').update({ title: v }).eq('id', id);
    if (error) throw error;
    a.title = v; host.renameLink?.(id, v);
    drawList();
  } catch (err) { host.toast(explain(err)); }
}

async function deleteRow(id) {
  const a = list.find(x => x.id === id); if (!a) return;
  try {
    const c = await client();
    // Keep the whole row in memory so Undo can put it back exactly.
    const { data: full, error: e1 } = await c.from('analyses').select('id,title,type,k,summary,doc,created_at').eq('id', id).single();
    if (e1) throw e1;
    const { error } = await c.from('analyses').delete().eq('id', id);
    if (error) throw error;
    list = list.filter(x => x.id !== id);
    host.unlink?.(id);
    drawList();
    host.toast(t('Deleted “{title}”', { title: a.title }), {
      label: t('Undo'), fn: async () => {
        try {
          const { created_at, ...back } = full;
          const { error: e2 } = await c.from('analyses').insert(back);
          if (e2) throw e2;
          list = null; renderLibrary();
          host.toast(t('Restored “{title}”', { title: a.title }));
        } catch (err) { host.toast(explain(err)); }
      },
    });
  } catch (err) { host.toast(explain(err)); }
}

// Did this session start in the last minutes? The database's clock decides; delete_my_account asks the same.
async function signedInLately() {
  const { data, error } = await (await client()).rpc('signed_in_lately');
  if (error) throw error;
  return data === true;
}
const DELETING = 'pooled.deleting';   // in this tab only: the account that went to Google to be deleted

// One window: what is lost and, unless the person signed in just now, their password or Google. False if they keep the account or are on their way to Google.
async function confirmDelete() {
  const d = $('dlg-del'), pw = $('del-pass'), err = $('del-err');
  for (let msg = ''; ;) {
    const lately = await signedInLately(), viaGoogle = !lately && !user.hasPassword;
    $('del-n').textContent = t('This permanently deletes your account and every analysis and project saved in it, and its data in this browser. It cannot be undone.');
    $('del-f-pass').hidden = lately || viaGoogle; pw.value = '';
    $('del-google').hidden = !viaGoogle;
    $('del-go').textContent = viaGoogle ? t('Continue with Google') : t('Delete account');
    err.textContent = msg; err.hidden = !msg;
    d.returnValue = ''; d.showModal(); if (!$('del-f-pass').hidden) pw.focus();
    await new Promise(res => d.addEventListener('close', res, { once: true }));
    const pass = pw.value; pw.value = '';
    if (d.returnValue !== 'ok') return false;
    if (viaGoogle) {
      sessionStorage.setItem(DELETING, user.id);
      const { error } = await (await client()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${base()}#profile`, queryParams: { login_hint: user.email } } });
      if (error) { sessionStorage.removeItem(DELETING); throw error; }
      return false;
    }
    if (lately) { if (await signedInLately()) return true; msg = ''; continue; }   // the window was open too long
    if (!pass) { msg = t('Enter your current password.'); continue; }
    try { await prove(pass); return true; } catch (e) { msg = typeof e === 'string' ? e : explain(e); }
  }
}

async function deleteAccount() {
  try { if (!await confirmDelete()) return; } catch (err) { host.toast(explain(err)); return; }
  const again = { label: t('Try again'), fn: deleteAccount }; let wiped = false;
  // The pictures of saved projects first: the database cannot remove them by itself, and nobody could once the account is gone.
  try { wiped = await host.beforeDelete(); } catch { host.toast(t('Your account was not deleted, because the pictures in its projects could not all be removed. Check your connection, then try again.'), again); return; }
  try {
    const c = await client(), gone = user.id;
    const { error } = await c.rpc('delete_my_account');
    if (error) throw error;
    await c.auth.signOut({ scope: 'local' }).catch(() => {});
    try { localStorage.removeItem(STORE); } catch { /* fine */ }
    user = null; list = null; plan = 'free';
    paint(); host.deleted(gone); renderLibrary(); renderProfile();
    host.toast(t('Your account and everything saved in it are deleted.'));
  } catch (err) { if (wiped) host.toast(t('The pictures in your projects were removed, but deleting your account did not finish. Try again.'), again); else host.toast(explain(err)); }
}

function librarySetup() {
  // Enter in the password box means the red button. By itself a browser would take the first one, Keep my account.
  $('del-pass').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('del-go').click(); } });
  for (const sec of document.querySelectorAll('[data-view=library],[data-view=profile],[data-view=feedback],[data-view=data]')) sec.addEventListener('click', e => {
    const au = e.target.closest('[data-auth]');
    if (au) { openAuth(au.dataset.auth); return; }
    const b = e.target.closest('[data-lib]'); if (!b) return;
    const id = b.closest('.lib-row')?.dataset.id;
    const act = b.dataset.lib;
    if (act === 'open') openRow(id);
    else if (act === 'rename') renameRow(id);
    else if (act === 'delete') deleteRow(id);
    else if (act === 'retry') { list = null; renderLibrary(); }
    else if (act === 'password') openAuth('newpass', '', true);
    else if (act === 'delete-account') deleteAccount();
    else if (act === 'signout') signOut();
    else if (act === 'signout-all') signOutEverywhere();
  });
}

// ---------------------------------------------------------------- start
export function initAccount(h) {
  host = h;
  if (!accountsOn()) return;
  document.documentElement.classList.add('accounts');
  user = storedUser();
  paint();
  menuSetup();
  dialogSetup();
  librarySetup();
  feedbackSetup();
  const q = new URLSearchParams(location.search);
  const back = q.has('code') || q.has('error_description') || /error_description=/.test(location.hash);
  // Coming back from Google or an email link, or already signed in: start Supabase now.
  if (back || user) {
    client().then(async c => {
      const { data } = await c.auth.getSession();
      user = fromSession(data.session);
      paint();
      if (user) loadPlan();
      if (back) {
        const h = new URLSearchParams(location.hash.slice(1)), get = k => q.get(k) || h.get(k);
        const err = get('error_description'), hash = h.has('error_description') ? '#library' : location.hash;
        const deleting = sessionStorage.getItem(DELETING); sessionStorage.removeItem(DELETING);
        history.replaceState(null, '', location.pathname + hash);
        // Only Pooled's own words: anyone can write a link with any text in it.
        if (err) host.toast(get('error_code') === 'otp_expired' ? t('This link has expired or was already used. Ask for a new one.') : t('Sign-in did not finish. Try again.'));
        else if (user && deleting === user.id) deleteAccount();
        else if (user) host.toast(t('Signed in as {email}', { email: user.email }));
        else host.toast(t('Sign in to continue.'));
        refreshPages();
      }
    }).catch(() => { if (back) host.toast(t('Could not reach the account service. Check your connection and try again.')); });
  }
  h.onLang(() => { paint(); if (!$('dlg-auth').hidden && $('dlg-auth').open) setMode(mode); refreshPages(); });
}
export const currentUser = () => user;
// What saved projects (project-page.js) need from here.
export const accountKit = { user: () => user, client, needUser, askName, explain, when };
