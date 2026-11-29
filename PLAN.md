# PLAN: Minimal web app showing steps for the last 7 days

Each work item below is written to be saved as a GitHub issue (title = heading, body = the rest).

## Scope
A minimal web app that shows daily step counts for the last 7 days, using the Garmin Personal API. No recommendations, auth UI or database yet.

## Architecture
The whole app is TypeScript. Express calls the Garmin Personal API directly over HTTPS.

```
React (frontend/) -> Express (backend/) -> Garmin Personal API (https://personal.connectapi.garmin.com)
```

Garmin access sits in one backend module (`backend/src/garmin/`). Route handlers depend on its interface, not on `fetch`, so it is easy to mock and to extend with more endpoints later (stress, HRV, sleep, activities).

### Garmin Personal API calls
Spec: https://developer.garmin.com/gc-developer-program/personal/swagger-docs/

| Purpose | Request | Notes |
| --- | --- | --- |
| Get bearer token | `POST /personalapitoken-service/personal-api/personal-api-key/token`, header `Authorization: ApiKey <GARMIN_PERSONAL_API_KEY>` | The response body is the raw JWT (text, not JSON). Read the expiry from the JWT's `exp` claim. |
| Daily steps | `GET /usersummary-service/stats/steps/daily/{start}/{end}`, headers `Authorization: Bearer <token>`, `Accept: application/json` | Dates are `YYYY-MM-DD`, inclusive. At most 28 days per request. Returns `StepsDailyStatDTO[]`: `{ calendarDate, totalSteps, totalDistance, stepGoal }`, where any of these can be `null`. |

Token handling:
- Cache the token in memory. Optionally also cache it in a git-ignored file (`backend/.tokens/`), so `tsx watch` restarts don't request a new one each time.
- Reuse the token until 1 hour before `exp`, then request a new one.
- On a `401` from a data endpoint, request a new token and retry once.

Shared contract for steps data: `{ date: string (YYYY-MM-DD); steps: number; goal?: number }[]`

## Order
1 first. Then two tracks in parallel: backend (2, 3) and frontend (4, 5), since each side codes against the agreed contract. 6 last.

## Risks
- **Token endpoint details:** check the token response format and error codes against the Swagger docs and against real Garmin in item 2.
- **Rate limits:** Garmin's limits for personal keys are unknown. Caching the token (and later the day data) keeps the number of calls low.
- **Secrets in the backend:** the API key lives in `backend/.env`. Never log it or the bearer token.

---

## 1. Scaffold the monorepo
Labels: `chore`

- Create `backend/` (Express, TypeScript, `tsx` for dev) and `frontend/` (React, TypeScript, Vite) as npm workspaces.
- Add a root README, lint and format config (ESLint, Prettier), and a `.gitignore` excluding `node_modules`, `dist`, `.env` and `backend/.tokens/`.

**Done when:** both apps start locally.

## 2. Backend: Garmin API client
Labels: `backend` · Depends on: 1

- `backend/src/garmin/`:
  - `auth.ts`: `GarminTokenProvider.getToken({ forceRefresh? })` exchanges the API key for a bearer token, decodes `exp` from the JWT (no signature check), and caches the token as described above.
  - `client.ts`: `GarminClient.getDailySteps(from, to)` splits the range into chunks of at most 28 days, calls the steps endpoint for each and merges the results. On a 401 it refreshes the token and retries once.
  - `steps.ts`: `parseSteps(raw)` maps `StepsDailyStatDTO` to the contract, skips days where `totalSteps` is `null`, drops `goal` when `stepGoal` is `null`, de-duplicates by date and sorts ascending.
  - `errors.ts`: `GarminAuthError` (missing key, 401/403), `GarminRateLimitError` (429), `GarminUnavailableError` (network error, timeout, 5xx, unexpected body).
- Use native `fetch` with `AbortSignal.timeout`. Read `GARMIN_PERSONAL_API_KEY`, `GARMIN_PERSONAL_API_BASE_URL` (optional) and `GARMIN_TIMEOUT_MS` from env, loaded with `dotenv` (or `node --env-file`). Add `backend/.env.example`.
- Write unit tests with `vitest` and `fetch` mocked, covering chunking, token caching and expiry, the 401 retry, error mapping and parsing. Use a sample steps response as a fixture.
- Add a manual check script: `npm run garmin:steps -w backend -- 2026-11-21 2026-11-27` prints the contract JSON.

**Done when:** the client returns correct data for a date range against the mocks and, run by hand, against real Garmin.

## 3. Express: `GET /api/steps?days=7`
Labels: `backend` · Depends on: 2

- Inject `GarminClient` into the router so tests can pass a fake.
- `days` defaults to 7; validate it as an integer from 1 to 30. The range is today and the `days - 1` days before it, in the server's local time zone.
- Fill missing days with `{ steps: 0 }` and sort ascending.
- Map Garmin errors to HTTP: auth → 502 with `code: "GARMIN_AUTH"`, rate limit → 503 with `Retry-After`, unavailable → 502. Use one error shape: `{ error: { code, message } }`.
- Add a `/health` route. No CORS: the frontend reaches `/api` through the Vite dev proxy (item 4), so requests are same-origin.
- Endpoint tests with `supertest`.

**Done when:** a default call returns 7 entries, oldest first.

## 4. Frontend: API client and data hook
Labels: `frontend` · Depends on: 1

- A typed `fetchSteps(days)` and a `useSteps()` hook with loading, error and data states.
- A Vite dev proxy for `/api` to Express.

## 5. Frontend: 7-day steps view
Labels: `frontend` · Depends on: 4

- A bar chart showing the weekday and date for each bar (plain SVG or a lightweight library), in light blue and gray, with a monospace font.
- A table of the same numbers, with today highlighted.
- Loading, error-with-retry and empty states, and a responsive layout.
- Component tests.

**Done when:** opening the app shows the last 7 days of steps from real data.

## 6. Wire up, docs and CI
Labels: `chore` · Depends on: 3, 5

- One root `npm run dev` (with `concurrently`) that starts the backend and the frontend.
- README setup docs, including how to create a Garmin Personal API key.
- A manual end-to-end check against real data.
- A CI workflow that runs lint, test and build for the backend and the frontend.
