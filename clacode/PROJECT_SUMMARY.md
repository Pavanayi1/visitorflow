# VisitorFlow — Project Summary & Handoff

This doc exists so a fresh Claude Code session (on another laptop, or after a long gap) can pick this project up with full context. `README.md` covers the quick-start commands; this file covers **what the app actually does, how it's built, and things that aren't obvious from just reading the code.**

## What this is

A visitor management system for BRND.ME ("VisitorFlow") — single static `index.html` file (vanilla HTML/CSS/JS, no build step, no framework, no external JS dependencies), served by nginx in a Docker container. All application data lives in the browser's `localStorage` — **there is no backend/database/server-side persistence.**

## Moving to another machine

1. Copy the entire project folder (all files listed below) to the new laptop — there's no git repo here, so use a zip/drive/AirDrop/etc.
2. On the new machine, make sure Docker Desktop is installed and running (`docker info` should succeed, not error).
3. From the project folder: `docker compose up -d --build`
4. Open `http://localhost:8080`.

That's it — no environment variables, no secrets, no external services to configure. See `README.md` for the exact commands and demo logins.

**Heads up on Docker Desktop installs from a Claude Code session:** if Claude tries to `brew install --cask docker` from within its own shell, the post-install step that symlinks CLI helpers requires `sudo` with an interactive password prompt, which a non-interactive agent shell cannot supply — the install rolls back. The reliable path Claude used here: download the `.dmg` directly (`curl` from `desktop.docker.com`), `hdiutil attach`, copy `Docker.app` into `/Applications` manually, then `open -a Docker` and have the human enter their password in the one-time GUI setup dialog that appears on screen.

## File structure

| File | Purpose |
|---|---|
| `index.html` | The entire application — all HTML/CSS/JS in one file. ~2,700 lines. |
| `Dockerfile` | `nginx:alpine`, copies `index.html` + `nginx.conf` into the image. Healthcheck uses `http://127.0.0.1/` (not `localhost` — see gotcha below). |
| `nginx.conf` | gzip on, `no-cache` header on `index.html` specifically so updates aren't stuck behind browser cache. |
| `docker-compose.yml` | Maps host `8080` → container `80`, named container `visitorflow`. |
| `.dockerignore` | Excludes `.git`, markdown files, etc. from the build context. |
| `README.md` | Quick-start: build/run commands, demo credentials table. |
| `.claude/launch.json` | Local dev convenience — runs `python3 -m http.server 8090` so Claude's browser-preview tooling can test `index.html` directly without Docker (separate port from the real container on 8080, so both can run at once). |

**Gotcha already hit and fixed:** the Dockerfile's `HEALTHCHECK` originally used `wget http://localhost/`, which resolves to `::1` (IPv6) inside the container. nginx wasn't listening on IPv6, so Docker reported the container `unhealthy` even though it was serving fine over IPv4. Fixed by pointing the healthcheck at `127.0.0.1` explicitly. If you ever see `(unhealthy)` in `docker ps` despite the app working in a browser, this class of bug is the first thing to check.

## Roles & demo logins (password `1234` for all)

| Role | Email | Can do |
|---|---|---|
| Administrator | `sreejith.r@mensabrands.com` | Everything, incl. Users & Roles, Workplace Setup, backup/restore |
| Receptionist | `reception@brndme.in` | Check-in/out, pre-registration, approvals, badges, NDA, deliveries, gate passes |
| Security | `security@brndme.in` | Live on-premise view, watchlist, visitor log, deliveries (view), gate pass verification |
| Employee (self-service) | `priya@brndme.in`, `arjun@brndme.in`, `sara@brndme.in`, `rohit@brndme.in` | Two pages only: invite a visitor, request a gate pass — scoped to their own data |

Employee accounts are tied 1:1 to the seeded "Hosts" directory entries (same name/email). New hosts added via **Users & Roles → Add host** do *not* automatically get a login — that's a manual follow-up step (add a matching user with role `employee`) if you want that host to self-serve.

## Feature map (what's actually implemented)

**Visitor lifecycle** — walk-in check-in, pre-registration/invites with QR codes, host approval workflow, badge issuance + printable badge card, NDA e-signature capture, checkout, self-service kiosk mode (guest-facing, no login) with watchlist blacklist/VIP handling.

**Mailroom / deliveries** — log a parcel against a recipient, mark collected, reminders. Notifications are **targeted to the specific recipient** if they have an employee login — not broadcast to everyone.

**Gate pass management (material movement)** — separate from visitor tracking. Outward/inward, returnable/non-returnable, full lifecycle: request → approve/reject (admin/reception) → verify at gate (admin/reception/security) → mark returned. Overdue returnable items are flagged automatically. Printable gate pass slip with QR. Employees can self-submit requests scoped to their own name.

**Employee self-service portal** — logging in as an `employee` role lands on a single-purpose page (not the full dashboard): invite visitors and request gate passes, nothing else. Notification bell is filtered so employees only see notifications addressed to them; staff roles see everything.

**QR codes are real, not decorative** — badges and invite/gate-pass codes use a from-scratch ISO/IEC 18004 (Model 2) encoder written in plain JS: Reed-Solomon error correction, proper finder/timing/alignment patterns, BCH-encoded format info. No external library, no CDN call. It was round-trip-verified (encode → decode → compare) during development, not just visually approved — an earlier version of this feature was pure decorative random noise that looked like a QR code but couldn't actually be scanned.

**Cross-tab sync** — a `storage` event listener re-syncs in-memory state when another tab in the *same browser* writes to `localStorage`, so e.g. an admin's already-open tab picks up a delivery an employee just logged in another tab without needing a manual refresh.

**Password reset** — admin can reset any user's (management or employee) password from Users & Roles; the quick-login demo chips on the sign-in screen always reflect each user's *current* password, not a hardcoded default.

**Dark mode, multi-branch, backup/restore** — theme toggle persisted in `localStorage`; a branch switcher scopes visitors/invites/deliveries/gate-passes (but not the Hosts/Users directory, which is global); Workplace Setup has full JSON export/import and a "reset demo data" wipe.

## Architecture limitations worth knowing before you extend this

- **No cross-device/cross-browser sync.** Everything is `localStorage`, scoped to one browser profile on one machine. An admin on a different laptop, or the same laptop in an incognito window, will *not* see data created by an employee elsewhere. The cross-tab fix above only covers multiple tabs in the *same* browser. If real multi-device usage is needed (e.g. actual employees on their own laptops, reception on a different machine), this needs a real backend + database — a materially bigger change than anything done so far, discussed but explicitly deferred by the user ("this is for testing... will do that once this is live").
- **No HTML-escaping on user-entered text** anywhere in the app (visitor names, delivery notes, gate pass material descriptions, etc. are interpolated directly into template strings). This is a pre-existing, consistent pattern across the whole file, not something introduced by any single feature — worth fixing globally in one pass if this ever goes further than an internal prototype/demo.
- **Seed data vs. live data**: the hardcoded `seed` object in `index.html` only applies to a browser that has never had `vms_db` in its `localStorage`. If you edit the seed (e.g. change a demo email, add a demo user) and test in a browser that already ran an older version, you won't see the change until you clear that origin's storage or use **Workplace Setup → Reset demo data**. This has caused confusion more than once during development — always clear storage before verifying a seed-data change.

## Working with this file in Claude Code

If you ask Claude to add or change something on the new laptop, it should:
1. Edit `index.html` directly (it's the only file with app logic).
2. Verify changes by serving the file locally first — `.claude/launch.json` already has a `visitorflow-static` config on port 8090 for exactly this, so Docker on 8080 doesn't need to be touched just to test a UI change.
3. Only rebuild/restart the actual container (`docker compose up -d --build`) once a change is verified working.
4. Clear `localStorage` (or note it as a caveat) when testing anything that touches seed data, per the gotcha above.
