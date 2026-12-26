import os
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from dotenv import load_dotenv
from corsheaders.defaults import default_headers

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR.parent / ".env")
load_dotenv(BASE_DIR / ".env", override=False)
SECRET_KEY = os.getenv("AUTH_SECRET", "local-development-only-change-me")
DEBUG = os.getenv("APP_ENV", "development") != "production"
ALLOWED_HOSTS = [host.strip() for host in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1,testserver").split(",") if host.strip()]
if os.getenv("RENDER_EXTERNAL_HOSTNAME"):
    ALLOWED_HOSTS.append(os.environ["RENDER_EXTERNAL_HOSTNAME"])
INSTALLED_APPS = [
    "django.contrib.admin", "django.contrib.auth", "django.contrib.contenttypes",
    "django.contrib.sessions", "django.contrib.messages", "django.contrib.staticfiles",
    "corsheaders", "rest_framework", "inventory",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware", "django.contrib.sessions.middleware.SessionMiddleware",
    "corsheaders.middleware.CorsMiddleware", "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware", "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware", "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "freshstock_backend.urls"
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "DIRS": [], "APP_DIRS": True,
              "OPTIONS": {"context_processors": ["django.template.context_processors.request", "django.contrib.auth.context_processors.auth", "django.contrib.messages.context_processors.messages"]}}]
WSGI_APPLICATION = "freshstock_backend.wsgi.application"
ASGI_APPLICATION = "freshstock_backend.asgi.application"
APPEND_SLASH = False

database_url = os.getenv("DATABASE_URL", "").strip()
db_engine = os.getenv("DB_ENGINE", "sqlite").lower()
if database_url:
    parsed_database_url = urlparse(database_url)
    scheme = parsed_database_url.scheme.lower().replace("+psycopg", "")
    query = parse_qs(parsed_database_url.query)
    if scheme in ("postgres", "postgresql"):
        database = {"ENGINE": "django.db.backends.postgresql"}
        if not DEBUG and "sslmode" not in query:
            query["sslmode"] = ["require"]
        if query:
            database["OPTIONS"] = {key: values[-1] for key, values in query.items()}
    elif scheme in ("mysql", "mariadb"):
        database = {"ENGINE": "django.db.backends.mysql", "OPTIONS": {"charset": "utf8mb4"}}
        if query:
            database["OPTIONS"].update({key: values[-1] for key, values in query.items()})
    else:
        raise ValueError("DATABASE_URL must use PostgreSQL or MySQL.")
    database.update({"NAME": unquote(parsed_database_url.path.lstrip("/")),
        "USER": unquote(parsed_database_url.username or ""), "PASSWORD": unquote(parsed_database_url.password or ""),
        "HOST": parsed_database_url.hostname or "", "PORT": str(parsed_database_url.port or (5432 if scheme in ("postgres", "postgresql") else 3306)),
        "CONN_MAX_AGE": 60})
    DATABASES = {"default": database}
elif db_engine in ("postgres", "postgresql"):
    DATABASES = {"default": {"ENGINE": "django.db.backends.postgresql", "NAME": os.getenv("DB_NAME", "freshstock"),
        "USER": os.getenv("DB_USER", "freshstock"), "PASSWORD": os.getenv("DB_PASSWORD", ""),
        "HOST": os.getenv("DB_HOST", "localhost"), "PORT": os.getenv("DB_PORT", "5432"), "CONN_MAX_AGE": 60}}
elif db_engine in ("mysql", "mariadb"):
    DATABASES = {"default": {"ENGINE": "django.db.backends.mysql", "NAME": os.getenv("DB_NAME", "freshstock"),
        "USER": os.getenv("DB_USER", "freshstock"), "PASSWORD": os.getenv("DB_PASSWORD", ""),
        "HOST": os.getenv("DB_HOST", "localhost"), "PORT": os.getenv("DB_PORT", "3306"), "CONN_MAX_AGE": 60,
        "OPTIONS": {"charset": "utf8mb4"}}}
else:
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": os.getenv("DB_NAME", str(BASE_DIR / "inventory.db"))}}

# Managed Postgres instances can recycle idle connections. Validate a reused
# connection before each request instead of letting a stale socket crash it.
for database in DATABASES.values():
    database.setdefault("CONN_HEALTH_CHECKS", True)

CORS_ALLOWED_ORIGINS = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,https://tanishka08446.github.io").split(",") if origin.strip()]
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = list(default_headers)
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS
REST_FRAMEWORK = {"DEFAULT_AUTHENTICATION_CLASSES": ["inventory.authentication.StaffBearerAuthentication"],
                  "DEFAULT_PERMISSION_CLASSES": ["inventory.permissions.HasStoreSession"],
                  "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"]}
LANGUAGE_CODE = "en-us"
TIME_ZONE = os.getenv("TIME_ZONE", "UTC")
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
EMAIL_HOST = os.getenv("EMAIL_HOST", "smtp.gmail.com")
EMAIL_PORT = int(os.getenv("EMAIL_PORT", "587"))
EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS", "true").lower() == "true"
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "")
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", EMAIL_HOST_USER or "Freshstock AI <no-reply@freshstock.local>")
EMAIL_TIMEOUT = int(os.getenv("EMAIL_TIMEOUT", "12"))
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "")
BREVO_SENDER_EMAIL = os.getenv("BREVO_SENDER_EMAIL", "")
EXPIRY_ALERT_CRON_TOKEN = os.getenv("EXPIRY_ALERT_CRON_TOKEN", "")
SESSION_COOKIE_NAME = "freshstock_session"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = os.getenv("SESSION_COOKIE_SAMESITE", "Lax")
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", str(not DEBUG)).lower() == "true"
CSRF_COOKIE_SECURE = os.getenv("CSRF_COOKIE_SECURE", str(not DEBUG)).lower() == "true"
# Render terminates TLS at its proxy. Scope proxy-aware HTTPS behavior to that
# deployment so local production-mode checks and test clients can still use HTTP.
on_render = bool(os.getenv("RENDER_EXTERNAL_HOSTNAME"))
if on_render:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = os.getenv("SECURE_SSL_REDIRECT", str(on_render)).lower() == "true"
SECURE_HSTS_SECONDS = int(os.getenv("SECURE_HSTS_SECONDS", "3600" if on_render else "0"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = os.getenv("SECURE_HSTS_INCLUDE_SUBDOMAINS", "false").lower() == "true"
SECURE_HSTS_PRELOAD = os.getenv("SECURE_HSTS_PRELOAD", "false").lower() == "true"
