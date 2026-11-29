# mycoach

Smart activity coach using Garmin data. For now it shows your daily steps for the last 7 days.

```
React (frontend/) -> Express (backend/) -> Garmin Personal API
```

## Requirements

- Node.js 24 (see `.nvmrc`; run `nvm use` if you use nvm) and npm.
- A Garmin Connect account and a Garmin Personal API key (see below).

## Setup

```sh
npm install
cp backend/.env.example backend/.env   # then set GARMIN_PERSONAL_API_KEY
```

### Create a Garmin Personal API key

1. Log in to Garmin Connect on the web and open the
   [Personal API Key page](https://connect.garmin.com/app/settings/personalApiToken).
2. Select **Create Key**, read and accept the Terms and Conditions, choose an expiration
   period (30 days, 90 days, 180 days or 1 year) and select **Create**.
3. Copy the key right away: Garmin shows it **only once**. Treat it like a password.
4. Select **Done**, then paste the key into `backend/.env` as `GARMIN_PERSONAL_API_KEY=...`.

Garmin emails you about a week before the key expires. You can see its status on the same
page. If you lose the key or it expires, delete it there and create a new one. Deleting a key
also invalidates the access tokens made from it.

The backend exchanges the key for a short-lived bearer token (valid up to 24 hours) and
refreshes it on its own. Set `GARMIN_TOKEN_CACHE_FILE` (see `backend/.env.example`) to keep the
token in the git-ignored `backend/.tokens/` across dev restarts. Sources:
[Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api/),
[FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/).

Check the key by hand (prints the steps JSON):

```sh
npm run garmin:steps -w backend -- 2026-11-21 2026-11-27
```

## Run

```sh
npm run dev
```

This starts both apps with `concurrently`. Open http://localhost:5173.

| App      | URL                   | Run on its own         |
| -------- | --------------------- | ---------------------- |
| backend  | http://localhost:3000 | `npm run dev:backend`  |
| frontend | http://localhost:5173 | `npm run dev:frontend` |

The frontend reaches the backend through the Vite dev proxy at `/api`. To point it at another
backend, copy `frontend/.env.example` to `frontend/.env` and set `BACKEND_URL`.

## Manual end-to-end check

With `backend/.env` set up and `npm run dev` running:

1. `curl localhost:3000/health` returns `{"status":"ok"}`.
2. `curl localhost:3000/api/steps` returns 7 entries `{ date, steps, goal? }`, oldest first,
   with the last entry dated today. Days Garmin has no data for (for example, not synced yet)
   show `steps: 0`.
3. `curl 'localhost:3000/api/steps?days=30'` returns 30 entries. This range spans more than one
   Garmin request (at most 28 days each).
4. `curl 'localhost:3000/api/steps?days=0'` returns `400` with
   `{"error":{"code":"INVALID_DAYS",...}}`.
5. Open http://localhost:5173: the chart and table show the same 7 days, with today highlighted.
6. Set an invalid `GARMIN_PERSONAL_API_KEY`, delete `backend/.tokens/` (a cached token would
   still work), restart, and reload: the page shows an error with a **Retry** button (the API
   returns `502` with `code: "GARMIN_AUTH"`).

## Scripts

| Command          | What it does                                |
| ---------------- | ------------------------------------------- |
| `npm run dev`    | Start backend and frontend together         |
| `npm test`       | Run backend and frontend tests (vitest)     |
| `npm run lint`   | ESLint for the whole repo                   |
| `npm run format` | Format with Prettier (`format:check` in CI) |
| `npm run build`  | Type-check and build backend and frontend   |

## CI

`.github/workflows/ci.yml` runs `npm ci`, lint, format check, tests and build on Node 24 for
every pull request and every push to `main`. CI never calls Garmin: all tests mock it.

Secrets (`.env`, Garmin tokens) are git-ignored; never commit them.
