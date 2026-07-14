'use strict';
const express = require('express');
const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || '/data';
const CFG_PATH = path.join(DATA_DIR, 'smtp.json');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const MAILLOG_PATH = path.join(DATA_DIR, 'maillog.json');
const MASTER_PATH = path.join(DATA_DIR, 'masterpw.json');
const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.json({ limit: '25mb' }));

/* ---------------- SMTP config persistence ---------------- */
function readCfg() { try { return JSON.parse(fs.readFileSync(CFG_PATH, 'utf8')); } catch (e) { return null; } }
function writeCfg(c) { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {} fs.writeFileSync(CFG_PATH, JSON.stringify(c, null, 2)); }
function sanitize(c) {
  if (!c) return { configured: false };
  return {
    configured: !!(c.host && c.user),
    host: c.host || '', port: c.port || 587, secure: !!c.secure,
    user: c.user || '', fromName: c.fromName || '', fromEmail: c.fromEmail || '',
    heloHost: c.heloHost || '',
    hasPass: !!c.pass,
    imapHost: c.imapHost || '', imapPort: c.imapPort || 993, imapSecure: c.imapSecure !== false,
    imapUser: c.imapUser || '', hasImapPass: !!c.imapPass,
    imapReplyApproval: !!c.imapReplyApproval,
    monitorEmails: c.monitorEmails || ''
  };
}
function monitorBcc(c) { return String((c && c.monitorEmails) || '').split(/[\s,;]+/).filter(Boolean).join(',') || undefined; }
function heloName(c) {
  if (c.heloHost) return c.heloHost.trim();
  const src = (c.fromEmail || c.user || '');
  const at = src.indexOf('@');
  if (at >= 0) { const d = src.slice(at + 1).trim(); if (d) return d; }
  return 'visitorflow.local';
}
function transporter() {
  const c = readCfg();
  if (!c || !c.host || !c.user) return null;
  return { t: nodemailer.createTransport({ host: c.host, port: c.port, secure: !!c.secure, name: heloName(c), auth: { user: c.user, pass: c.pass } }), c };
}

/* ---------------- Mail activity log ---------------- */
let MAILLOG = [];
try { MAILLOG = JSON.parse(fs.readFileSync(MAILLOG_PATH, 'utf8')) || []; } catch (e) { MAILLOG = []; }
function logEvent(e) {
  const entry = Object.assign({ ts: new Date().toISOString() }, e);
  MAILLOG.unshift(entry);
  if (MAILLOG.length > 300) MAILLOG.length = 300;
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(MAILLOG_PATH, JSON.stringify(MAILLOG)); } catch (err) {}
  return entry;
}

/* ---------------- Shared application datastore (whole-DB document) ---------------- */
function readDb() { try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch (e) { return { version: 0, data: null }; } }
function writeDb(obj) { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {} fs.writeFileSync(DB_PATH, JSON.stringify(obj)); }

/* ---------------- Email template (BRND.ME VisitorFlow) ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function renderEmail(o) {
  o = o || {};
  const tones = { green: ['#EAF3DE', '#27500A'], amber: ['#FAEEDA', '#633806'], blue: ['#E6F1FB', '#0C447C'] };
  const [cbg, cfg] = tones[(o.callout && o.callout.tone)] || tones.green;
  const rows = Array.isArray(o.rows) ? o.rows : [];
  const rowsHtml = rows.map(r =>
    `<tr>
      <td style="padding:8px 0;font-size:13px;color:#5F5E5A;font-family:Arial,Helvetica,sans-serif;border-bottom:1px solid #ececec;">${esc(r.label)}</td>
      <td align="right" style="padding:8px 0;font-size:13px;font-weight:bold;color:#1a1a1a;font-family:Arial,Helvetica,sans-serif;border-bottom:1px solid #ececec;">${esc(r.value)}</td>
    </tr>`).join('');
  const detailsHtml = rows.length ? `
  <tr>
    <td style="padding:0 24px 20px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F1EFE8;border-radius:10px;">
        <tr><td style="padding:6px 18px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rowsHtml}</table>
        </td></tr>
      </table>
    </td>
  </tr>` : '';
  const calloutHtml = (o.callout && o.callout.text) ? `
  <tr>
    <td style="padding:0 24px 22px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${cbg};border-radius:10px;">
        <tr><td style="padding:14px 18px;font-size:13px;color:${cfg};font-family:Arial,Helvetica,sans-serif;">${esc(o.callout.text)}</td></tr>
      </table>
    </td>
  </tr>` : '';
  const greetingHtml = o.greeting ? `<div style="font-size:14px;color:#1a1a1a;margin-bottom:8px;font-family:Arial,Helvetica,sans-serif;">${esc(o.greeting)}</div>` : '';
  const introHtml = o.intro ? `<div style="font-size:14px;color:#444444;line-height:1.55;font-family:Arial,Helvetica,sans-serif;">${esc(o.intro)}</div>` : '';
  const subtitleHtml = o.subtitle ? `<div style="font-size:14px;color:#666666;margin-top:4px;font-family:Arial,Helvetica,sans-serif;">${esc(o.subtitle)}</div>` : '';

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(o.heading || 'VisitorFlow notification')}</title></head>
<body style="margin:0;padding:0;background-color:#f4f3ef;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f3ef;">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td align="center" style="padding:28px 24px 8px 24px;">
      <img src="https://brndme.in/wp-content/uploads/2025/01/cropped-BRND-ME-1.png" alt="BRND.ME" width="140" style="display:block;max-width:140px;height:auto;">
    </td></tr>
    <tr><td align="center" style="padding:6px 24px 18px 24px;">
      <div style="font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase;color:#0f766e;font-family:Arial,Helvetica,sans-serif;">VisitorFlow</div>
      <div style="font-size:22px;font-weight:bold;color:#1a1a1a;margin-top:8px;font-family:Arial,Helvetica,sans-serif;">${esc(o.heading || 'Notification')}</div>
      ${subtitleHtml}
    </td></tr>
    <tr><td style="padding:0 24px 18px 24px;">
      ${greetingHtml}
      ${introHtml}
    </td></tr>
    ${detailsHtml}
    ${calloutHtml}
    <tr><td style="padding:0 24px;"><div style="border-top:1px solid #ececec;"></div></td></tr>
    <tr><td align="center" style="padding:18px 24px 26px 24px;">
      <div style="font-size:12px;color:#888888;font-family:Arial,Helvetica,sans-serif;">BRND.ME VisitorFlow &middot; automated visitor notification</div>
      <div style="font-size:11px;color:#999999;margin-top:6px;font-family:Arial,Helvetica,sans-serif;">powered by Mensa IT Team</div>
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
}

/* ---------------- Routes ---------------- */
app.get('/api/health', (req, res) => res.json({ ok: true }));

/* shared application data */
app.get('/api/db', (req, res) => { const d = readDb(); res.json({ version: d.version || 0, data: d.data || null }); });
app.post('/api/db', (req, res) => {
  const b = req.body || {};
  if (!b.data || typeof b.data !== 'object') return res.status(400).json({ error: 'data object required' });
  const cur = readDb();
  const next = { version: (cur.version || 0) + 1, data: b.data, updatedAt: new Date().toISOString() };
  writeDb(next);
  res.json({ version: next.version });
});

app.get('/api/config', (req, res) => res.json(sanitize(readCfg())));

app.post('/api/config', (req, res) => {
  const b = req.body || {};
  const cur = readCfg() || {};
  const cfg = {
    host: (b.host || '').trim(),
    port: parseInt(b.port, 10) || 587,
    secure: !!b.secure,
    user: (b.user || '').trim(),
    pass: (b.pass !== undefined && b.pass !== '') ? b.pass : (cur.pass || ''),
    fromName: (b.fromName || '').trim(),
    fromEmail: (b.fromEmail || '').trim(),
    heloHost: (b.heloHost || '').trim(),
    imapHost: (b.imapHost || '').trim(),
    imapPort: parseInt(b.imapPort, 10) || 993,
    imapSecure: (b.imapSecure === undefined) ? true : !!b.imapSecure,
    imapUser: (b.imapUser || '').trim(),
    imapPass: (b.imapPass !== undefined && b.imapPass !== '') ? b.imapPass : (cur.imapPass || ''),
    imapReplyApproval: !!b.imapReplyApproval,
    monitorEmails: (b.monitorEmails || '').trim()
  };
  if (!cfg.host && !cfg.user) cfg.pass = '';
  if (!cfg.imapHost) cfg.imapPass = ''; // fully cleared → don't retain an orphaned password
  writeCfg(cfg);
  res.json(sanitize(cfg));
});

app.post('/api/test', async (req, res) => {
  const tr = transporter();
  if (!tr) { logEvent({ type: 'test', to: '', subject: 'SMTP test', status: 'skipped', detail: 'SMTP not configured' }); return res.status(400).json({ sent: false, error: 'SMTP not configured' }); }
  const to = ((req.body && req.body.to) || '').trim();
  if (!to) return res.status(400).json({ sent: false, error: 'Recipient required' });
  try {
    await tr.t.sendMail({
      from: `"${tr.c.fromName || 'BRND.ME VisitorFlow'}" <${tr.c.fromEmail || tr.c.user}>`,
      to,
      bcc: monitorBcc(tr.c),
      subject: 'VisitorFlow SMTP test',
      html: renderEmail({
        heading: 'SMTP test successful',
        subtitle: 'Your VisitorFlow email is configured',
        greeting: 'Hello,',
        intro: 'This is a test message confirming your SMTP settings work. Visitor, delivery and gate-pass notifications will now be delivered to your team automatically.',
        rows: [{ label: 'Sent at', value: new Date().toLocaleString() }],
        callout: { text: '✓ Your VisitorFlow notifications are ready to go.', tone: 'green' }
      })
    });
    logEvent({ type: 'test', to, subject: 'SMTP test', status: 'sent' });
    res.json({ sent: true });
  } catch (e) { const err = String((e && e.message) || e); logEvent({ type: 'test', to, subject: 'SMTP test', status: 'error', detail: err }); res.status(500).json({ sent: false, error: err }); }
});

app.post('/api/notify', async (req, res) => {
  const b = req.body || {};
  const to = (b.to || '').trim();
  let subject = b.subject || 'VisitorFlow notification';
  if (b.approvalId) subject += ` [VF#${b.approvalId}]`;
  const tr = transporter();
  if (!tr) { logEvent({ type: 'notify', to, subject, status: 'skipped', detail: 'SMTP not configured' }); return res.json({ sent: false, error: 'SMTP not configured' }); }
  if (!to) { logEvent({ type: 'notify', to: '', subject, status: 'error', detail: 'no recipient' }); return res.json({ sent: false, error: 'No recipient' }); }
  try {
    await tr.t.sendMail({
      from: `"${tr.c.fromName || 'BRND.ME VisitorFlow'}" <${tr.c.fromEmail || tr.c.user}>`,
      to,
      bcc: monitorBcc(tr.c),
      subject,
      html: renderEmail(b)
    });
    logEvent({ type: 'notify', to, subject, status: 'sent' });
    res.json({ sent: true });
  } catch (e) { const err = String((e && e.message) || e); logEvent({ type: 'notify', to, subject, status: 'error', detail: err }); res.status(500).json({ sent: false, error: err }); }
});

app.get('/api/logs', (req, res) => { const n = Math.min(parseInt(req.query.limit, 10) || 100, 300); res.json({ logs: MAILLOG.slice(0, n) }); });
app.post('/api/logs/clear', (req, res) => { MAILLOG = []; try { fs.writeFileSync(MAILLOG_PATH, '[]'); } catch (e) {} res.json({ ok: true }); });

/* ---------------- One-time master passwords (protect mail log + reset) ---------------- */
function sha256hex(s) { return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex'); }
function readMaster() { try { return JSON.parse(fs.readFileSync(MASTER_PATH, 'utf8')); } catch (e) { return null; } }
function writeMaster(o) { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {} fs.writeFileSync(MASTER_PATH, JSON.stringify(o)); }
function normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); } // ignore case, spaces, dashes

app.get('/api/master/status', (req, res) => {
  const m = readMaster();
  if (!m || !Array.isArray(m.codes)) return res.json({ configured: false, total: 0, used: 0, remaining: 0 });
  const used = m.codes.filter(c => c.used).length;
  res.json({ configured: true, total: m.codes.length, used, remaining: m.codes.length - used, generatedAt: m.generatedAt || null });
});

app.post('/api/master/verify', (req, res) => {
  const m = readMaster();
  const purpose = (req.body && req.body.purpose) || 'operation';
  if (!m || !Array.isArray(m.codes)) return res.json({ ok: false, error: 'Master passwords not set up on the server' });
  const h = sha256hex(normCode(req.body && req.body.code));
  const entry = m.codes.find(c => c.h === h);
  if (!entry) { logEvent({ type: 'master', to: '', subject: purpose, status: 'error', detail: 'invalid master password' }); return res.json({ ok: false, error: 'Invalid master password' }); }
  if (entry.used) { logEvent({ type: 'master', to: '', subject: purpose, status: 'error', detail: 'master password already used' }); return res.json({ ok: false, error: 'This master password has already been used' }); }
  entry.used = true; entry.usedAt = new Date().toISOString(); entry.usedFor = purpose;
  writeMaster(m);
  const remaining = m.codes.filter(c => !c.used).length;
  logEvent({ type: 'master', to: '', subject: purpose, status: 'applied', detail: 'one-time master password consumed · ' + remaining + ' remaining' });
  res.json({ ok: true, remaining });
});

/* ---------------- Email-reply approval (IMAP poller) ---------------- */
function rid() { return Math.random().toString(36).slice(2, 9); }
function nowLocal() { return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }); }
function lookupHostEmail(db, name) {
  if (!name) return '';
  const h = (db.hosts || []).find(x => x.name === name); if (h && h.email) return h.email;
  const u = (db.users || []).find(x => x.name === name); return (u && u.email) || '';
}
function applyApproval(id, action, fromEmail) {
  const store = readDb(); const db = store.data;
  if (!db || !Array.isArray(db.visitors)) return false;
  const v = db.visitors.find(x => x.id === id);
  if (!v || v.status !== 'pending') return false; // unknown or already actioned
  const hostAddr = (lookupHostEmail(db, v.host) || '').toLowerCase();
  if (hostAddr && fromEmail && hostAddr !== fromEmail.toLowerCase()) { console.log('[approval] sender', fromEmail, '≠ host', hostAddr, '— ignored'); logEvent({ type: 'approval', to: fromEmail, subject: v.name, status: 'ignored', detail: 'reply not from host (' + hostAddr + ')' }); return false; }
  const now = nowLocal();
  db.notifications = db.notifications || [];
  if (action === 'approve') {
    v.status = 'checked-in'; v.checkIn = now; v.badge = 'V-' + (db.badgeSeq || 1001); db.badgeSeq = (db.badgeSeq || 1001) + 1;
    db.notifications.unshift({ id: rid(), text: `${v.name} approved by email — checked in`, time: now, read: false, target: v.host });
  } else {
    v.status = 'rejected';
    db.notifications.unshift({ id: rid(), text: `Entry rejected by email for ${v.name}`, time: now, read: false, target: v.host });
  }
  if (db.notifications.length > 30) db.notifications.pop();
  writeDb({ version: (store.version || 0) + 1, data: db, updatedAt: new Date().toISOString() });
  console.log(`[approval] ${v.name} → ${action} (badge ${v.badge || '—'})`);
  logEvent({ type: 'approval', to: hostAddr || fromEmail || '', subject: `${v.name} → ${action}`, status: 'applied', detail: action === 'approve' ? ('badge ' + v.badge) : 'rejected' });
  // fire-and-forget confirmation to the host
  const tr = transporter();
  if (tr && hostAddr) {
    tr.t.sendMail({
      from: `"${tr.c.fromName || 'BRND.ME VisitorFlow'}" <${tr.c.fromEmail || tr.c.user}>`,
      to: hostAddr,
      bcc: monitorBcc(tr.c),
      subject: `Visitor ${action === 'approve' ? 'approved' : 'rejected'} — ${v.name}`,
      html: renderEmail({
        heading: action === 'approve' ? 'Visitor approved' : 'Visitor rejected',
        greeting: 'Hi ' + String(v.host || 'there').split(' ')[0] + ',',
        intro: action === 'approve' ? `Your reply was received — ${v.name} has been approved and checked in.` : `Your reply was received — entry for ${v.name} has been rejected.`,
        rows: [{ label: 'Visitor', value: v.name }, { label: 'Badge', value: v.badge || '—' }, { label: 'Time', value: now }],
        callout: { text: action === 'approve' ? '🟢 On premise now.' : '⛔ Not admitted.', tone: action === 'approve' ? 'green' : 'amber' }
      })
    }).catch(() => {});
  }
  return true;
}
function parseAction(text) {
  // consider only the reply body above the quoted original (lines starting with ">")
  const lines = String(text || '').split(/\r?\n/).filter(l => !/^\s*>/.test(l));
  const body = lines.join(' ').toLowerCase();
  if (/\b(approve|approved|accept|accepted|yes)\b/.test(body)) return 'approve';
  if (/\b(reject|rejected|deny|denied|decline|declined|no)\b/.test(body)) return 'reject';
  return null;
}
let _imapBusy = false;
async function pollInbox() {
  if (_imapBusy) return;
  const c = readCfg();
  if (!c || !c.imapReplyApproval || !c.imapHost) return;            // feature off / not configured
  const user = c.imapUser || c.user, pass = c.imapPass || c.pass;
  if (!user || !pass) return;
  _imapBusy = true;
  const client = new ImapFlow({ host: c.imapHost, port: c.imapPort || 993, secure: c.imapSecure !== false, auth: { user, pass }, logger: false });
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = await client.search({ seen: false }, { uid: true });
      for (const uid of (uids || [])) {
        try {
          const msg = await client.fetchOne(uid, { source: true }, { uid: true });
          if (msg && msg.source) {
            const mail = await simpleParser(msg.source);
            const m = String(mail.subject || '').match(/\[VF#([A-Za-z0-9]+)\]/);
            if (m) {
              const action = parseAction(mail.text || (mail.html ? String(mail.html).replace(/<[^>]+>/g, ' ') : ''));
              const from = (mail.from && mail.from.value && mail.from.value[0] && mail.from.value[0].address) || '';
              if (action) applyApproval(m[1], action, from);
            }
          }
        } catch (e) { console.log('[imap] message error', String(e && e.message || e)); }
        try { await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true }); } catch (e) {}
      }
    } finally { lock.release(); }
  } catch (e) {
    console.log('[imap] poll error:', String(e && e.message || e));
    logEvent({ type: 'imap', to: c.imapHost || '', subject: 'mailbox poll', status: 'error', detail: String(e && e.message || e) });
  } finally {
    try { await client.logout(); } catch (e) {}
    _imapBusy = false;
  }
}

if (require.main === module) {
  app.listen(PORT, () => console.log('VisitorFlow backend listening on :' + PORT));
  setInterval(() => { pollInbox().catch(() => {}); }, 60000);
}
module.exports = { app, renderEmail, applyApproval, parseAction };
