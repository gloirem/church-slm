#!/usr/bin/env bash
# Database security test suite — runs everything against a THROWAWAY local
# PostgreSQL cluster (Unix socket only, no TCP port, nothing remote).
#
#   supabase/tests/run.sh            run, print PASS/FAIL per test, exit 1 on any failure
#   KEEP_DB=1 supabase/tests/run.sh  keep the cluster running afterwards for inspection
#   VERBOSE=1 supabase/tests/run.sh  also print the migration/seed output
#
# Needs the PostgreSQL server binaries (initdb, pg_ctl) and psql, version 15+.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUPA="$(dirname "$HERE")"
DB=church_rls_test
ADMIN=supabase_admin                       # superuser of the throwaway cluster
PORT="${PGTEST_PORT:-54329}"               # only names the socket file; TCP is off

# --- locate the server binaries ------------------------------------------------
BIN="${PG_BIN:-}"
if [[ -z "$BIN" ]]; then
  if command -v initdb >/dev/null 2>&1; then BIN="$(dirname "$(command -v initdb)")"
  else BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -n1 || true)"; fi
fi
[[ -x "$BIN/initdb" && -x "$BIN/pg_ctl" ]] || { echo "PostgreSQL server binaries not found (set PG_BIN)"; exit 2; }
PSQL="$(command -v psql || echo "$BIN/psql")"

# --- throwaway cluster ---------------------------------------------------------
WORK="$(mktemp -d /tmp/church-rls-XXXXXX)"
chmod 755 "$WORK"
# PostgreSQL refuses to run as root: drop to an unprivileged account for the server.
AS=()
if [[ "$(id -u)" == "0" ]]; then
  RUN_USER="${PG_OS_USER:-$(id -un postgres 2>/dev/null || echo nobody)}"
  chown "$RUN_USER" "$WORK"
  AS=(runuser -u "$RUN_USER" --)
fi

cleanup() {
  local code=$?
  if [[ "${KEEP_DB:-0}" == "1" ]]; then
    echo "Cluster kept: psql -h $WORK -p $PORT -U $ADMIN $DB   (stop: $BIN/pg_ctl -D $WORK/data stop)"
  else
    "${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
    rm -rf "$WORK"
  fi
  exit $code
}
trap cleanup EXIT

"${AS[@]}" "$BIN/initdb" -D "$WORK/data" -U "$ADMIN" -A trust -E UTF8 --locale=C >"$WORK/initdb.log" 2>&1 \
  || { cat "$WORK/initdb.log"; exit 2; }
"${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w \
  -o "-c listen_addresses='' -c unix_socket_directories='$WORK' -p $PORT -c fsync=off" start >/dev/null \
  || { cat "$WORK/server.log"; exit 2; }

export PGHOST="$WORK" PGPORT="$PORT" PGDATABASE="$DB" PGOPTIONS="-c client_min_messages=warning"
run_sql() {  # run_sql <db role> <file> [extra psql args…]
  local role="$1" file="$2"; shift 2
  "$PSQL" -X -q -v ON_ERROR_STOP=1 -U "$role" -f "$file" "$@"
}
quiet() { if [[ "${VERBOSE:-0}" == "1" ]]; then "$@"; else "$@" >/dev/null; fi; }

echo "PostgreSQL $("$BIN/postgres" --version | awk '{print $3}') · throwaway cluster in $WORK"
"$PSQL" -X -q -U "$ADMIN" -d postgres -c "create database $DB"

# --- 1. Supabase stand-in, 2. migrations (as non-superuser postgres), 3. seed ---
quiet run_sql "$ADMIN" "$HERE/sql/00_supabase_stub.sql" -v DBNAME="$DB"

n=0
for f in "$SUPA"/migrations/*.sql; do
  quiet run_sql postgres "$f" || { echo "MIGRATION FAILED: $(basename "$f")"; exit 1; }
  n=$((n + 1))
done
echo "Applied $n migrations as role postgres (not superuser)"

for pass in 1 2; do          # twice: the seed must be idempotent
  for f in "$SUPA"/seed/*.sql; do
    quiet run_sql postgres "$f" || { echo "SEED FAILED (pass $pass): $(basename "$f")"; exit 1; }
  done
done
echo "Applied seed twice (idempotency check)"

# --- 4. test kit + fixtures (superuser: the only place RLS is bypassed) ---------
quiet run_sql "$ADMIN" "$HERE/sql/01_test_helpers.sql"
quiet run_sql "$ADMIN" "$HERE/sql/02_fixtures.sql"
quiet run_sql "$ADMIN" "$HERE/sql/03_cms_fixtures.sql"
quiet run_sql "$ADMIN" "$HERE/sql/04_gaps_fixtures.sql"
quiet run_sql "$ADMIN" "$HERE/sql/05_images_fixtures.sql"
quiet run_sql "$ADMIN" "$HERE/sql/06_membership_fixtures.sql"

# --- 5. tests ------------------------------------------------------------------
# rls.test.sql = Phase 1 foundation, cms.test.sql = Phase 2 website and CMS.
# gaps.test.sql = Phase 2 gaps: homepage sections, end times, public branches, my_permissions.
# images.test.sql = Phase 2b: static media paths, event images, main services.
# membership.test.sql = Phase 3: households, members, history, registration, status, transfer, directory.
TEST_FILES=("$HERE/rls.test.sql" "$HERE/cms.test.sql" "$HERE/gaps.test.sql" "$HERE/images.test.sql" "$HERE/membership.test.sql" "$HERE/followup.test.sql" "$HERE/households.test.sql" "$HERE/portal.test.sql" "$HERE/lifecycle.test.sql" "$HERE/insights.test.sql" "$HERE/attendance.test.sql" "$HERE/reading.test.sql" "$HERE/formation.test.sql" "$HERE/finance.test.sql" "$HERE/finance_ops.test.sql" "$HERE/activities.test.sql" "$HERE/assets.test.sql" "$HERE/finance_detail.test.sql" "$HERE/finance_control.test.sql" "$HERE/finance_giving.test.sql" "$HERE/ministries.test.sql" "$HERE/social.test.sql" "$HERE/social_tools.test.sql" "$HERE/direction.test.sql" "$HERE/evangelism.test.sql" "$HERE/evangelism_ext.test.sql" "$HERE/evangelism_tools.test.sql" "$HERE/hr.test.sql" "$HERE/academy.test.sql" "$HERE/services.test.sql" "$HERE/operations.test.sql" "$HERE/care.test.sql" "$HERE/planning.test.sql" "$HERE/communications.test.sql" "$HERE/events.test.sql" "$HERE/governance.test.sql" "$HERE/governance_records.test.sql" "$HERE/governance_compliance.test.sql" "$HERE/governance_analytics.test.sql" "$HERE/celebrations.test.sql" "$HERE/v75_import.test.sql" "$HERE/interviews.test.sql" "$HERE/interview_queue.test.sql" "$HERE/pastoral_followup.test.sql" "$HERE/admin.test.sql" "$HERE/directory.test.sql" "$HERE/merge.test.sql" "$HERE/posters.test.sql" "$HERE/appearance.test.sql" "$HERE/phone_login.test.sql" "$HERE/recycle.test.sql" "$HERE/bible_app.test.sql" "$HERE/student_portal.test.sql" "$HERE/grantable.test.sql" "$HERE/my_service.test.sql" "$HERE/mobile_money.test.sql" "$HERE/couples.test.sql" "$HERE/membership_requests.test.sql" "$HERE/account_requests.test.sql" "$HERE/rights_once.test.sql" "$HERE/member_filters.test.sql" "$HERE/people_tools.test.sql" "$HERE/exports.test.sql" "$HERE/worship.test.sql")
OUT="$WORK/results.txt"
: >"$OUT"
PSQL_EXIT=0
set +e
for f in "${TEST_FILES[@]}"; do
  "$PSQL" -X -q -At -v ON_ERROR_STOP=1 -U "$ADMIN" -f "$f" >>"$OUT" 2>&1 || PSQL_EXIT=1
done
set -e

grep -v '^$' "$OUT" || true

PASSED=$(grep -c '^PASS  ' "$OUT" || true)
FAILED=$(grep -c '^FAIL  ' "$OUT" || true)
PLANNED=$(cat "${TEST_FILES[@]}" | grep -cE '^[[:space:]]*select tests\.(row_count|affects|rejects|sees_nothing|report)\(' || true)

echo
echo "=================================================================="
echo "RLS TEST SUMMARY: $PASSED passed, $FAILED failed, $((PASSED + FAILED)) run of $PLANNED planned"
echo "=================================================================="

if [[ $PSQL_EXIT -ne 0 ]]; then echo "ABORTED: the test script stopped on an unexpected error (see above)"; exit 1; fi
if [[ $FAILED -ne 0 ]]; then exit 1; fi
if [[ $((PASSED + FAILED)) -ne $PLANNED ]]; then echo "ERROR: some planned tests did not run"; exit 1; fi
echo "ALL TESTS PASSED"
