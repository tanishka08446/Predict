# Freshstock AI

Freshstock is a deployable, mobile-friendly inventory and expiry workspace. Django REST Framework serves the inventory and prediction APIs, Django ORM stores data in SQLite (or PostgreSQL/MySQL), and the React/Vite frontend can be installed from a phone browser as a home-screen app.

## Free deployment with Django and email

The `render.yaml` Blueprint uses Render's free web service with an external Neon Free PostgreSQL database and Brevo's HTTPS transactional email API. Render's free service blocks Gmail SMTP ports. Brevo can send to Gmail inboxes, but may replace a Gmail sender address. Free plans have usage limits and the web service sleeps when idle. See [Render limits](https://render.com/docs/free), [Neon pricing](https://neon.com/pricing), and [Brevo limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan).

1. Create a [Neon Free](https://neon.com/) project and copy its PostgreSQL connection string.
2. Create a [Brevo Free](https://www.brevo.com/products/transactional-email/) account, verify a sender email, and create a transactional API key. Brevo may require approval before sending.
3. In the [Render dashboard](https://dashboard.render.com/), choose **New → Blueprint** and select `tanishka08446/Predict` on `main`. Set `DATABASE_URL` to the Neon connection string, `BREVO_API_KEY` to the Brevo key, and `BREVO_SENDER_EMAIL` to the verified sender. Enter these only in Render.
4. After deployment, copy the HTTPS URL of the Django service. In GitHub, open **Settings → Secrets and variables → Actions → Variables** and set `VITE_API_URL` to that URL, without `/api`.
5. Run the **Deploy Freshstock to GitHub Pages** workflow again. Open the site and check that it reports a connected API. Use **Alert Center → Send email alert** to check delivery.

This repository cannot create hosting resources or enter Gmail credentials for you. The Blueprint does not deploy until you create it in Render. Existing browser-local data does not automatically migrate to the hosted database.

## Live Demo

**[Open Freshstock AI on GitHub Pages](https://tanishka08446.github.io/Predict/)**

The live demo opens with a clean, empty store—no sample products or batches. With no API URL configured, it runs in browser-local mode: data stays in that browser and is not shared with other devices. To connect multiple browsers to the same live inventory, deploy the Django backend with a persistent PostgreSQL database, then set the GitHub repository variable `VITE_API_URL` to the backend's HTTPS origin (for example, `https://freshstock-api.example.com`). The deployment workflow will then build the Pages frontend to use the shared API. Once a shared API is configured, an offline API is shown as unavailable rather than silently switching to a separate local store.

GitHub Pages automatically rebuilds and publishes the frontend when changes are pushed to `main`. The Django backend instructions below are for running a private, shared store deployment.

## Project core: Django and AI

Freshstock has two central parts, and the staff dashboard’s **Django + AI** section explains them in the app:

- **Django** is the Python web framework that handles application rules and database records. **Django REST Framework (DRF)** exposes those operations as API endpoints for the React screens. Django’s ORM maps products, batches, sales, and activity to database tables. **Django Admin** at `/admin/` lets an administrator inspect and manage those records.
- **AI integration** means applying forecasting and image-understanding methods to store tasks. Freshstock forecasts demand from recorded sales when enough history is available, estimates expiry changes from recorded temperature, and extracts label fields using optional Gemini/OpenAI vision or local OCR. These are decision-support estimates, not verified shelf-life guarantees.

Open **Dashboard help** from the question-mark button in the staff header to see the request path (React → DRF → Django ORM → database), model roles, and whether the page is connected to Django or using browser demo mode. In browser demo mode, inventory stays in local browser storage; Django and scikit-learn require a running, connected backend. To demonstrate Django Admin, run the backend, create an administrator with `python manage.py createsuperuser`, then open `/admin/` and sign in with that administrator account.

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

Open `http://localhost:5173`. Choose **Create account**. Staff can create a new isolated store directly; joining an existing store still requires its staff invitation code. Passwords must be at least 10 characters. The local Vite proxy targets the API at port 8003.

Add a product and its first batch from **Scan / Add First Batch**, or import a CSV from the onboarding card. For an optional practice catalog, use **Store settings → Load Sample Demo Data** in an empty store. Clear this store only from the explicit **Clear All Store Data** action; it asks for the exact confirmation phrase and keeps staff accounts.

Signed-in teammates share the inventory of their active store. Staff can switch between stores they have joined in Store settings. The API issues signed, expiring bearer credentials so GitHub Pages can securely call a separately hosted API without relying on cross-site session cookies. Dashboard data refreshes every 30 seconds; recording a sale allocates units to the earliest-expiring batches, records the sale history, and refreshes the AI forecasts immediately.

### Connect the GitHub Pages site to a shared store

GitHub Pages only hosts the frontend; it cannot run Django or provide a shared database. Deploy `/backend` to an HTTPS Python web host and attach a persistent PostgreSQL database. Configure the backend environment with `APP_ENV=production`, `ALLOWED_HOSTS=<api-hostname>`, `CORS_ORIGINS=https://tanishka08446.github.io`, `DATABASE_URL=<postgres-connection-url>`, and a random `AUTH_SECRET`. Staff can create a new isolated store during registration; joining an existing store requires a per-store invitation. Start it with `python manage.py migrate && gunicorn freshstock_backend.wsgi:application --bind 0.0.0.0:$PORT`. Then add the repository variable **Settings → Secrets and variables → Actions → Variables** → `VITE_API_URL` with the HTTPS API origin and push to `main` (or run the Pages workflow). New sign-ins and stock changes from both browsers will then use the same database. Existing browser-local inventories remain separate and must be imported into the shared workspace once; they are not automatically merged. Keep the backend and database credentials private.

## Deploy on a server with Docker Compose

1. Point a domain such as `inventory.example.com` to a server that can accept inbound ports 80 and 443.
2. Copy `.env.example` to `.env`. Set `SITE_ADDRESS` and `CORS_ORIGINS` to that domain, and replace `AUTH_SECRET` with a private random value. For example, generate a secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
3. Start the app:

```sh
docker compose up -d --build
```

Caddy obtains and renews HTTPS certificates for the configured domain. The site, API, and session cookie use that same HTTPS origin. The database lives in the persistent `freshstock_data` Docker volume. Startup creates empty database tables only; it never loads sample inventory. Invite teammates by generating a store invitation in **Store settings**.

Open the HTTPS URL on a phone and use the browser’s **Add to Home Screen** option to install Freshstock. Keep the server and persistent volume backed up. This compose setup runs one server and database for all stores.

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
- `POST /api/internal/expiry-alerts` — private scheduled check; requires the `X-Expiry-Alert-Token` header
- `POST /api/scan-label` — scan an uploaded product label

Inventory data is shared by signed-in store teammates; `/api/health` remains public for deployment health checks. Django Admin is available at `/admin/` after creating an administrator with `python manage.py createsuperuser`.

## Data and prediction

`Product`, `Batch`, `SalesLog`, `ActivityLog`, and `StaffUser` live in `backend/inventory/models.py` and are available in Django Admin at `/admin/`. The optional sample loader is `cd backend && python manage.py seed_demo`; it only loads into an empty store unless `--force` is specified. Startup never seeds inventory. `DATABASE_URL` may be used for a hosted database; it takes precedence over `DB_ENGINE`. Otherwise, `DB_ENGINE` supports `sqlite`, `postgresql`, and `mysql` with `DB_*` values in `.env`.

Expiry estimates use the recorded temperature on each batch with the temperature-adjusted shelf-life engine and daily sales history. Dashboard requests include current model forecasts; the browser polls the dashboard every 30 seconds and refreshes right after a sale or inventory change.

### Supplied mall-products dataset

The import window includes all 1,000 rows from `Freshstock_1000_Mall_Products_Dataset`. It preserves each row's SKU, product, category, unit price, quantity, and **printed expiry**. Where the workbook has no storage temperatures, import uses a broad category default (4°C for fruit, vegetable, and dairy; 20°C for other categories) as an initial target/current value; replace these with actual store readings. The sheet has no receipt dates, so it provides no evidence about prior temperature exposure. Its daily demand forecast is used only as a low-confidence starting prior until real `SalesLog` history is recorded. The workbook's `AI predicted expiry` and risk/status columns are not treated as verified outcomes and are not imported. The thermal model never extends an expiry past the printed label date. This dataset has no observed spoilage or temperature history, so it cannot by itself train or validate more accurate product-specific expiry predictions.

## AI & Machine Learning architecture

- **Django + DRF** provide the API and ORM; the built-in **Django Admin** at `/admin/` supports staff data inspection and administration. SQLite is the default, with PostgreSQL/MySQL options in `DB_ENGINE` and `DB_*`.
- **Cross-device authentication:** API sign-in returns a signed bearer token that expires after 30 days. The frontend stores it locally and includes it on requests to the configured API. Staff accounts all work against the same store database. Deactivating an account immediately blocks its tokens.
- **Demand forecaster (`backend/inventory/ai_engine.py`)** fits a scikit-learn `GradientBoostingRegressor` on dated SalesLog observations with weekday, trend, and 7-day moving-average features. A transparent price-elasticity adjustment estimates markdown uplift; short histories fall back to observed velocity. Forecasts feed sell-through, waste units, risk status, and recommended discounts.
- **Thermal spoilage model** uses an Arrhenius-inspired Q10 thermal-dose heuristic (degradation doubles per 10°C above target) to estimate effective expiry. It is not yet calibrated by product type from observed spoilage data. Waste-risk output includes probability, confidence, and a per-batch explanation shown by hovering over a FEFO row.
- **Vision label extractor** powers `POST /api/scan-label`. Set `AI_API_KEY` and `AI_PROVIDER=openai` or `gemini` for multimodal extraction; without a key, Tesseract OCR and a heuristic parser provide the fallback. The local parser recognizes numeric and month-name expiry dates, including `DD-Mon-YYYY`. The response includes product name, SKU, batch, quantity, printed expiry, and recommended storage temperature.

The provided expiry-label archive contains 1,000 expiry-text/bounding-box annotations and image conditions, but its referenced `IMG_*.jpg` files are not included; the 60 packaged-food photos have different filenames and no product/date mapping. Its date strings validate label-date parsing, but it has no product identities or spoilage outcomes for shelf-life training. Product-specific expiry calibration needs records keyed by normalized product type with manufacture/receipt date, printed expiry, storage-temperature history, and observed quality or spoilage date.

The dashboard’s **AI Engine Status & Explainability** panel lists the model components. Keep provider credentials in the backend environment; never add them to frontend variables.

## Staff and shopper portals

Choose **Staff / Salesman** or **Customer / Shopper** on the sign-in screen. Staff can create a new isolated store without a global code. Joining an existing store requires its staff invitation. Customers can register without a code. The GitHub Pages browser demo also offers guest shopping.

Staff can import Excel/CSV inventory using **Import Excel** and download the visible inventory using **Export Excel**. CSV columns can include `Product Image URL` or `image_url`. Product photos load lazily and use category fallbacks when unavailable.

Customers see the storefront, department and deal filters, cart, and order action. Orders deduct unexpired stock in FEFO order through `POST /api/sales`. Staff-only endpoints require a staff account. Django migrations add account roles, product images, and temperature simulation baselines. Run `python manage.py migrate` when upgrading.

GitHub Pages stores demo accounts and inventory in the current browser. Browser roles provide a demonstration only and cannot secure shared data. A shared store requires the Django API and a persistent database. Checkout records inventory sales and does not process payments or verify prescriptions. Integrate payment, fulfillment, and applicable pharmacy compliance controls before accepting real orders.

## Email delivery

Real email is sent by the Django backend through Brevo or Gmail SMTP. Customer pickup reservations email the customer’s account address automatically. Staff can choose **Send email alert** in Alert Center to send a serious inventory and reorder summary to active staff email addresses for that store. The `Send Freshstock expiry alerts` GitHub Actions workflow checks every 15 minutes and emails all active staff accounts in a store when a positive-quantity batch reaches its AI expiry date. Each batch/date is recorded after a successful send, so retries do not repeat the same alert. Set the same long random `EXPIRY_ALERT_CRON_TOKEN` in the Render service environment and GitHub repository Actions secret. Set `FRESHSTOCK_API_URL` as a repository Actions variable only if the API host differs from the default. Keep these values private. GitHub Pages browser demo mode cannot send email; it needs a connected Django backend. WhatsApp and direct supplier messages remain previews because the app has no phone or supplier contact integration.


## Store onboarding and product photos

On the staff registration screen, choose **Create store** and enter the company name, type, currency and optional logo URL. No global creation code is required for a new isolated store. To join an existing store, select **Join store** and enter the invitation generated in **Store settings**. Staff can switch authorized stores, generate invitations, join another store, or create another store from settings. Customers select a store in the storefront.

Run `python manage.py migrate` when deploying the backend. Existing records are assigned to **Main Store**. Product SKUs are unique within each store. Store currency is a display and pricing denomination, with no automatic exchange-rate conversion.

CSV and Excel imports accept `Product Image URL` or `image_url`. Missing images use a keyword catalog and then a category fallback. Staff can use **Change Photo** on an inventory row to save a URL or upload a camera photo. Django stores resized uploads in SQLite or the configured database. Pages stores photos in browser storage, which has a limited quota and is not shared across devices.
