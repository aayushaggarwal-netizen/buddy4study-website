# Buddy4Study website (Next.js)

The Buddy4Study pre-login website and post-login student app, built with
Next.js (App Router) and React from the Claude Design canvas.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start   # production
```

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
src/lib/                Small runtime helpers and the ClientOnly wrapper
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

## Notes

- Theme colour, sign-in state and sidebar state are kept in `localStorage`,
  as in the design prototype. Signing in and all data are mocked: no backend
  is connected yet.
- Because the screens read `localStorage` while rendering, each page is
  rendered in the browser (`src/lib/ClientOnly.jsx`). Move that state into
  effects before turning on server rendering for SEO.
