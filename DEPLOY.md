# Deploying the TractorApp admin panel

The panel is a static React build served by the existing API server at **https://tractor.skillinnovex.in/admin**. OpenLiteSpeed already proxies every path to the Node server on port 3013 (`Backend/vhost.txt`), so the vhost needs no change.

## 1. Build the panel (on your computer)

```bash
cd Admin_Panel
npm ci
npm run lint
npm run build          # creates Admin_Panel/dist
```

## 2. Upload

Copy these to the server's backend folder (next to `server.js`):

| Local | Server |
|---|---|
| `Backend/server.js` | `server.js` |
| `Backend/admin.js` | `admin.js` (new file) |
| `Backend/agri-ai.js` | `agri-ai.js` (new file, Agri Doctor "Check with AI") |
| `Backend/gateway.js` | `gateway.js` (new: Razorpay / Cashfree switch, sandbox or production keys) |
| `Backend/billing.js` | `billing.js` (Premium subscriptions + shared checkout and webhooks for both providers) |
| `Backend/payouts.js` | `payouts.js` (direct payouts to sellers via Razorpay Route or Cashfree Easy Split) |
| `Backend/workers.js` | `workers.js` (new: drivers + delivery partners, job pay, wallets, withdrawals) |
| `Backend/otp.js` | `otp.js` (new: email codes — sign-up verification, sign in with a code, forgot/change password) |
| `Backend/mandi.js` | `mandi.js` (new: daily mandi rates for the farmer and shop dashboards) |
| `Backend/site.js` | `site.js` (new: public website — home, pricing, terms, refund policy, contact) |
| `Backend/scripts/` | `scripts/` |
| `Backend/package.json`, `Backend/package-lock.json` | same |
| `Admin_Panel/dist/*` | `admin-panel/` (the server looks there first) |

If you keep the build somewhere else, set `ADMIN_PANEL_DIR=/full/path/to/dist` in `Backend/.env`.

## 3. Install and create the super admin (on the server, once)

```bash
cd /path/to/backend
npm ci --omit=dev
node scripts/create-admin.js --email you@skillinnovex.in --password "Choose-A-Strong-Pass-2026" --name "Your Name"
```

- The password needs at least 10 characters with letters and numbers.
- Running it again with the same email resets that admin's password, makes them super admin and unlocks the account. Use this if the super admin is ever locked out.
- App users are never touched by this script.

## 4. Restart

```bash
pm2 restart tractor-api --update-env
```

Check:
- `https://tractor.skillinnovex.in/api/health` → `"release": "gateway-v1"`
- `https://tractor.skillinnovex.in/admin` → sign-in page

## Payment provider: Razorpay or Cashfree, sandbox or production

Admin panel → **Settings → Payment provider** (super admin only) picks which provider takes **new** payments (Premium, bookings, shop orders) and whether it runs in **Production (real money)** or sandbox. A switch is refused until that provider's keys for that mode are in `.env`, and every switch is written to the audit log.

Keys go only in `Backend/.env` on the server (never in the app, the panel or git):

```
# Razorpay (Dashboard → Account & Settings → API keys; test keys start rzp_test_, live keys rzp_live_)
RAZORPAY_TEST_KEY_ID=...
RAZORPAY_TEST_KEY_SECRET=...
RAZORPAY_TEST_WEBHOOK_SECRET=...
RAZORPAY_LIVE_KEY_ID=...
RAZORPAY_LIVE_KEY_SECRET=...
RAZORPAY_LIVE_WEBHOOK_SECRET=...

# Cashfree (Merchant dashboard → Developers → API keys; separate keys for sandbox and production)
CASHFREE_TEST_APP_ID=...
CASHFREE_TEST_SECRET_KEY=...
CASHFREE_LIVE_APP_ID=...
CASHFREE_LIVE_SECRET_KEY=...
```

- The old single `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` still work: they fill the test or live slot that matches the key prefix. Old `CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY` with `CASHFREE_ENV=PRODUCTION|SANDBOX` work the same way.
- A test key put in a live slot (or the other way round) is ignored and shown as a problem in the panel.
- Restart with `pm2 restart tractor-api --update-env` after editing `.env`.

Webhooks (set in each provider's dashboard, for both sandbox and production):
- Razorpay: `https://tractor.skillinnovex.in/api/payments/razorpay/webhook` — events `payment.captured`, `order.paid`, `refund.*`, `transfer.*`, `account.*` (Route); secret = the matching `RAZORPAY_*_WEBHOOK_SECRET`.
- Cashfree: `https://tractor.skillinnovex.in/api/payments/cashfree/webhook` — payment success/failed, refund, and Easy Split vendor status events. Cashfree signs with the secret key, so no extra secret is needed.

Cashfree seller payouts use **Easy Split**; ask Cashfree to enable it on the account. Until it is enabled, sellers see "online payments aren't available yet" and farmers pay them directly.

What a switch does:
- Payments already started stay with their provider: they are confirmed and refunded there.
- Sellers verify their bank details once with the new provider (app → Profile → Payouts; the form is prefilled except account number and PAN). Until then farmers pay them directly.

## Premium subscriptions (vendors and shopkeepers)

**Read before deploying:** the paywall is **on** by default. The moment the new server starts, every vendor and shopkeeper without paid time is locked in the app and their tractors/products are hidden from farmers. Either:
- activate existing accounts first — Admin panel → Users → open the user → **Premium → Activate** (record the amount, or 0 for free time), or
- turn it off until you're ready — **Settings → Premium → Require an active plan**.

Farmers and drivers never pay. A locked vendor/shopkeeper can still cancel bookings/orders, so farmers are never left waiting.

Payments use **Razorpay Standard Checkout** on the server's hosted page (`/pay/:id`, opened in an in-app browser tab). The checkout's signature is checked, and the server always confirms the order with Razorpay's API before unlocking; each payment is applied exactly once.

1. **Webhook (recommended):** Razorpay Dashboard → Account & Settings → Webhooks → add `https://tractor.skillinnovex.in/api/payments/razorpay/webhook`, set its **secret** to the `RAZORPAY_WEBHOOK_SECRET` value from `.env`, and tick `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`, `product.route.activated`, `product.route.under_review`, `product.route.needs_clarification`. It confirms payments even if the customer closes the browser before returning.
2. **Website/app approval:** register `https://tractor.skillinnovex.in` and the Android app (`com.agrotrackrental.app`) as your business website/app in Razorpay; payments only work from approved sites.
3. **Going live:** put the live keys (`rzp_live_…`) in `.env` (the mode follows the key), recreate the webhook in live mode with the same secret, and restart with `--update-env`.
4. The new app build is needed for the Premium screen, the banner and the locks (older builds still work but won't show the paywall UI; the server blocks locked actions anyway).

## Direct payouts to vendors and shopkeepers (Razorpay Route)

Farmers can pay online for accepted bookings and marketplace orders. Each Razorpay order carries a **Route transfer**: the seller’s share goes straight to the seller’s bank, and the platform keeps its commission.

- **Route must be activated** on the Razorpay account (test and live) — ask Razorpay Support. Until then sellers see “Online payouts aren't available yet” and online payment stays off; Premium payments still work.
- **Commission:** Admin panel → **Settings → Online payments & platform commission** (bookings % and marketplace %, 0–50). Each payment keeps the rate it was made at. Default is 0% until you set it. Razorpay's fee comes out of the platform's share, so keep the commission above it.
- **Seller onboarding:** new vendors and shopkeepers get a “Get paid” step after sign-up (skippable). Existing sellers use **Profile → Payouts** in the new app. They give a **bank account** (Route settles to bank accounts), personal **PAN** (4th letter P) and **address**. AgroTrack creates their Route **linked account** (account → stakeholder → Route product → settlement); online payment for a seller turns on only once Razorpay marks it **activated** (a 24-hour wait applies to new linked accounts).
- **Refunds:** cancelling a paid booking/order (by the farmer, seller or admin) refunds the farmer automatically and reverses the seller’s transfer (`reverse_all`). Admins can also refund from **Payments → Online payments**.
- **Switch:** **Settings → Let farmers pay online** turns online payments off without touching existing payments.
- **Bank details:** only masked values are stored (`••••1191`, `XXXXX1234X`); full numbers and PAN go to Razorpay only.
- **Earlier Cashfree records** (Premium purchases, test collections) stay in history and in the totals; nothing to migrate.

## Public website (for Razorpay's website review)

`https://tractor.skillinnovex.in` now shows a small website instead of "Cannot GET /": **home** (`/`), **pricing** (`/pricing`, live from the Premium plans), **terms** (`/terms`), **refund and cancellation policy** (`/refund-policy`), **contact** (`/contact`), and `/privacy` redirects to the privacy policy. Razorpay approves this domain because the app's payment page (`/pay/…`) runs on it.

Set the business details in `.env` (optional, but Razorpay usually wants a phone number and address):

| Key | Default |
|---|---|
| `SITE_LEGAL_NAME` | `SkillinnoveX Labs` |
| `SITE_EMAIL` | `support@skillinnovex.in` |
| `SITE_PHONE` | not shown |
| `SITE_ADDRESS` | not shown |
| `SITE_PLAY_URL` | none — set it once the app is public on Google Play to show the download button |
| `SITE_PRIVACY_URL` | `https://tractor-admin-tau.vercel.app/privacy-policy` |

## Mandi rates (farmer + shop dashboards)

The farmer and shopkeeper home screens show **Mandi bhav** (today's APMC rates) for the main crops — wheat, paddy, rice, maize, bajra, jowar, chana, arhar, moong, masur, soyabean, mustard, potato, onion, tomato — with **See all mandi rates** (filter by crop/district, search by mandi). The user's state and district come from their saved location; they can pick another state.

- Data: the free, keyless [Mandi Price API](https://mandi-api.vercel.app) (Agmarknet / data.gov.in, Government Open Data License – India). It covers **Maharashtra, Uttar Pradesh, Punjab, Madhya Pradesh and Karnataka**; users elsewhere are asked to pick one of these.
- The server fetches **once a day** after 7:00 AM IST (about 77 requests spaced 12 s apart, ~16 minutes, under the API's 100 per 15 minutes) and saves the rates in MongoDB (`mandirates`, `mandisyncs`). The app only reads our copy. If a fetch fails, the last good rates stay (each shows its own date) and it retries an hour later.
- The first fetch starts ~30 seconds after the server restarts (if it's past 7 AM and today's fetch hasn't run). Admins can check the status with `GET /api/admin/mandi` and start a fetch with `POST /api/admin/mandi/refresh` (Settings power).
- No user data is sent to the API. Nothing to set up; optional env below.

## Email codes (sign-up, sign-in, password) — Resend

Sign-up now sends a 6-digit code to the email, and the account is created only after the code is entered. The sign-in screen has **Forgot password?** (code → new password) and **Sign in with email code**. Profile has **Change password**. Codes last 10 minutes, can be resent after 60 seconds (5 per hour per email), lock after 5 wrong tries, and are stored only as a hash.

1. In Resend, create an API key with **Sending access** for `haldharr.com`.
2. In `Backend/.env` set `RESEND_API_KEY=re_…` (and optionally `MAIL_FROM`, `MAIL_REPLY_TO`), then restart with `--update-env`.
3. Check: sign up in the app with a real email, and use **Forgot password?** once.

- **Without `RESEND_API_KEY`, nobody can sign up** (the app says email isn't set up). Password sign-in keeps working.
- Older app builds can't sign up any more (they're asked to update); signing in still works.
- Existing accounts aren't forced to verify; they become verified the first time they use a code. The panel shows it next to the email.
- 10 wrong passwords for one email (or 30 from one IP) in 15 minutes → a 15-minute wait.

## Workers: drivers and delivery partners

Vendors have **drivers** and shops now have **delivery partners** (new role `delivery`). The employer adds them in the app (**Drivers** tab / **Delivery team**), sets the **pay for each job** when assigning (pre-filled with the default from **Settings → Worker pay defaults**), and the pay is added to the worker's balance when the job is completed/delivered.

- Workers add a UPI ID or bank account in **Earnings → Wallet**. The employer **verifies** it, the worker **requests a withdrawal**, the employer pays them **outside the app** (UPI/bank/cash) and records it with the UTR. Workers can report "not received"; the employer replies and resolves it.
- AgroTrack never moves this money. Admins see it read-only: **Payments → Worker withdrawals** (filters, disputes, CSV) and each worker's **Wallet** tab under Users.
- Employers without Premium can still verify details and pay workers; adding workers and assigning jobs need Premium.
- Payout details are encrypted with `WORKER_DATA_KEY` (see below). **Set it before the first worker saves details and never change it**, or saved details can't be read (workers would have to enter them again).
- The new app build is needed for the delivery role, Team and Wallet screens. Old builds keep working for drivers (pay uses the default).

## What changes on first start

- **Plans, Help/Terms/Privacy pages and platform settings** are copied into the database once (from the previous built-in defaults). From then on, edit them in the panel.
- **Existing products stay live.** Products created before this release are marked approved. New shopkeeper products wait for approval (Settings → Marketplace can turn this off).
- **Plans** become the six paid vendor/shopkeeper plans (Vendor ₹1,100 / ₹2,100 / ₹5,100; Shopkeeper ₹2,100 / ₹5,000 / ₹11,000). The old Free/Growth/Pro plans are hidden, not deleted.
- **Worker pay defaults** start at ₹0. Set the suggested driver and delivery pay in **Settings → Worker pay defaults**. Employers can change it for each job; a job keeps the pay agreed when it was assigned (older jobs without one use the default).

## Environment variables (Backend/.env)

| Variable | Needed | Purpose |
|---|---|---|
| `Mongo_URI`, `MONGO_DB` | yes (existing) | Database |
| `JWT_SECRET` | **yes** | Signs app and admin tokens. Use a long random value. |
| `ADMIN_PANEL_DIR` | no | Folder with the built panel (default `admin-panel/` beside `server.js`) |
| `GEMINI_API_KEY` | for AI | Google Gemini key for Agri Doctor "Check with AI". Without it the button says AI isn't set up. |
| `GEMINI_MODELS` | no | Models tried in order (default `gemini-3.8-flash,gemini-flash-latest,gemini-3.1-flash-lite`); the next one is used when one is busy |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | for payments | Razorpay API keys (`rzp_test_…` = test mode, `rzp_live_…` = live). The secret never leaves the server. |
| `RAZORPAY_WEBHOOK_SECRET` | for payments | The secret set on the Razorpay webhook; webhooks without a matching signature are rejected |
| `RESEND_API_KEY` | **yes, for sign-up** | Resend API key (sending access for `haldharr.com`). Sends the email codes. Never logged. |
| `MAIL_FROM` | no | Sender, default `AgroTrack <noreply@haldharr.com>` (must be on the verified Resend domain) |
| `MAIL_REPLY_TO` | no | Where replies to code emails go (e.g. your support inbox); none by default |
| `WORKER_DATA_KEY` | recommended | 32-byte key, base64 (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`), that encrypts worker payout details. Without it a key derived from `JWT_SECRET` is used, so changing `JWT_SECRET` later would make saved details unreadable. |
| `MANDI_API_BASE` | no | Mandi Price API address (default `https://mandi-api.onrender.com`) |
| `MANDI_FETCH_HOUR_IST` | no | Hour (IST) after which the daily mandi fetch runs (default 7) |
| `TRUST_PROXY_HOPS` | no | Proxies in front of Node (default 1, OpenLiteSpeed) — needed for correct IPs in the sign-in limiter and audit log |

## Security summary

- Admin accounts live in their own `admins` collection with their own 8-hour tokens (audience `tractor-admin`); app tokens can't open the panel and admin tokens can't act as app users.
- Each admin's sections are enforced by the server on every request. Changing an admin's powers, suspending them or resetting their password takes effect at once.
- Sign-in: 5 wrong passwords lock the account for 15 minutes; 20 attempts per IP per 15 minutes.
- Suspending an app user signs them out on every phone at once.
- Every admin change is in **Audit log**, with before/after values.
- The panel is served with a strict Content-Security-Policy, `X-Frame-Options: DENY` and `noindex`.
- CSV exports neutralise spreadsheet formulas.

## Tests

```bash
cd Backend
npm install            # includes the test-only in-memory MongoDB
npm test               # app flow (104) + admin API (156) + billing (53) + payouts (95), both with a Razorpay mock, + reset scripts (11)
npm run e2e            # real server + seeded in-memory DB + built panel on http://localhost:5055/admin
                       # sign in as owner@tractor.test / Owner-pass-2026 (test data only)
```

## Local development

```bash
cd Admin_Panel && npm run dev             # panel on http://localhost:5174/admin, /api proxied to the live server
# VITE_API_PROXY=http://localhost:3013 npm run dev   to use a local backend (cd Backend && npm run dev)
# VITE_API_PROXY=http://localhost:5055 npm run dev   to use the e2e test server
```
