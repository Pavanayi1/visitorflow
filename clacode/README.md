# VisitorFlow — Docker (Production)
Containerized build of the BRND.ME VisitorFlow visitor management system. Two services: an nginx frontend (single-page app) and a small Node backend that sends email notifications via SMTP.
## Contents
- `Dockerfile` — nginx:alpine image that serves the app
- `nginx.conf` — server config (gzip, no-cache on HTML, `/api` → backend proxy)
- `index.html` — the VisitorFlow application
- `backend/` — Node + Express service: shared application datastore (`/api/db`) + nodemailer email (`server.js`, `package.json`, `Dockerfile`)
- `docker-compose.yml` — runs both services + a named volume for SMTP config
- `email-preview.html` — sample rendered notification email (reference only, not served)
## Build & run
```bash
docker compose up -d --build
```
The app is published at **http://172.16.0.26:8080**. The backend is internal-only, reached through the nginx `/api` proxy.
Stop / update:
```bash
docker compose down                 # stop
docker compose up -d --build        # rebuild after editing index.html or backend/
```
## Sign-in
The production build ships with **only the administrator account**:

| Role  | Email                      | Password |
|-------|----------------------------|----------|
| Admin | sreejith.r@mensabrands.com | 1234     |

Change this password on first login (**Users & roles → Reset password**), then create real reception, security, employee, and kiosk accounts under **Users & roles**. Employees land on their self-service portal; a Kiosk account boots straight into full-screen self check-in with no admin console.
## Email notifications (SMTP)
Configure the mail server under **Workplace setup → Email notifications (SMTP)**: host, port, username, password (app password for Gmail/O365), from-name/email, optional HELO/EHLO hostname (fixes "Invalid HeloHost" on strict servers like Rediffmail Pro), SSL toggle, and a *Send test email* button. Credentials are stored **server-side** in the backend's `/data` volume — never in the browser. Once configured, employees are automatically emailed on: **new-user welcome (login details)**, visitor check-in, approval requests/decisions, self check-in, deliveries logged/reminded/**collected**, and gate-pass approve/reject/gate/return. Emails use the BRND.ME template with a "powered by Mensa IT Team" footer.

**Mail log:** the **📜 View mail log** button (same panel) shows recent email activity — sends, test emails, and email-reply approvals — with recipient, subject and status (sent/error/skipped/applied/ignored), for verifying notifications are actually going out. Also available at `GET /api/logs`; backend also logs to `docker logs visitorflow-backend`.

**Email-reply approval (optional, IMAP):** enable it in the same panel and provide IMAP host/port (username/password default to the SMTP ones). Approval emails then carry a `[VF#…]` token; a host can **reply APPROVE or REJECT** and the backend (polling the mailbox every 60 s) checks the visitor in / rejects them and confirms by email. Only replies from the host's own address are accepted. Requires IMAP enabled on the mailbox; test it live after configuring.
## Notes
- **Application data** (visitors, invites, deliveries, gate passes, users) lives in the **shared backend datastore** (`/data/db.json` on the `vf_data` volume); all devices — admin, kiosk, employees — read/write the same data and sync every ~8 s. `localStorage` is only an offline cache. The first login after a clean start seeds the store with the admin-only production data. Use **Workplace setup → Backup & data security** to export/restore, and **Reset workspace** (type `RESET`) to clear all records back to admin-only. See `SYSTEM_DESIGN.md` §2.3 for the last-write-wins concurrency model.
- To update the app, edit `index.html` (or `backend/`) and re-run `docker compose up -d --build`. Data in the `vf_data` volume persists across rebuilds.
## Doing this with Claude Code
If you prefer to generate/iterate on this from the terminal, install Claude Code and run it in this folder:
```bash
npm install -g @anthropic-ai/claude-code
cd vms-docker
claude
```
Example prompts inside Claude Code:
- "Write a Dockerfile that serves index.html with nginx on port 80."
- "Add a docker-compose.yml mapping host 8080 to container 80."
- "Build the image and run a container, then curl localhost to verify."
Claude Code can run the `docker build` / `docker run` commands for you and fix any errors it hits.
