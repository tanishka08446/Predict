# Backend

FastAPI API with SQLAlchemy and a local SQLite database (`inventory.db`).

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python seed.py
uvicorn main:app --reload
```

API docs are available at `http://localhost:8000/docs`. Seed data can be recreated by running `python seed.py` from this folder.

## Inventory endpoints

- `GET /api/dashboard` returns inventory KPIs and batches ordered by predicted expiry (FEFO), with sales-based waste and discount estimates.
- `POST /api/batches` accepts `product_id`, `quantity`, `received_date`, `printed_expiry`, and `current_temp`; the API calculates `predicted_expiry` and `status` before saving.
- `POST /api/simulate-temp` accepts a zone and temperature offset (or an absolute `target_temp`), updates matching batches, and returns refreshed expiry, waste-risk, and KPI data.
- `POST /api/reset-simulation` restores saved baseline temperatures and recalculates batch forecasts.
- `POST /api/scan-label` accepts multipart form data with an image in the `file` field and returns the extracted product name, batch number, quantity, and expiry date.

The simulator stores each batch's original temperature in `baseline_temp`; existing SQLite databases are migrated and their current temperatures are saved as the initial baseline. Temperature offsets apply relative to each product's `optimal_temp`.

## Label scanning

Set `OPENAI_API_KEY` to use the configured vision model (`OPENAI_VISION_MODEL`, default `gpt-4o-mini`). Without a key, the endpoint uses the local Tesseract OCR engine and a built-in parser. Install the Tesseract executable separately and set `TESSERACT_CMD` if it is not on `PATH`.
