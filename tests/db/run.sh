#!/usr/bin/env bash
# Usage: DATABASE_URL=postgres://user@host/emptydb tests/db/run.sh  (needs a throwaway database)
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${DATABASE_URL:?set DATABASE_URL to an EMPTY throwaway database}"
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f tests/db/supabase_stub.sql -f database/migrations/001_init.sql -f tests/db/rls_test.sql
