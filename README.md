# BeYou

BeYou is split into a browser frontend and a local Node.js backend. The frontend keeps the camera, 3D mannequin, and interaction logic in the browser. The backend exposes an API for app settings and suggestions and persists them in SQLite.

## Run locally

1. Install Node.js 22 or newer.
2. From the project root, run `npm install`.
3. Run `npm start`.
4. Open `http://127.0.0.1:3000`.

The server binds to `127.0.0.1` by default. Settings and suggestions are stored in `data/beyou.sqlite`, which is ignored by Git. Set `PORT`, `HOST`, or `DATABASE_PATH` to override the defaults.

This version is intended for one local user and does not include accounts or multi-user access control. Do not expose it to a public network without adding authentication and deployment hardening.

## Project layout

- `frontend/` contains the HTML, CSS, browser app, and API client.
- `backend/` contains the Express API, SQLite setup, and request validation.
- `tests/` contains backend API tests.

## API

- `GET /api/health` checks server availability.
- `GET` and `PUT /api/state` load and save app settings.
- `GET` and `POST /api/suggestions` list and save suggestions.
