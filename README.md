# BeYou

BeYou is split into a browser frontend and a local Node.js backend. The frontend keeps the camera, 3D mannequin, and interaction logic in the browser. The backend exposes an API for app settings and suggestions and persists them in SQLite.

## Run locally

1. Install Node.js 22 or newer.
2. From the project root, run `npm install`.
3. Run `npm start`.
4. Open `http://127.0.0.1:3000`.

The server binds to `127.0.0.1` by default. Settings and suggestions are stored in `data/beyou.sqlite`, which is ignored by Git. Set `PORT`, `HOST`, or `DATABASE_PATH` to override the defaults.

Pose Coach uses the device's front camera by default. Camera access needs browser permission and a secure origin (HTTPS or localhost). For a phone accessing a separately hosted app, use an HTTPS-enabled deployment. Camera video stays in the browser.

This version is intended for one local user and does not include accounts or multi-user access control. Do not expose it to a public network without adding authentication and deployment hardening.

## Garment sizing

Sizes and the fit map come from one size chart in `frontend/sizing.js`: body measurements per size (S–XL), plus the room each cut adds. The fit map shows each garment at its chosen size; "Auto" uses the recommended size. Shoes are not sized yet.

To use a brand's chart for the current session, import a JSON file in the 3D Room. Values are the body measurements (cm) each size is made for; `inseam` is optional for bottoms.

```json
{
  "name": "Brand name",
  "category": "bottom",
  "sizes": {
    "S": { "waist": 68, "hips": 90, "inseam": 78 },
    "M": { "waist": 74, "hips": 96, "inseam": 80 },
    "L": { "waist": 82, "hips": 104, "inseam": 81 },
    "XL": { "waist": 90, "hips": 112, "inseam": 82 }
  }
}
```

For `"category": "top"`, each size needs `shoulders`, `chest`, and `waist`.

## AI 3D garment previews (optional)

Set `TRIPO_API_KEY` in the backend environment before starting BeYou to enable hosted multiview generation. On Windows PowerShell:

```powershell
$env:TRIPO_API_KEY = "ask jedrik"
npm start
```

The user must explicitly consent before BeYou sends garment images to Tripo3D. Provide a front PNG/JPEG and at least one other view (left, back, or right); use consistent lighting and keep each image at or below 5 MB and the combined size at or below 15 MB. BeYou forwards the images to Tripo3D and does not store them. Tripo generation is asynchronous and usage-based; its listed standard textured multiview model price is currently about $0.30. Generated files are retained by Tripo for a limited time, so download results you want to keep.

The resulting GLB is a rotatable 3D preview, not a garment fitted or simulated on the BeYou mannequin. AI reconstruction and automatic size estimation can be inaccurate; BeYou does not guarantee fit. Local `.glb` files and `.gltf` files with their referenced companion files can also be previewed in the browser without sending them to Tripo.

## Project layout

- `frontend/` contains the HTML, CSS, browser app, and API client.
- `backend/` contains the Express API, SQLite setup, and request validation.
- `tests/` contains backend API tests.

## API

- `GET /api/health` checks server availability.
- `GET` and `PUT /api/state` load and save app settings.
- `GET` and `POST /api/suggestions` list and save suggestions.
- `POST /api/garments/3d-generation` submits consented garment views to Tripo3D.
- `GET /api/garments/3d-generation/:taskId` checks a generation task.
