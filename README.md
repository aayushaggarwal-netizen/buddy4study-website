# Buddy4Study website (Next.js)

The Buddy4Study pre-login website and post-login student app, built with
Next.js (App Router) and React from the Claude Design canvas.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start   # production
```

Requires Node.js 22.13 or newer (the current LTS is fine).

## Logging in on your computer

1. Open http://localhost:3000/login and enter any valid 10-digit mobile number
   (or choose Email and enter an email address).
2. Click **Send OTP**. The 6-digit code is printed in the terminal running
   `npm run dev`, on a line starting with `[OTP]`.
3. Enter the code and click **Verify and continue**. The first login creates the
   student's account.

Student accounts are saved in `data/b4s.db` (a SQLite file, created
automatically). Delete that file to start again with no accounts.

## Pages

| Route | Screen |
| --- | --- |
| `/` | Home |
| `/genz` | Home — Gen Z version |
| `/admissions`, `/institute-detail` | Admissions, institute detail |
| `/scholarships`, `/scholarship-detail` | Scholarships, scholarship detail |
| `/loans`, `/offers`, `/jobs`, `/job-detail` | Loans, offers, jobs |
| `/provider-detail`, `/brand-codevya` | Partner pages |
| `/ask-sparky`, `/login` | AI search, log in / create account |
| `/about`, `/team`, `/partners`, `/partner-form`, `/articles`, `/buddy-prerna`, `/ebooks`, `/courses`, `/webinars`, `/news`, `/help`, `/contact` | Company and resource pages |
| `/dashboard`, `/matches`, `/applications`, `/documents`, `/profile`, `/settings`, `/community` | Post-login app |

The full list is in `src/lib/routes.json`.

## How the code is organised

```
design/                 Design source files exported from Claude Design (*.dc.html)
scripts/convert-design.mjs   Turns the design files into React components
src/app/                Next.js routes (one page.jsx per screen) and the root layout
src/app/globals.css     Buddy4Study design tokens (colours, type, radii, shadows)
src/screens/            One component per page (generated)
src/components/         Shared header, footer, app sidebar and top bar (generated)
src/lib/                Runtime helpers, session bridge, message pop-ups
src/server/             Database and login logic (server only)
src/overrides/          Backend wiring for generated screens
public/                 Logo and Sparky mascot images
```

`src/screens` and `src/components` are generated from `design/`. To update
the site after the design changes, replace the files in `design/` with the
new exports and run:

```bash
npm run convert
```

When the team starts editing the components by hand instead, stop running
the converter and delete `design/` and `scripts/`.

## Backend

| Part | Where |
| --- | --- |
| Database (SQLite, built into Node) and tables | `src/server/db.js` |
| OTP codes, sessions, accounts | `src/server/auth.js` |
| Sending codes (terminal for now) | `src/server/otp-delivery.js` |
| API: `POST /api/auth/otp`, `POST /api/auth/verify`, `POST /api/auth/logout`, `GET`/`PATCH /api/me` | `src/app/api/` |
| Redirects to /login for the student app pages | `src/proxy.js` |
| Browser side: loads the session, saves the student's details | `src/lib/session.js` |
| Login screen wiring | `src/overrides/Login.js` |

How login works: a 6-digit code is valid for 10 minutes, allows 5 attempts,
and can be resent after 30 seconds (at most 5 an hour). Codes are stored
hashed. A successful login sets an httpOnly session cookie valid for 30 days;
sessions are stored hashed in the database and deleted on log out. Requests
that change data must be same-site JSON.

Saved on the student's account today: name, stage, onboarding done, and
settings. Matches, applications, documents and the profile form still show
the design's sample data.

### Before going live

- Set `AUTH_SECRET` to a long random value (see `.env.example`).
- Replace the terminal output in `src/server/otp-delivery.js` with a real SMS
  or email provider. `npm start` refuses to send codes until then (set
  `OTP_DELIVERY=console` to test a production build locally).
- Google and DigiLocker sign-in need credentials from Google and DigiLocker.
- Move from the SQLite file to a hosted database (for example PostgreSQL)
  if the site runs on more than one server or on Vercel.

### Customising generated screens

`src/overrides/<Screen>.js` adds behaviour to a generated screen without
editing generated code; the converter picks it up automatically. Small edits
to the design markup (such as showing the student's real name) are listed in
`PATCHES` in `scripts/convert-design.mjs`.

## Notes

- Because the screens read `localStorage` while rendering, each page is
  rendered in the browser (`src/lib/ScreenGate.jsx`). Move that state into
  effects before turning on server rendering for SEO.
