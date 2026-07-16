# VisitorFlow — UI Structure & Redesign Brief

Source: `clacode/index.html` (single-file SPA, vanilla JS/DOM + one inline `<style>` block, no framework). Use this doc to validate/adjust direction before any visual changes are made.

## 1. Current Structure

### Roles (`ROLES` object, drives nav + colors + permissions)
- `admin`
- `reception`
- `security` (view-only on most modules — cannot register/approve visitors)
- `employee` (default view: `myinvites`)
- `kiosk` (full-screen self check-in mode, bypasses main app shell)

### Screens / views (each is a `view*(c)` render function)
| Function | Screen |
|---|---|
| `viewDashboard` | Home / stats overview |
| `viewCheckin` | Walk-in check-in (staff-assisted) |
| `viewInvites` | Pre-registration / invites (admin/reception) |
| `viewMyInvites` | Employee's own invites |
| `viewMyVisitors` | Employee's own visitors |
| `viewMyApprovals` | Employee's pending approvals |
| `viewMyDeliveries` | Employee's parcels/mailroom |
| `viewApprovals` | Host approval queue (admin/reception) |
| `viewBadges` | Visitor badge print/preview |
| `viewNDA` | NDA capture |
| `viewDeliveries` | Mailroom/deliveries log |
| `viewGatePass` | Material/gate pass movement |
| `viewMyGatePass` | Employee's gate passes |
| `viewOnPremise` | Live on-premise monitoring |
| `viewWatchlist` | Watchlist management |
| `viewVisitors` | Visitor directory/log |
| `viewUsers` | Users & roles admin |
| `viewSettings` | Workplace / SMTP / branch settings |

### App shell (non-kiosk)
- **Sidebar** (`.sidebar`, 230px, dark `#0f172a` bg) — grouped by `.nav-sec` section labels, `.nav-item` links, `.nav-item.active` = filled bg + brand-colored left border, `.nav-badge` red pill for counts.
- **Topbar** (`.topbar`, 62px, sticky, white) — `.branch-pill` (current site), `.bell` notification icon w/ `.cnt` badge, `.who` (name+role) + `.avatar` (role-colored initials circle).
- **Content area** (`.content`) — `.stats` grid of `.stat` cards, `.card` blocks with `.hd` header, tables (`<table>/<th>/<td>`) for nearly every list view.
- **Modals** (`.modal-bg` / `.modal`) for all create/edit/confirm flows.
- **Toasts** (`.toast`, bottom-right stack) for transient feedback.

### Kiosk mode (`#kiosk`, full-screen overlay)
- Full-bleed gradient background (`linear-gradient(135deg,#1e3a8a,#2563eb 55%,#3b82f6)`).
- `.k-card` — white rounded (22px radius) centered panel, heavy shadow.
- `.k-choices` / `.k-choice` — large 2-up tap targets with emoji icon, hover-lift.
- `.k-chips` / `.k-chip` — pill-shaped multi-select (e.g. purpose of visit).
- `.k-big` / `.k-big.ghost` — large primary/secondary action buttons.
- `.k-steps` / `.k-dot` — step progress dots (who → form → nda → done).
- `.k-badge-no` — large printed badge number display.

### Reusable components
- **Buttons**: `.btn` (solid brand fill), `.btn.ghost`, `.btn.danger`, `.btn.ok`, `.btn.sm` — differentiated only by color fill, not shape/weight.
- **Badges/status pills**: `.badge` base + `.b-in` (green), `.b-pend` (amber), `.b-rej` (red), `.b-vip` (purple), `.b-black` (dark, watchlist).
- **Printed visitor badge**: `.vbadge` — bordered card with brand header, avatar circle, dashed-divider meta list.
- **Inputs**: `.inp` — bordered, 9px radius, brand-colored focus ring.
- **Login card / demo accounts**: `.login-card`, `.demo-accts`, `.demo-chip` (quick-login shortcuts).

## 2. Current Design Tokens

```
--brand:      #2563eb   (primary blue)
--brand-dark: #1e40af
--brand-light:#eff6ff
--ink:        #0f172a   (text)
--muted:      #64748b   (secondary text)
--line:       #e2e8f0   (borders)
--bg:         #f1f5f9   (page background)
--card:       #ffffff
--green / --green-bg:   #16a34a / #dcfce7   (checked-in / approved)
--amber / --amber-bg:   #d97706 / #fef3c7   (pending)
--red   / --red-bg:     #dc2626 / #fee2e2   (rejected / alerts)
--purple/ --purple-bg:  #7c3aed / #f3e8ff   (VIP)
--radius: 12px
--shadow: 0 1px 3px rgba(15,23,42,.08), 0 1px 2px rgba(15,23,42,.04)   (single value, reused everywhere)
```
Font: system stack (`-apple-system, Segoe UI, Roboto...`), base 14px, line-height 1.5.
Dark mode exists (`body.dark`) via token overrides — functional but flat, no dedicated dark shadows/borders.

## 3. Where It Feels Dated / Inconsistent

1. Generic default-blue "SaaS admin template" palette — no distinct brand identity for VisitorFlow/BRND.ME beyond the logo pill.
2. One flat `--shadow` value reused on cards, stats, and modals — no depth hierarchy; modals use a heavier one-off shadow inconsistent with cards.
3. `.stat` cards are plain bordered boxes with a number + small icon — dated dashboard look.
4. Tables are dense/utilitarian — no zebra striping, no row density options, one generic `.empty` state reused everywhere.
5. `.btn` variants differ only by solid color fill — no real primary/secondary/tertiary visual hierarchy (ghost vs. default nearly indistinguishable in dark mode).
6. No spacing/radius scale — hardcoded px values scattered (7, 8, 9, 10, 12, 14, 16, 18, 22px) causing subtle misalignment between cards, modals, inputs.
7. Kiosk screen (`#kiosk`, `.k-card`, `.k-choice`) is the most modern-feeling part of the app — rounded, high-touch-target, gradient-forward — making the rest of the app look older by comparison.
8. Badge/pill pattern (`.badge`, `.b-*`) is good but underused elsewhere (stat cards, nav) for consistency.

## 4. Proposed Redesign Direction

**Visual direction**: keep the professional B2B feel, shift brand color from stock blue (`#2563eb`) toward a less generic indigo (e.g. `#4f46e5`), introduce a real 3-tier elevation scale (subtle/card, medium/hover, high/modal) instead of one shared shadow, bump card/modal radius to 14–16px while keeping inputs/chips smaller (~8px) for hierarchy, and use the kiosk screen's aesthetic as the reference style to extend across login and the rest of the app.

**Priority items, in order:**
1. Dashboard stat cards (`viewDashboard`, `.stat`/`.stats`) — icon-in-tinted-circle, trend indicators, hover-lift.
2. Extend kiosk's rounded/gradient language into `#login` and general shell.
3. Tables (`viewVisitors`, `viewDeliveries`, `viewGatePass`, `viewUsers`, etc.) — zebra rows, sticky headers, better empty states.
4. Sidebar active state (`.nav-item.active`) — pill/rounded background instead of thin left border only.
5. Button hierarchy (`.btn` family) — real primary/secondary/ghost/destructive states with hover/active/disabled.
6. Modals (`.modal`) — standardize on the new elevation scale, shared with cards.
7. Badges (`.badge`, `.b-*`) — formalize as documented tokens, reuse in `.nav-badge` and toasts.
8. Dark mode (`body.dark`) — contrast audit; add dark-specific borders/shadows since flat shadows disappear on dark backgrounds.

---
*Validate this structure and direction before implementation begins. Once confirmed, redesign can proceed screen-by-screen starting with Dashboard + Kiosk/Login.*
