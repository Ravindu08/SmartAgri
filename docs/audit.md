# Audit (phase 0b)

Done 2026-12-06 on the `Induwara` branch, before any phase 0b change. Later PRs tick these items off.

## How it was done

- **Data:** the `smartagri_audit` copy on Docker PostgreSQL 16 (see `docs/baseline.md`), with email switched off. Nothing
  was tried on the real database or the live site.
- **App:** the production build (`npm run build`, `vite preview`), backend and ML service from a copy of `backend/`.
- **Accounts:** throwaway land owner, trader, dual-role and admin accounts made for the audit on the copy only.
- **Browser:** real Chrome. Every action below was done by hand through the UI.
- **Screens:** every page in English, Sinhala and Tamil, light and dark, at 390, 768, 1024, 1280, 1536, 1745 and
  1920 px, checked by a script for sideways scroll, elements past the edge, clipped labels, English left in Sinhala or
  Tamil, and console errors.
- **Accessibility:** axe-core 4.14 on every page, in all three languages and both themes, at 1280 px.

Each finding has an ID so PRs and the changelog can refer to it.

## What works

All of these were done end to end and worked:

- **Accounts:** register, log in, forgot and reset password (the link works once only), log out, dual-role chooser and
  role switch.
- **Land owner:** add farm, add crop, start cultivation, mark a task done with a photo, publish a listing with a photo,
  buy a supply from a trader.
- **Marketplace:** purchase request with a lower offer (stock is held), counter-offer, accept, simulated payment, mark
  delivered, confirm receipt, rate the seller. A dual-role user browsing as a trader sees their own listing without an
  order button, and the server refuses such an order. *(Corrected 2026-12-06: first written as "does not see their own
  listing".)*
- **Admin:** suspend (login refused), unsuspend and delete users; archive a listing;
  reply to, resolve and delete feedback; CSV exports.
- **Tools:** crop recommendation (live weather fill, top three with reasons), crop guidance, yield and price (the sums
  are right), weather (7-day forecast, advice, season rainfall).
- **Everywhere:** contact form, send feedback, notifications (mark one, mark all, kept after reload). Switching
  language or theme keeps typed text, filters and the scroll position. No console errors on any page.

## Findings

### Layout

**Fixed 2026-12-08 (close-out):** G1, G2, A1, L4, L5, A4, A5, T1, L8, L9 and A10. Long Sinhala and Tamil words now wrap.
G5 was fixed the same day by the shared page width (`--page-w`) that replaced the 1320 px cap. L7 was fixed earlier.
**L6 and A6 are not a bug:** `.fx-aura` is `position: fixed` and ignores clicks, so it cannot widen the page.

| ID | Where | What |
|---|---|---|
| G1 | Crop recommendation, Tamil | Sideways scroll at 390 (+39 px) and 768 (+28 px): the district and zone selects |
| G2 | Crop guidance, Tamil 390 | Sideways scroll (+16 px): the "get" cards |
| A1 | Admin feedback, Tamil 390 | Sideways scroll (+94 px): the filter buttons |
| G5 | Marketplace, About, Contact at 1920 | Content uses about 66 % of the width (1320 px cap) |
| L4 | Add farm at 390 | Long crop names cut off in the crop picker |
| L5 | Add crop, Tamil 390/768 | Farm and season select labels cut off |
| A4 | Admin dashboard at 390 | Bar labels cut off |
| A5 | Admin users, Tamil 390 | Role filter label cut off |
| L6, A6 | Crop details, admin activity and feedback, Tamil 768-1024 | A decorative glow (`.fx-aura`) sticks out past the edge |
| T1 | The tool switcher on the four tool pages, all languages | Tool names and their questions are cut off with "…" (at 1280 px "Crop Recommendation" loses its AI badge). Found 2026-12-06 by the browser tests |
| L7 | My Farms cards | The "growing now", soil and irrigation facts are cut off: Tamil at every width, English and Sinhala at 390. Found 2026-12-06 by the browser tests. **Fixed 2026-12-06** by the card restyle (PR 3) |
| L8 | Add farm, Tamil (and one Sinhala label at 1920) | District, soil and irrigation select labels cut off, like L5. Found 2026-12-06 by the browser tests |
| L9 | My Crops at 390 | The status tabs and the search box are 12 px wider than the page. `.crop-toolbar` is a wrapping column, so its line is as wide as the widest item (the four tabs in one row). Shows with the Linux font widths in CI; Windows Chrome fits by a hair. Fix: `flex-wrap: nowrap` in the phone rule |
| A10 | Admin users at 390 | The search box is 8 px wider than the page: an `input` in a flex row has no `min-width: 0`, so its own width wins. Same cause as L9 (font-dependent) |

### Translation

**Fixed 2026-12-07 (PR 5, wording):** L1, L2, L3, G3, G4, A2, A3, F1, F3, X1, W6, and X-8, W2 and W10 below. The page
sweep now fails on English from our own code left on a Sinhala or Tamil page. PDF exports stay English. Stored rows were checked on the local audit copy, not on the live database. Words
follow `docs/glossary.md`.

**Also fixed 2026-12-07 (L10):** the "No alerts" line on the land owner dashboard was 4.24:1 (needs 4.5:1). It shows only
when there is no weather alert, which explains the contrast failure that did not reproduce earlier.

| ID | Where | What |
|---|---|---|
| L1 | All dashboards, Sinhala | The date stays English (Tamil is translated) |
| L2 | Settings | Role name and "Change photo (max 2MB)" stay English |
| L3 | Help | Office hours stay English |
| G3 | About | Team roles and feature names stay English |
| G4 | Login, register | "Show password" button name stays English |
| A2 | Admin activity log | Raw action codes and IDs instead of sentences |
| A3 | Admin | "Admin Panel", role names and CSV button labels stay English |
| F1 | Admin feedback | Raw type and status codes ("bug", "open") |
| F3 | Notifications | Titles are saved as English text, so Sinhala and Tamil users see English in the bell |
| X1 | Weather | "Monaragala" in the district list, "Moneragala" on the zone card |
| W6 | Everywhere | Dates in US order (12/6/2026); Sri Lanka uses day/month |

### Behaviour

**Fixed 2026-12-08:** I1. The CSV imports read quoted fields, and the page names the line numbers it will not import.
W2 and W10 were fixed with the wording (see Translation above). The other items in this table have not been worked on.

| ID | Where | What |
|---|---|---|
| I1 | User and farm CSV import | Lines are split on every comma, so a quoted name such as "Perera, Kamal" is dropped; rows with a bad email are dropped too. Both happen silently |
| W12 | Crop recommendation | The weather fill puts humidity at 85.9, which the form then marks "Too high"; the third choice shows 0 % |
| F2 | Admin feedback reply | The reply email is sent inside the request, so a slow mail server makes the admin wait (fixed for order buttons in September, not here) |
| W2 | Order cards | "Rs. 390 ea." for listings sold by the kg |
| W10 | Supplies | "Rs. 900/packs" |
| W3 | Trader | Two different order histories; "Rate the seller" jumps into the marketplace page |
| W4 | Trader "My Orders" | No receipt download (only in the marketplace History tab) |
| W13 | Trader dashboard | Incoming supply sales are not shown; only the marketplace tab has them |
| W7 | Payment simulator | Card expiry is not formatted as MM/YY |
| W9 | Add crop | Crop name is free text; add farm uses a picker |
| W11 | Seed data | An insecticide (Profenophos 500EC) is listed under Fertilizer |
| X2 | Weather | Humidity shows 98 % in the summary and 96 % in the advice, unlabelled |
| C1 | Contact | GitHub, LinkedIn and Twitter links go to those sites' home pages |
| A7 | README | Promises role editing and resend verification for admins; the backend supports roles, the UI has no form |

### Security and development

| ID | Where | What |
|---|---|---|
| E3 | Password reset | Reset tokens are stored as plain text; a database leak would allow resetting any account with a pending reset. Store a hash (phase 1, with the other login changes) |
| E1 | Email off (development) | The console copy of an email shows only the address and subject, not the reset link, so a reset can't be finished locally without reading the database |
| E2 | Email off (development) | The console copy uses `print()`, which is buffered when output goes to a file |

### Questions for the team

| ID | Question |
|---|---|
| W1 | A seller's counter-offer changes the price, and the seller can then accept at once without the buyer agreeing. Should the buyer confirm a counter-offer? **Decided 2026-12-06: yes, the buyer must confirm a counter-offer before the order can go ahead.** **Fixed 2026-12-08:** while an offer is open only the buyer can confirm it, at the price they were shown. |
| W5 | Starting a cultivation for a crop planted 21 days ago makes every land-preparation task due today. Should past tasks be marked done, skipped or overdue? **Decided 2026-12-06: tasks whose dates have passed show as overdue; the farmer ticks off the ones really done.** |
| A9 | Admins have no Delete or Suspend button, so an admin account made by mistake can't be removed. Is that intended? **Decided 2026-12-06: an admin may suspend or delete other admin accounts, never their own and never the main admin account (the `ADMIN_EMAIL` one).** |
| I2 | Imported accounts all get one shared password and are marked verified; the page says users "should change it on first login", but nothing makes them. Force a change, or send a reset link instead? **Decided 2026-12-06: imported accounts must choose a new password at their first login before using the app.** **Fixed 2026-12-08** for new imports; accounts imported earlier are not flagged. |
| L3 | Is `support@smartagri.lk`, shown on the Help page, a real mailbox? The Help page also lists a hotline (+94 11 234 5678), a WhatsApp number (+94 77 123 4567) and a Colombo office address, and About shows `hello@smartagri.lk` while its link goes to `admin.smartagri@gmail.com`. **Decided 2026-12-06: show only `admin.smartagri@gmail.com`; remove the hotline, WhatsApp and office entries (real ones can be added later).** |

## Accessibility (axe)

**Fixed 2026-12-08 (close-out):** X-1 to X-6 and X-9. X-7 and X-8 were fixed earlier. No axe rule is switched off any
more, so colour contrast is checked on every page.

39 pages (11 guest, 11 land owner, 6 trader, 11 admin) × 3 languages × 2 themes = 234 scans, all loaded. The same
problems show in every language; colour contrast is mostly a light-theme problem.

| ID | Rule (impact) | Pages | Elements | What and where |
|---|---|---|---|---|
| X-1 | `color-contrast` (serious) | 38 of 39 | 1,880 (light 1,461, dark 419) | Worst: admin activity (65), users (52), marketplace (43), harvest forecast, farms; trader history; land-owner farm details |
| X-2 | `label-content-name-mismatch` (serious) | 36 | 476 | Buttons whose name differs from their visible text: the tour Help button, the bell and profile buttons, the footer social links |
| X-3 | `label` (critical) | 2 | 24 | Land-owner and trader Settings: the read-only Role and ID fields have no label |
| X-4 | `landmark-no-duplicate-banner`, `landmark-unique` (moderate) | 29 | 510 | Two headers and unnamed repeated landmarks in the dashboard layouts |
| X-5 | `page-has-heading-one` (moderate) | 12 | 72 | No `h1` on Settings (land owner, trader) and on every admin page except the dashboard |
| X-6 | `heading-order` (moderate) | 6 | 36 | Footer column headings jump to `h4` (this shows on the marketplace only while it has no listings, so CI sees it and a full local copy does not); land-owner farm details jump to `h3` |
| X-7 | `landmark-main-is-top-level`, `landmark-no-duplicate-main` (moderate) | 1 | 12 | The home page had a `main` inside `main`. **Fixed 2026-12-06** in the PR(2) restyle (it is a `div` now) |
| X-8 | (not an axe rule) | all | 1 | `<html lang>` stays `en` in Sinhala and Tamil, so screen readers read those pages with English rules. Found 2026-12-06 while writing the browser tests |

| X-9 | `button-name` (critical) | 1 | 1 per listing | The red delete button on a land owner's own listing card holds only a bin icon and has no name (`MarketplacePage.jsx`, `<Btn variant="danger">`). Shows once any listing exists. Found 2026-12-06 by the browser tests in CI |
| T2 | Trader My Orders, Tamil at 390 | With a confirmed order, the order tracker's last step label ("முடிந்தது") cannot shrink, so the page is 22 px wider than the phone. Only shows with real orders, so the empty-data sweep missed it. **Fixed 2026-12-06** (`minWidth: 0` on the steps, `TraderOrders.jsx`) |

Not found: links without a name, images without text, or form fields without a label apart from X-3.

## Browser tests

Since 2026-12-06 `frontend/e2e/` checks layout, clipped text, fonts, console errors and axe on every page and run.
`known-issues.js` is empty since 2026-12-08, so any such finding fails the run. Not checked automatically (still by hand):
empty sides on wide screens, server text and typed data left in English (English from our own code is checked), and
anything inside menus or dialogs that are closed when the page loads.

## Help by page and role

One Help button, in the same place everywhere (2026-12-07). The source of this table is
`frontend/src/data/helpRoutes.js`; `frontend/e2e/help.spec.js` runs each guide to its last step in English, Sinhala and
Tamil at 1280 and 390 px, and checks that the button covers nothing at the bottom of a page.

| Role | Guided tour | Button links to a Help page | No button |
| --- | --- | --- | --- |
| Guest | Home, Marketplace, Crop Recommendation, Crop Guidance, Weather, Yield & Price | About, Contact, Login, Register, code and password pages, role choice | `/help` itself |
| Land owner | Dashboard, Farms, Crops, Cultivations, Settings, Help | Add, edit and view a farm; add and view a crop | none |
| Trader | Dashboard, Requests, Orders, History, Settings, Help | none | none |
| Admin | Dashboard | none | All other admin pages (admin tours stay manual) |

Signed-in visitors on Home get the link instead of the guest tour.

## Security headers and ZAP scan

nginx sends the headers (`frontend/nginx/locations.conf`); `smoke.sh` fails if one is missing.

**Content-Security-Policy is enforced** (2026-12-19, audit phase 6; report-only since 2026-12-10): everything must come
from this site, plus `data:` and `blob:` images, and the page may only be framed by itself. The browser tests fail on any
violation on the Docker stack, and the PDF downloads, photo upload, CSV exports, order journey and live socket ran under
the enforced header. Violations from visitors' browsers go to `/api/csp-report` and are logged (rule, blocked origin and
page path only). Not covered: Sentry's own reports (tunnelled through the backend, so 'self') were not exercised with a real DSN.

**ZAP baseline** (`.github/scripts/zap.sh`, ZAP 2.17.0, in CI) reads what a visitor gets from nginx. It does not sign
in and does not attack, so pages behind sign-in and what the API answers there are **not covered**.

| Rule | Result | Verdict |
| --- | --- | --- |
| 10036 server version, 10063 Permissions-Policy, 10020 anti-clickjacking, 10021 nosniff | Passes | Fails CI if it returns |
| 90004 cross-origin headers | COOP and CORP added; warns for COEP | Left as a warning: nothing here needs cross-origin isolation, and it would silently break any outside image or map added later |
| 10038 Content-Security-Policy not set | Passes | The policy is enforced |
| 10027 suspicious comments | Ignored | False alarm: the words "bug" and "complaint" are translated labels |
| 10049 cacheable content | Ignored | The page shell and assets are public files |
| 10109 modern web application | Ignored | A note about the scanner, not a problem |
| 120000 browser localStorage (some runs only) | Informational | A guest's theme and language, nothing private |

The scanner needs about 2 GB of memory; with less it is killed and the step fails (exit 3).

## Signed-in header on wide screens (fixed 2026-12-10)

On public pages, signed in, the "My Dashboard" link ran under the language switch: in Tamil at 1520 and 1920 px, and in
Sinhala too with a long first name. The bar stops growing at 1680 px but showed the name and "Logout" again from
1920 px. Sinhala and Tamil now keep the avatar and logout icon there, with tighter links to 1599 px (`tool-ui.css`).
The header test in `help.spec.js` now covers widths up to 2560 px with a long name; it failed on this before the fix.

## Next

The phase 0b PRs are done. Still open: the unfixed items under Behaviour and Security, showing the team the result, and
whether a native speaker reads the crop guidance.
