#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGDATA="${ROOT_DIR}/.data/pg"
PGLOG="${ROOT_DIR}/.data/pg.log"
PGPORT="${PGPORT:-54329}"
PGHOST_SOCK="/tmp"
DB_NAME="${PGDATABASE:-rigcraft}"
DB_USER="${PGUSER:-postgres}"

ensure_init() {
  if [[ ! -f "${PGDATA}/PG_VERSION" ]]; then
    mkdir -p "${PGDATA}"
    initdb -D "${PGDATA}" -U "${DB_USER}" --auth=trust --encoding=UTF8 --no-locale >/dev/null
    {
      echo "listen_addresses = '127.0.0.1'"
      echo "port = ${PGPORT}"
      echo "unix_socket_directories = '${PGHOST_SOCK}'"
      echo "timezone = 'Asia/Kolkata'"
    } >> "${PGDATA}/postgresql.conf"
  fi
}

is_running() {
  pg_ctl -D "${PGDATA}" status >/dev/null 2>&1
}

start_db() {
  ensure_init
  if ! is_running; then
    pg_ctl -D "${PGDATA}" -l "${PGLOG}" -o "-p ${PGPORT} -k ${PGHOST_SOCK}" start >/dev/null
  fi
  if ! psql -h 127.0.0.1 -p "${PGPORT}" -U "${DB_USER}" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
    createdb -h 127.0.0.1 -p "${PGPORT}" -U "${DB_USER}" "${DB_NAME}"
  fi
  echo "Local PostgreSQL ready: postgresql://${DB_USER}@127.0.0.1:${PGPORT}/${DB_NAME}"
}

stop_db() {
  if [[ -d "${PGDATA}" ]] && is_running; then
    pg_ctl -D "${PGDATA}" stop -m fast >/dev/null
    echo "Local PostgreSQL stopped."
  else
    echo "Local PostgreSQL is not running."
  fi
}

reset_db() {
  start_db
  psql -h 127.0.0.1 -p "${PGPORT}" -U "${DB_USER}" -d postgres -v ON_ERROR_STOP=1 >/dev/null <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "${DB_NAME}";
CREATE DATABASE "${DB_NAME}";
SQL
  echo "Database '${DB_NAME}' reset."
}

case "${1:-start}" in
  start) start_db ;;
  stop) stop_db ;;
  status)
    if [[ -d "${PGDATA}" ]] && is_running; then
      echo "running (port ${PGPORT})"
    else
      echo "stopped"
      exit 1
    fi
    ;;
  reset) reset_db ;;
  *)
    echo "Usage: $0 {start|stop|status|reset}" >&2
    exit 2
    ;;
esac
