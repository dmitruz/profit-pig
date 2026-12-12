# apps/web (Next.js)

The farmer's web app: sign in, describe the farm once, enter weekly herd numbers, monthly costs and
sales, and see an overview with money, herd KPIs against target ranges, and what to look at first.

Stack: Next.js 16 (App Router) + React 19 + TypeScript, TanStack Query, Tailwind CSS 4, Vitest.
All formulas stay in `workers/intelligence`; this app only displays what the API returns.

## How it talks to the API

The browser never calls the API directly and never sees the token:

- `src/app/api/auth/*` forwards login/register to the API and keeps the JWT in an httpOnly cookie (`pp_session`, 1 hour, same as the token).
- `src/app/api/backend/[...path]` forwards everything else to `API_URL/api/v1/...` with `Authorization: Bearer <token>`.
- `src/proxy.ts` sends signed-out visitors to `/login`.

So the API needs no CORS setup.

## Product rules

- One farmer, one farm. The first farm of the account is the farm; there is no sharing.
- The year on every page is the ISO year: all its weeks plus all its calendar months (`yearPeriod` in `src/lib/weeks.ts`).
- Per-sow-per-year KPIs are only compared with targets once all weeks of the year are entered.

## Run locally

```bash
# API on :3000 first (see apps/api), then:
cp .env.example .env.local
npx -y npm@11 install
npm run dev          # http://localhost:3000 is taken by the API, so Next picks :3001
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
