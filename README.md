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

## Scripts

`npm run lint`, `npm run format`, `npm run build`.

Secrets (`.env`, Garmin tokens) are git-ignored; never commit them.
