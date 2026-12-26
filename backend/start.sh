#!/bin/sh
set -e

attempt=1
max_attempts=12
until python manage.py migrate --noinput; do
  echo "Database migration attempt ${attempt}/${max_attempts} failed; retrying in 5 seconds."
  if [ "$attempt" -ge "$max_attempts" ]; then
    echo "Database did not become ready; refusing to start without migrations."
    exit 1
  fi
  attempt=$((attempt + 1))
  sleep 5
done

exec gunicorn freshstock_backend.wsgi:application \
  --bind "0.0.0.0:${PORT:-10000}" \
  --workers 1 \
  --timeout 120 \
  --graceful-timeout 30 \
  --keep-alive 5 \
  --max-requests 1000 \
  --max-requests-jitter 100
