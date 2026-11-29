# mycoach

Smart activity coach using Garmin data.

```
React (frontend/) -> Express (backend/) -> Garmin Personal API
```

## Setup

```sh
npm install
```

## Run (each in its own terminal)

| App      | Command                | URL                   |
| -------- | ---------------------- | --------------------- |
| backend  | `npm run dev:backend`  | http://localhost:3000 |
| frontend | `npm run dev:frontend` | http://localhost:5173 |

## Garmin

Copy `backend/.env.example` to `backend/.env` and set `GARMIN_PERSONAL_API_KEY`.
Check the connection by hand (prints the steps JSON):

```sh
npm run garmin:steps -w backend -- 2026-11-21 2026-11-27
```

## Scripts

`npm run lint`, `npm run format`, `npm run build`, `npm test -w backend`, `npm test -w frontend`. Copy `frontend/.env.example` to `frontend/.env` to point the `/api` dev proxy at a backend other than http://localhost:3000.

Secrets (`.env`, Garmin tokens) are git-ignored; never commit them.
