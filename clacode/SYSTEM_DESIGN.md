# VisitorFlow — System Design

> Visitor Management System for BRND.ME. Front-end is a single-file SPA (`index.html`) served as a static site by nginx. A small **Node/Express backend** (`backend/`) holds the **shared application datastore** and sends email notifications via SMTP (nodemailer). Both run as Docker services. All devices (admin, kiosk, employees) read/write the same data via the backend; `localStorage` is only an offline cache.

---

## 1. Overview

VisitorFlow is a self-contained visitor, mailroom, and material-movement management prototype. It covers the full front-desk lifecycle: pre-registration and invites, walk-in and kiosk self check-in, host approvals, badge issuance, NDA capture, parcel/mailroom logging, gate passes for material movement, live on-premise monitoring, a VIP/blacklist watchlist, and role-based portals.

- **Runtime:** Any modern browser. No build step, no dependencies, no external network calls at runtime (logos load from a remote URL but degrade gracefully).
- **Persistence:** `localStorage` key `vms_db` (data) and `vms_theme` (light/dark). Each browser keeps its own dataset.
- **Distribution:** Docker image (`nginx:alpine`) serving the single HTML file.

---

## 2. Architecture

### 2.1 Component shape

Everything is one HTML document with three top-level sections toggled by display state:

| Section | DOM id | Purpose |
|---|---|---|
| Login | `#login` | Email + password/PIN sign-in and demo-account quick chips |
| App shell | `#app` | Sidebar navigation, top bar, content region, modal, notifications |
| Kiosk | `#kiosk` | Full-screen self check-in flow for visitors at the front desk |

A single modal host (`#modalBg` / `#modal`) and a toast stack (`#toast`) are shared across the app.

### 2.2 Rendering model

- **State-driven, no framework.** Plain DOM + template literals. The current view is a single string assigned to `#content.innerHTML`.
- **Router:** `CURRENT` (page id) + `render()`. `render()` looks up a `view*` function in a dispatch map keyed by page id and calls it with the content element.
- **Navigation:** `NAV` array declares items, sections, icons, allowed roles, and optional badge keys. `buildNav()` renders sidebar entries filtered by the signed-in user's role. `go(id)` guards with `can(id)` then re-renders.
- **Global state variables:** `DB` (the whole dataset), `SESSION` (signed-in user object), `CURRENT` (active page), `BRANCH` (active branch/location filter).

### 2.3 Persistence & sync (shared backend datastore)

The whole `DB` object is stored as one versioned document on the backend (`/data/db.json`), and mirrored to `localStorage` as an offline cache.
- `load()` (async, at boot) fetches `GET /api/db`. If the store has data → adopt it. If the backend is reachable but uninitialised → seed from `seed` and `POST` it (first client bootstraps the shared store). If the backend is unreachable → fall back to the `localStorage` cache or `seed` (offline mode). Always **back-fills** missing `seed` keys.
- `save()` writes the `localStorage` cache immediately and debounces (500 ms) a `POST /api/db` of the whole document; the backend increments `version` and the client tracks it in `DB_VERSION`.
- **Cross-device sync:** `pollDB()` runs every 8 s — if the server `version` is newer than `DB_VERSION`, it adopts the new data and re-renders (skipped while a modal is open, an input is focused, the kiosk is showing, or a local save is pending, to avoid disrupting the operator).
- **Concurrency model:** last-write-wins on the whole document. Fine for a small front desk (a handful of concurrent operators); if two devices save within the same ~8 s window touching different records, the later save wins and can drop the other's change. Record-level APIs would remove this — see §8.
- **Cross-tab sync:** a `storage` event listener still syncs multiple tabs on the same machine instantly.
- **Backup/restore & reset** operate on the in-memory `DB` and therefore push to the shared store via `save()`.
- **Backup/restore:** `backupDB()` downloads a versioned JSON envelope (`_app`, `_org`, `_version`, `_exportedAt`, `_exportedBy`, `data`). `restoreDB()` validates shape, confirms, back-fills missing seed keys, and re-authenticates if the current user no longer exists.
- `resetDB()` clears storage and reloads the seed.

---

## 3. Deployment

| File | Role |
|---|---|
| `Dockerfile` | `nginx:alpine`; copies `nginx.conf` and `index.html`; `EXPOSE 80`; healthcheck via `wget` to `/`. |
| `nginx.conf` | Listens on 80; gzip; `no-cache` on `index.html`; **`/api/` → `proxy_pass http://backend:3000`**; SPA-style `try_files … /index.html`. |
| `backend/` | Node 20 + Express + nodemailer email service. `server.js` exposes `/api/health`, `/api/config` (GET/POST), `/api/test`, `/api/notify`; listens on 3000; healthcheck on `/api/health`. |
| `docker-compose.yml` | Two services — `backend` (internal only, `vf_data` volume at `/data`) and `visitorflow` (nginx, publishes the port, `depends_on: backend`). |

- **Two-service stack:** `visitorflow` (nginx) serves the SPA and proxies `/api/*` to the `backend` container over the compose network (resolved by service name `backend`). The backend is **not** published to the host — it's reachable only through the proxy.
- **Current host binding:** published on host static IP `172.16.0.26` at port `8080` (`172.16.0.26:8080:80`), reachable at `http://172.16.0.26:8080`.
- **Persistence:** SMTP config is written to `/data/smtp.json` on the `vf_data` named volume, surviving restarts/rebuilds.
- **Update flow:** edit `index.html` and/or `backend/`, then `docker compose up -d --build`.

---

## 4. Roles & permissions

Defined in `ROLES` and enforced through per-item `roles` arrays in `NAV` plus `can(page)`.

| Role | Label | Landing page | Scope |
|---|---|---|---|
| `admin` | Administrator | Dashboard | Full access incl. users, hosts, workplace setup |
| `reception` | Receptionist | Dashboard | Front-desk operations; no user/settings admin |
| `security` | Security | Dashboard | Monitoring + mailroom **view-only**; cannot register/approve |
| `employee` | Employee | Invite a visitor | Self-service only: own invites, approvals, mailroom, gate-pass requests |
| `kiosk` | Kiosk (Self check-in) | Kiosk overlay | Boots straight into the full-screen self check-in kiosk; no app console. "Exit" signs out to the login screen. One account per branch (tied to its `branch`). |

Role checks are **client-side only** (no server enforcement). `can()` gates navigation; individual views additionally branch on `SESSION.role` for finer control (e.g. security sees read-only mailroom/gate-pass actions).

### 4.1 Navigation map

- **Self-service (employee):** Invite a visitor · My visitors · Visitor approvals · My mailroom · Request gate pass
- **Front desk (admin/reception):** Check-in/out · Pre-registration · Approvals · Badges · NDA/Documents
- **Shared operational:** Mailroom/Deliveries (admin/reception/security) · Gate passes (admin/reception/security)
- **Monitoring:** Live on-premise · Watchlist (admin/security) · Visitor log
- **Administration (admin):** Users & roles · Workplace setup

Sidebar badge counters (`updateBadges()`): pending approvals, awaiting deliveries, pending gate passes, and — for employees — their own pending visitor approvals; plus the top-bar notification unread count.

---

## 5. Data model

All collections live under the single `DB` object (seeded from `seed`). Records use short random ids (`uid()`), ISO dates (`today()`), and 12-hour times (`nowTime()`). Records carry a `branch` for multi-location filtering (`vis()`, `invs()`, `dels()`, `gps()` filter by active `BRANCH`).

### 5.1 Entities

**`users`** — the single people directory (sign-in accounts **and** the host/recipient pool)
`{ id, name, email, role, branch, dept, empId, pass, mustChangePassword }`
- **Self-service password change:** the top-bar **Profile** button (`profileModal` → `changeMyPassword`) lets any signed-in user change their own password (current + new + confirm).
- **Forced change on first login / after admin reset:** new users (`saveUser`) and admin-reset users (`saveResetPwd`) get `mustChangePassword:true`. On login, `doLogin` opens a non-dismissable `forcePasswordModal` (`submitForcedPassword`); the `window.FORCE_PW` flag makes any close attempt sign out instead of bypassing. Clears the flag once a new password is set.
- Any user except a `kiosk` device account can be selected as a host, delivery recipient, or gate-pass requester. These pickers are **type-ahead** (`hostInput()` → `<input list=datalist>` of user names) rather than dropdowns, so they scale as staff grows. `hostUsers()` is the source; `hostDept()` supplies the gate-pass department and `hostEmail()` resolves the notification address. (There is no separate `hosts` collection — the earlier one was removed.)
- `empId` (Employee ID) is an optional field shown in the Users table + Add/Edit form + welcome email, and included in user search.
- **Company** fields on check-in and kiosk use `companyInput()` — a text input with a datalist of previously-seen company names (type-ahead suggestions).

**`visitors`** — visit records (the core log)
`{ id, name, phone, company, email, host, purpose, branch, status, checkIn, checkOut, date, badge, nda, invited }`
- `status`: `pending` | `checked-in` | `checked-out` | `rejected`
- `badge`: issued as `V-<seq>` on check-in/approval; null while pending

**`invites`** — pre-registrations
`{ id, name, email, phone, host, purpose, branch, date, code, status }`
- `code`: `INV-XXXXXX`; `status`: `expected` | `arrived`

**`deliveries`** — mailroom items
`{ id, ref, courier, type, recipient, branch, received, receivedBy, date, status, collected, notes }`
- `ref`: `PKG-<seq>`; `status`: `awaiting` | `collected`

**`gatepasses`** — material movement
`{ id, code, type, category, material, qty, unit, requestedBy, department, carrier, vehicleNo, purpose, branch, date, expectedReturn, status, approvedBy, approveTime, gateBy, gateTime, returnTime }`
- `code`: `GP-<seq>`; `type`: `outward` | `inward`; `category`: `returnable` | `nonreturnable`
- `status`: `pending` | `approved` | `exited` | `returned` | `rejected`
- `expectedReturn` applies only to `returnable` items (the field is hidden on the form for non-returnable, stored as null)
- `approveTime` logs when the pass was approved; `gateTime` logs the exit (outward) / entry (inward); `returnTime` logs the return — surfaced on the printable slip and CSV export

**`watchlist`** — VIP / blacklist
`{ id, name, type, reason }` — `type`: `vip` | `blacklist`

**`notifications`** — activity feed (capped at 30, newest first)
`{ id, text, time, read, target }` — `target` is a host/recipient name or null (broadcast to staff)

### 5.2 Configuration & counters (on `DB`)

`branches[]`, `purposes[]`, `customFields[]`, `welcomeMsg`, `requireApproval` (bool — default host-approval for walk-ins), `kioskApproval` (bool — require host approval for self/kiosk check-in), `autoBackup` (bool), `lastBackup`, and sequence counters `gpSeq`, `badgeSeq`, `delSeq`.

---

## 6. Feature modules

Each module is a `view*` render function plus its action handlers.

### 6.1 Dashboard (`viewDashboard`)
Stat cards (today total, on-premise, checked-out, expected, pending), recent activity table, hosts-visited / pre-registered / parcels-waiting KPIs, and a visitors-by-purpose bar breakdown. Security sees an advisory note.

### 6.2 Check-in / out (`viewCheckin`)
Register walk-ins (`checkinModal` → `doCheckin`), check in pre-registered guests, launch the kiosk. Check-in issues a badge unless host approval is required, in which case the record is `pending`. Watchlist matches raise a blacklist confirm / VIP notice. `checkout()` stamps exit time.

### 6.3 Pre-registration (`viewInvites`)
Create single (`inviteModal`) or bulk (`bulkModal`, paste `Name, Email, Host` lines) invites, show QR (`showInviteQR`), and check a guest in from an invite (`checkinFromInvite`).

### 6.4 Employee self-service
- **Invite a visitor** (`viewMyInvites`): invites where the employee is host; shows a banner for their awaiting deliveries.
- **My visitors** (`viewMyVisitors`): every visitor with `host===SESSION.name` — live status, arrival/departure times, badge — so the employee sees actual check-in entries, not just notifications.
- **Visitor approvals** (`viewMyApprovals`): visitors with `status==='pending'` and `host===SESSION.name`; Approve/Reject reuse `approve()`/`reject()`.
- **My mailroom** (`viewMyDeliveries`): all deliveries addressed to the employee, read-only.
- **Request gate pass** (`viewMyGatePass` / `myGpModal`): submits a `pending` gate pass for front-desk approval.

### 6.5 Approvals (`viewApprovals`)
Front-desk queue of all pending visitors for the branch. `approve()` → checked-in + badge + host notification; `reject()` → rejected + host notification.

### 6.6 Badges (`viewBadges` / `showBadge`)
Printable visitor badge (identity, host, purpose, check-in, date, QR of badge number, VIP marker). Uses browser print.

### 6.7 NDA / documents (`viewNDA`)
Track and collect NDA signatures (`signNDA` → `confirmNDA`); upload document templates (prototype — not stored).

### 6.8 Mailroom / deliveries (`viewDeliveries`)
Log parcels (`deliveryModal` → `saveDelivery`, notifies recipient), remind (`remindDelivery`), mark collected (`collectDelivery`), filter, and export CSV. Security is view-only.

### 6.9 Gate passes (`viewGatePass`)
Full register with status filter and CSV export. Lifecycle: create/approve (`saveGP`/`approveGP`), reject (`rejectGP` — available to admin/reception on **pending and approved** passes, i.e. any time before the material has exited), verify at gate (`markExitedGP`), mark returned (`markReturnedGP`), printable slip (`showGatePass`). Overdue returnable items are flagged. Action buttons are role- and status-gated.

### 6.10 Live on-premise (`viewOnPremise`)
Real-time list of currently checked-in visitors with watchlist flags and host counts.

### 6.11 Watchlist (`viewWatchlist`)
Add/remove VIP or blacklist entries. `watchHit(name)` is consulted at every check-in path.

### 6.12 Visitor log (`viewVisitors`)
Full searchable/filterable history — search (name/company/host/email), status, purpose, and **date** (with a Clear-date button) — with CSV export.

### 6.13 Users & roles (`viewUsers`)
A single Users directory — add, **edit**, remove, reset password, with **search (name/email/department) + role filter**. Columns: name, email, role, department, branch. There's no separate hosts tab; every non-kiosk user is automatically available as a host/recipient/requester across check-in, invites, deliveries, and gate passes.

### 6.14 Workplace setup (`viewSettings`)
Welcome message; **walk-in host-approval default** toggle (`requireApproval`); **self/kiosk host-approval** toggle (`kioskApproval`); branches, purposes, and custom check-in fields (chip lists); backup/restore; auto-backup-on-logout reminder; reset demo data.

---

## 7. Cross-cutting systems

### 7.1 Approval flow
**Approval applies to walk-in visitors only; pre-registered/invited guests are never re-approved** (the host already approved them by inviting them) — they check in straight to `checked-in` with a badge issued immediately. Two controls drive the walk-in case: `requireApproval` (default on) pre-ticks the "requires host approval" box on the **walk-in** front-desk form, and `kioskApproval` (default on) forces **new walk-in** kiosk self check-ins through approval. Any visit checked in from an invite (front-desk `checkinFromInvite` or kiosk invite-code) bypasses both. When approval is triggered, the visit is stored as `pending` with no badge, the host is notified, and they approve/reject from their **Visitor approvals** page (employees) or the front-desk **Approvals** page (admin/reception). Approval issues the badge and flips status to `checked-in`.

### 7.2 Notifications (`notify`, `myNotifications`, `toggleNotif`)
`notify(text, target)` prepends a record (target = a specific host/recipient name, or null for staff-wide). `myNotifications()` returns all records for non-employees, but for employees only those whose `target` equals their name — making the employee feed strictly user-specific. Unread count drives the top-bar bell badge; `markRead()` clears them. Feed is capped at 30.

### 7.3 Kiosk self check-in (`launchKiosk` … `kioskFinish`)
Full-screen multi-step flow (choose new/invited → details → NDA → done) with a step indicator. Verifies invite codes, honors the watchlist (blacklist routed to front desk). **New walk-in** self check-ins, when `kioskApproval` is on (default), are held as `pending` with a "waiting for your host" screen until the host approves. **Invite-code (pre-registered)** guests skip approval and check in immediately with a badge. Auto-returns to home after a timeout.

### 7.4 QR codes (`qrBuildMatrix`, `qrSVG`)
Self-contained ISO/IEC 18004 (Model 2, byte mode) encoder — Reed–Solomon EC, versions 1–6, fixed mask 0 — rendered inline as SVG. Used for invite codes, visitor badges, and gate-pass slips. No external library.

### 7.5 Theming
Light/dark via a `dark` body class and CSS custom properties; persisted in `vms_theme`; toggled from the top bar.

### 7.6 Shared UI helpers
`openModal`/`closeModal`, `toast`, `emptyState`, `statCard`, `stBadge`/`gpBadge`, `vAv`/`avColor`/`initials`, and CSV builders.

### 7.7 Email notifications (SMTP)
A backend service sends employees an email on every entry, in parallel with the in-app bell.
- **Config UI:** *Workplace setup → Email notifications (SMTP)* — host, port, SSL toggle, username, password, from-name/email, plus *Send test email*. The frontend talks to `GET/POST /api/config` and `POST /api/test`; the password is write-only (never returned; `hasPass` flag indicates one is stored). Config persists to `/data/smtp.json`; if host+user are cleared the stored password is wiped.
- **Send path:** frontend `emailHost(hostName, subject, heading, subtitle, intro, rows, callout)` resolves the employee's address via `hostEmail()` (looks up `DB.hosts` then `DB.users` by name) and POSTs to `/api/notify`. Calls are fire-and-forget — failures never block the UI; if SMTP isn't configured the backend returns `{sent:false}` and nothing happens.
- **Events wired:** new-user **welcome email** (sign-in URL + temp password + role, from `saveUser`), **visitor invitation to the guest** (`emailInvite` — invite code + host/date, from front-desk / employee / bulk invites), walk-in check-in (approval-needed / checked-in), host approve/reject, **checkout**, kiosk self check-in (both paths), delivery logged / reminder / **collected**, gate-pass create-&-approve / approve / reject / gate-verify / return.
- **Monitoring BCC:** an optional `monitorEmails` list (Workplace setup) is added as **BCC** to every notify / test / approval-confirmation send (`monitorBcc()`), giving audit/security a blind copy of all outbound mail.
- **HELO host:** the transport sets `name` to `heloHost` (config) or the sender domain, avoiding "Invalid HeloHost" rejections from strict servers (e.g. Rediffmail Pro).
- **Mail log:** every send/test/approval/IMAP/master event is appended to a capped (300-entry) persisted log at `/data/maillog.json` via `logEvent()`, exposed at `GET /api/logs` (+ `POST /api/logs/clear`). The frontend **📜 View mail log** button (SMTP settings) shows time / type / recipient / subject / status (sent · error · skipped · applied · ignored) for delivery verification.

### 7.9 One-time master passwords (protect Mail log + Reset)
**Clearing the mail log** and running **Reset all data** require a one-time master password, validated and consumed **server-side** so single-use is enforced across all devices and the codes are never exposed to the browser. (Viewing the mail log is not gated.)
- Store: `/data/masterpw.json` = `{ generatedAt, codes:[{ h:sha256(normalizedCode), used, usedAt, usedFor }] }` — **hashes only**, no plaintext. Normalization = uppercase, strip non-alphanumerics (so codes are case-insensitive and dashes optional).
- `GET /api/master/status` → `{configured,total,used,remaining}` (never returns codes). `POST /api/master/verify {code,purpose}` → hashes the input, finds an unused match, marks it used, logs a `master` event, returns `{ok,remaining}`.
- Frontend `requireMaster(purpose, cb)` prompts and calls verify; on success runs `cb`. Gated→action pairs: `mailLogClear()`→`mailLogClearDo()` and `resetWorkspace()`→`resetWorkspaceDo()`. Viewing (`mailLog()`→`mailLogView()`) and the in-modal Refresh are ungated (no code consumed).
- The 500 codes were generated once; the plaintext export was handed to the owner and is the only copy. The store lives in the `vf_data` volume — it survives rebuilds and **Reset all data** (reset only clears the app DB), but `docker compose down -v` would erase it. To re-issue, generate a new hashed `masterpw.json` and `docker cp` it into `/data`.
- **Template:** `renderEmail()` in `backend/server.js` builds a table-based HTML email adapted from the company template (BRND.ME logo, `VisitorFlow` eyebrow, heading/subtitle, greeting, intro, a details card of label/value rows, a tonal callout — green/amber/blue), footer **"powered by Mensa IT Team"**. Exported for testing; `email-preview.html` is a rendered sample.

### 7.8 Email-reply approval (IMAP poller)
Hosts can approve/reject a pending visit by **replying to the approval email**.
- Approval emails carry a token `[VF#<visitorId>]` in the subject (appended by `/api/notify` when the frontend passes `approvalId`).
- When enabled (`imapReplyApproval` + IMAP config), the backend polls the mailbox every 60 s (`ImapFlow`), parses unseen messages (`mailparser`), extracts the token, reads the reply body **above the quoted original** for approve/reject intent (`parseAction`), and calls `applyApproval()`.
- `applyApproval()` mutates the shared datastore directly (`/data/db.json`): sets `checked-in` + issues a badge (or `rejected`), adds a host-targeted notification, bumps the version — frontends pick it up on their next poll. It also emails the host a confirmation.
- **Anti-spoof:** the reply's `From` must match the host's stored email, else it's ignored. Messages are flagged `\Seen` after processing. Timestamps use `TZ=Asia/Kolkata` (set on the backend service).

---

## 8. Constraints & assumptions

- **Production seed = admin only.** Fresh installs seed a single admin account (`sreejith.r@mensabrands.com`) and empty operational collections; there are no demo users/records and no demo quick-login chips. Admin creates real reception/security/employee/kiosk accounts. **Reset workspace** (type `RESET`) clears all records back to this state.
- **Auth is still client-side.** User passwords live in `localStorage` and role enforcement is in the browser — fine for a trusted internal LAN tool, not hardened multi-tenant security. SMTP credentials, by contrast, live server-side in the backend volume.
- **Shared data across devices.** Application data lives in the backend's `/data/db.json` (whole-DB document, versioned); all devices sync via `GET/POST /api/db` + 8 s polling, with `localStorage` as an offline cache. This removed the earlier per-browser limitation and the ~5 MB `localStorage` ceiling.
- **Last-write-wins concurrency.** The whole document is replaced on save; concurrent edits from different devices within a poll window can clobber each other. Acceptable for a single front desk; **record-level/append APIs** (e.g. `POST /api/visitors`) are the next step if heavy concurrent writing becomes an issue.
- **Datastore is a JSON blob.** Simple and adequate at this scale; migrate to SQLite/Postgres if the dataset or query needs grow.
- **Multi-branch via filtering.** A single dataset partitioned by the `branch` field and the active `BRANCH` selector.
- **Uploaded files (NDA templates, restore picker beyond JSON) are not persisted** beyond what the code explicitly stores.
- **Remote assets** (BRND.ME logo) fail gracefully to text if unreachable; the app itself makes no runtime API calls.

---

## 9. Extension points

- **New page:** add a `NAV` entry (id, label, icon, roles, optional badge), a `view*` function, entries in the `render()` dispatch map and `titles` map, and any badge logic in `updateBadges()`.
- **New data field:** add it to the relevant `seed` collection/record; `load()` back-fill and `restoreDB()` keep older stored data compatible.
- **New config toggle:** add to `seed`, surface a control in `viewSettings`, and read `DB.<flag>` where needed.
- **New notification target:** pass a `target` name to `notify()` so it reaches a specific employee's feed.
