#!/bin/sh
set -e

python manage.py migrate
exec gunicorn freshstock_backend.wsgi:application \
  --bind "0.0.0.0:${PORT:-10000}" \
  --workers 1
