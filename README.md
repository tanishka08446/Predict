# Freshstock AI

Freshstock is a deployable, mobile-friendly inventory and expiry workspace. FastAPI serves the inventory and prediction APIs, SQLAlchemy stores data in SQLite, and the React/Vite frontend can be installed from a phone browser as a home-screen app.

## Live Demo

**[Open Freshstock AI on GitHub Pages](https://tanishka08446.github.io/Predict/)**

The live demo opens with a clean, empty store—no sample products or batches. Add your own product and stock, then try AI expiry and FEFO sorting, temperature simulation, dynamic markdowns, sales, and the history log. The GitHub Pages version runs entirely in your browser and stores demo changes in that browser's local storage; data is not shared with other visitors or devices and may be removed if browser storage is cleared. Label images can be uploaded, but the static browser demo asks you to enter any text it cannot read manually.

GitHub Pages automatically rebuilds and publishes the frontend when changes are pushed to `main`. The FastAPI/SQLite backend instructions below are for running a private, shared store deployment.

## Run locally

Open two terminals from the repository root. Fresh installs start with an empty product catalog and no batches.

Backend:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8003
```

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Choose **Create account** and use the local development invite code `demo-access`. Passwords must be at least 10 characters. The invite code is only a development default; configure a private code before deploying. The local Vite proxy targets the API at port 8003.

Add a product and its first batch from **Scan / Add First Batch**, or import a CSV from the onboarding card. For an optional practice catalog, use **Store settings → Load Sample Demo Data** in an empty store. Clear this store only from the explicit **Clear All Store Data** action; it asks for the exact confirmation phrase and keeps staff accounts.

Signed-in teammates share the single **Store #04 — Main Hub** inventory. Sign-in uses an HTTP-only session cookie. Dashboard data refreshes every 30 seconds; recording a sale allocates units to the earliest-expiring batches, records the sale history, and refreshes the AI forecasts immediately.

## Deploy on a server with Docker Compose

1. Point a domain such as `inventory.example.com` to a server that can accept inbound ports 80 and 443.
2. Copy `.env.example` to `.env`. Set `SITE_ADDRESS` and `CORS_ORIGINS` to that domain, and replace `AUTH_SECRET` and `AUTH_INVITE_CODE` with private random values. For example, generate a secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
3. Start the app:

```sh
docker compose up -d --build
```

Caddy obtains and renews HTTPS certificates for the configured domain. The site, API, and session cookie use that same HTTPS origin. The database lives in the persistent `freshstock_data` Docker volume. Startup creates empty database tables only; it never loads sample inventory. Invite teammates with the private value in `AUTH_INVITE_CODE`.

Open the HTTPS URL on a phone and use the browser’s **Add to Home Screen** option to install Freshstock. Keep the server and persistent volume backed up. This compose setup is a single-server, single-store deployment; it is a good starting point for a small store team.

## Authentication and API

- `POST /api/auth/register` — create an invited teammate account
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/dashboard` — live KPIs, FEFO batches, and forecasts
- `POST /api/sales` — record a sale and consume stock in predicted-expiry order
- `POST /api/batches` — add stock
- `POST /api/products` — create a product catalog entry
- `POST /api/import-inventory-csv` — import product and batch rows from a CSV
- `POST /api/batches/{id}/markdown`, `POST /api/batches/{id}/dispose`
- `GET /api/history`, `GET /api/history/export` — staff audit timeline and CSV reconciliation export
- `POST /api/store/demo`, `POST /api/store/clear` — explicit sample data and confirmed store cleanup actions
- `POST /api/simulate-temp`, `POST /api/reset-simulation`
- `POST /api/trigger-alerts` — generate local printable tags and simulated notifications
- `POST /api/scan-label` — scan an uploaded product label

All inventory and label endpoints require a signed-in session. `/api/health` remains public for deployment health checks. API documentation is available at `/docs` on the backend service.

## Data and prediction

`Product`, `Batch`, `SalesLog`, `TemperatureSimulation`, `User`, and `InventoryHistory` live in `backend/models.py`. The optional CLI sample loader is `cd backend && python seed.py --demo`; it replaces the inventory, so use it only in a disposable development database. The app itself never seeds on startup.

Expiry estimates use the temperature-adjusted shelf-life engine and daily sales history. Dashboard requests include current model forecasts; the browser polls the dashboard every 30 seconds and refreshes right after a sale or inventory change.
