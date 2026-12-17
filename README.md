# Freshstock AI

Freshstock is a deployable, mobile-friendly inventory and expiry workspace. Django REST Framework serves the inventory and prediction APIs, Django ORM stores data in SQLite (or PostgreSQL/MySQL), and the React/Vite frontend can be installed from a phone browser as a home-screen app.

## Live Demo

**[Open Freshstock AI on GitHub Pages](https://tanishka08446.github.io/Predict/)**

The live demo opens with a clean, empty store—no sample products or batches. Add your own product and stock, or choose **Import uploaded 1,000-row dataset** in the inventory import window to load the supplied mall-products workbook. The GitHub Pages version runs entirely in your browser and stores changes in that browser's local storage; data is not shared with other visitors or devices and may be removed if browser storage is cleared. Label images can be uploaded, but the static browser demo asks you to enter any text it cannot read manually.

GitHub Pages automatically rebuilds and publishes the frontend when changes are pushed to `main`. The Django backend instructions below are for running a private, shared store deployment.

## Run locally

Open two terminals from the repository root. Fresh installs start with an empty product catalog and no batches.

Backend:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate --fake-initial
python manage.py runserver 0.0.0.0:8003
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
- `POST /api/trigger-alerts` — generate local printable tags and simulated notifications
- `POST /api/scan-label` — scan an uploaded product label

Inventory data is shared by signed-in store teammates; `/api/health` remains public for deployment health checks. Django Admin is available at `/admin/` after creating an administrator with `python manage.py createsuperuser`.

## Data and prediction

`Product`, `Batch`, `SalesLog`, `ActivityLog`, and `StaffUser` live in `backend/inventory/models.py` and are available in Django Admin at `/admin/`. The optional sample loader is `cd backend && python manage.py seed_demo`; it only loads into an empty store unless `--force` is specified. Startup never seeds inventory. `DB_ENGINE` supports `sqlite`, `postgresql`, and `mysql`; configure `DB_*` values in `.env` for a server database.

Expiry estimates use the recorded temperature on each batch with the temperature-adjusted shelf-life engine and daily sales history. Dashboard requests include current model forecasts; the browser polls the dashboard every 30 seconds and refreshes right after a sale or inventory change.

### Supplied mall-products dataset

The import window includes all 1,000 rows from `Freshstock_1000_Mall_Products_Dataset`. It preserves each row's SKU, product, category, unit price, quantity, and **printed expiry**. Where the workbook has no storage temperatures, import uses a broad category default (4°C for fruit, vegetable, and dairy; 20°C for other categories) as an initial target/current value; replace these with actual store readings. The sheet has no receipt dates, so it provides no evidence about prior temperature exposure. Its daily demand forecast is used only as a low-confidence starting prior until real `SalesLog` history is recorded. The workbook's `AI predicted expiry` and risk/status columns are not treated as verified outcomes and are not imported. The thermal model never extends an expiry past the printed label date. This dataset has no observed spoilage or temperature history, so it cannot by itself train or validate more accurate product-specific expiry predictions.

## AI & Machine Learning architecture

- **Django + DRF** provide the API and ORM; the built-in **Django Admin** at `/admin/` supports staff data inspection and administration. SQLite is the default, with PostgreSQL/MySQL options in `DB_ENGINE` and `DB_*`.
- **Demand forecaster (`backend/inventory/ai_engine.py`)** fits a scikit-learn `GradientBoostingRegressor` on dated SalesLog observations with weekday, trend, and 7-day moving-average features. A transparent price-elasticity adjustment estimates markdown uplift; short histories fall back to observed velocity. Forecasts feed sell-through, waste units, risk status, and recommended discounts.
- **Thermal spoilage model** uses an Arrhenius-inspired Q10 thermal-dose heuristic (degradation doubles per 10°C above target) to estimate effective expiry. It is not yet calibrated by product type from observed spoilage data. Waste-risk output includes probability, confidence, and a per-batch explanation shown by hovering over a FEFO row.
- **Vision label extractor** powers `POST /api/scan-label`. Set `AI_API_KEY` and `AI_PROVIDER=openai` or `gemini` for multimodal extraction; without a key, Tesseract OCR and a heuristic parser provide the fallback. The local parser recognizes numeric and month-name expiry dates, including `DD-Mon-YYYY`. The response includes product name, SKU, batch, quantity, printed expiry, and recommended storage temperature.

The provided expiry-label archive contains 1,000 expiry-text/bounding-box annotations and image conditions, but its referenced `IMG_*.jpg` files are not included; the 60 packaged-food photos have different filenames and no product/date mapping. Its date strings validate label-date parsing, but it has no product identities or spoilage outcomes for shelf-life training. Product-specific expiry calibration needs records keyed by normalized product type with manufacture/receipt date, printed expiry, storage-temperature history, and observed quality or spoilage date.

The dashboard’s **AI Engine Status & Explainability** panel lists the model components. Keep provider credentials in the backend environment; never add them to frontend variables.
