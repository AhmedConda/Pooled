// Mails what someone writes on the Feedback page to Pooled's mailbox. It runs on Supabase, because the key of the mail service
// must never be in the page. Set the secret RESEND_API_KEY under Edge Functions › Secrets.
// Who is writing comes from the database (feedback_turn in supabase/feedback.sql), never from the page.
// Plain JavaScript on purpose: tests/feedback.html runs this very file.
const TO = 'pooledmeta@gmail.com';
const FROM = 'Pooled feedback <onboarding@resend.dev>';   // Resend's own address: without a web address of ours it can only write to the owner of the Resend account
const KINDS = { question: 'Question', suggestion: 'Suggestion' };
const MAX = 4000;   // also in assets/account.js
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage', 'Access-Control-Allow-Methods': 'POST' };
const say = (status, error) => Response.json(error ? { error } : { ok: true }, { status, headers: CORS });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return say(405, 'method');
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) { console.error('RESEND_API_KEY is not set'); return say(503, 'mail'); }

  const { kind, message } = await req.json().catch(() => null) ?? {};
  const text = typeof message === 'string' ? message.trim() : '';
  if (!Object.hasOwn(KINDS, kind) || !text || text.length > MAX) return say(400, 'message');

  try {
    // Asked with the person's own session, so the database knows who it is.
    const turn = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/feedback_turn`, {
      method: 'POST', body: '{}',
      headers: { 'Content-Type': 'application/json', apikey: req.headers.get('apikey') ?? '', Authorization: req.headers.get('Authorization') ?? '' },
    });
    const from = await turn.json();
    if (!turn.ok) {
      if (from?.message === 'feedback limit') return say(429, 'limit');
      if (turn.status === 401 || turn.status === 403) return say(401, 'signin');
      console.error('feedback_turn', turn.status, from?.code); return say(500, 'database');
    }
    const start = text.replace(/\s+/g, ' ');
    const mail = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from: FROM, to: [TO], reply_to: from,
        subject: `${KINDS[kind]}: ${start.length > 70 ? `${start.slice(0, 70)}…` : start}`,
        text: `${KINDS[kind]} from ${from}\n\n${text}\n\n--\nSent from the Feedback page of Pooled. Your answer to this mail goes to ${from}.`,
      }),
    });
    if (!mail.ok) { console.error('Resend', mail.status, (await mail.text()).slice(0, 300)); return say(502, 'mail'); }
    return say(200);
  } catch (e) { console.error(e?.message); return say(502, 'mail'); }
});
