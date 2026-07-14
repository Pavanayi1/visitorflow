# VisitorFlow

Visitor management system for BRND.ME — walk-in & kiosk self check-in, host approvals (in-app and by email reply), pre-registration/invites, badges, NDA capture, mailroom/deliveries, gate passes (material movement), watchlist, live on-premise monitoring, and role-based portals (admin / reception / security / employee / kiosk).

## Repository layout

| Path | What it is |
|---|---|
| [`clacode/`](clacode/) | The application. nginx-served single-file SPA (`index.html`) + a small Node/Express backend (`backend/`) that holds the shared datastore and sends SMTP email notifications. Runs as a two-service Docker Compose stack. |
| [`kiosk-android/`](kiosk-android/) | Minimal Android WebView **kiosk app** for a reception tablet — boots straight into self check-in. Gradle-free build script included (`build-apk.sh`). |

## Run the app

```bash
cd clacode
docker compose up -d --build
```

Then open the app (published on the reception server, e.g. `http://<server-ip>:8080`). See [`clacode/README.md`](clacode/README.md) for sign-in, SMTP setup, and email-reply approval, and [`clacode/SYSTEM_DESIGN.md`](clacode/SYSTEM_DESIGN.md) for architecture.

## Notes

- Application data lives in the backend's Docker volume (`/data/db.json`); SMTP credentials in `/data/smtp.json`. **These are never committed** — configure SMTP in the app's Workplace setup.
- The production seed ships with a single admin account; create the rest under **Users & roles**.

_Powered by Mensa IT Team._
