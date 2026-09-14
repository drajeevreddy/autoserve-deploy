#!/usr/bin/env bash
# =============================================================================
# DocCare multi-tenant RLS acceptance suite
# =============================================================================
# Rebuilds a throwaway Postgres 17 database from the repo's own migrations,
# seeds two clinics plus adversarial fixtures, then proves the tenant-isolation
# guarantees as real Supabase roles (anon / authenticated) via SET ROLE.
#
# Pipeline (all self-contained under tests/rls/):
#   0.  ensure a fresh container (tests/rls/up.sh) and a fresh `endocare` DB
#   0b. stub.sql + every migration in supabase/migrations (tests/rls/apply.sh)
#   0c. grants.sql (Supabase-equivalent privileges) + seed.sql
#   1..9. assertions (36 total) -> exit non-zero if any fail
#
# Port is configurable:   PORT=55441 npm run test:rls
# Container name:         RLS_CONTAINER=my-box
# Keep the box after run: RLS_KEEP=1
# =============================================================================
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-55440}"
NAME="${RLS_CONTAINER:-doccare-rls-test}"
export PGPASSWORD="${PGPASSWORD:-postgres}"
KEEP="${RLS_KEEP:-0}"

command -v docker >/dev/null 2>&1 || {
  echo "ERROR: 'docker' was not found on PATH." >&2
  echo "       The RLS suite needs Docker to run an isolated postgres container." >&2
  exit 1
}
command -v psql >/dev/null 2>&1 || {
  echo "ERROR: 'psql' was not found on PATH." >&2
  echo "       Install the PostgreSQL client (e.g. apt-get install postgresql-client)." >&2
  exit 1
}

# ---- container lifecycle ----------------------------------------------------
EXISTED=0
docker ps -a --format '{{.Names}}' | grep -qx "$NAME" && EXISTED=1
STARTED_HERE=0

if [ "$EXISTED" = "1" ] && docker ps --format '{{.Names}}' | grep -qx "$NAME"; then
  echo "### 0. reusing running container '$NAME' on 127.0.0.1:$PORT"
elif [ "$EXISTED" = "1" ]; then
  echo "### 0. starting pre-existing container '$NAME' on 127.0.0.1:$PORT"
  bash "$SCRIPT_DIR/up.sh"
else
  echo "### 0. creating container '$NAME' on 127.0.0.1:$PORT"
  bash "$SCRIPT_DIR/up.sh"
  STARTED_HERE=1
fi

cleanup() {
  if [ "$STARTED_HERE" = "1" ] && [ "$KEEP" != "1" ]; then
    echo
    echo "### cleanup: removing container '$NAME'"
    bash "$SCRIPT_DIR/down.sh"
  elif [ "$STARTED_HERE" = "1" ]; then
    echo
    echo "### cleanup: RLS_KEEP=1 -> leaving container '$NAME' up"
  else
    echo
    echo "### cleanup: leaving pre-existing container '$NAME' up (stop it with: npm run test:rls:down)"
  fi
}
trap cleanup EXIT

BASE="psql -h 127.0.0.1 -p $PORT -U postgres -d endocare -q -tA"

PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); printf '  \033[32mPASS\033[0m  %s\n' "$1"; }
bad() { FAIL=$((FAIL+1)); printf '  \033[31mFAIL\033[0m  %s\n        expected: %s\n        actual:   %s\n' "$1" "$2" "$3"; }

qa()  { $BASE -c "$1" 2>&1; }                       # run as postgres (superuser / RLS bypass)
as()  { $BASE -c "SET ROLE authenticated; SET request.jwt.claims='{\"sub\":\"$1\",\"role\":\"authenticated\"}'; $2" 2>&1; }
anon(){ $BASE -c "SET ROLE anon; SET request.jwt.claims='{\"role\":\"anon\"}'; $1" 2>&1; }
flat(){ tr -d '[:space:]'; }

expect_eq()  { local l="$1" a="$2" e="$3"; [ "$(printf '%s' "$a" | flat)" = "$e" ] && ok "$l" || bad "$l" "$e" "$(printf '%s' "$a" | flat)"; }
expect_has() { local l="$1" a="$2" e="$3"; printf '%s' "$a" | grep -qiE "$e" && ok "$l" || bad "$l" "match /$e/" "$a"; }
expect_not() { local l="$1" a="$2" e="$3"; printf '%s' "$a" | grep -qiE "$e" && bad "$l" "no /$e/" "$a" || ok "$l"; }

UA=aaaaaaaa-0000-0000-0000-000000000001
UB=bbbbbbbb-0000-0000-0000-000000000002
UC=cccccccc-0000-0000-0000-000000000003
US=dddddddd-0000-0000-0000-000000000004
UO=eeeeeeee-0000-0000-0000-000000000005
UZ=ffffffff-0000-0000-0000-000000000006
QA=11111111-1111-1111-1111-111111111111
QB=22222222-2222-2222-2222-222222222222

APPLY_LOG="$(mktemp "${TMPDIR:-/tmp}/doccare-rls-apply.XXXXXX")"
trap 'rm -f "$APPLY_LOG"; cleanup' EXIT

# A migration gate can trip because the SQL is wrong, or because the server died
# underneath the run. Those look identical in the apply log, so print the
# container's own state and logs when a gate fails.
container_state() {
  docker ps -a --format '{{.Names}}' | grep -qx "$NAME" || return 0
  {
    echo "--- container '$NAME' state (a dead server is not a SQL error) ---"
    docker inspect -f 'Running={{.State.Running}} ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}' "$NAME" 2>/dev/null
    docker logs --tail 40 "$NAME" 2>/dev/null
  } >&2
}

echo "### 0a. drop/create 'endocare' (fresh every run)"
$BASE -d postgres -c "DROP DATABASE IF EXISTS endocare;" -c "CREATE DATABASE endocare;" >/dev/null 2>&1

echo "### 0b. apply stub + all migrations (must be a clean run)"
bash "$SCRIPT_DIR/apply.sh" > "$APPLY_LOG" 2>&1
grep -E '^(OK|FAIL|stub|---)' "$APPLY_LOG" | sed 's/^/    /'

# Gate (not counted toward the assertions): every migration must apply on a
# fresh database. 00004 used to abort because it ALTERs public.medicines before
# 00007 creates it; it now skips when the table is absent.
if ! grep -q '^OK    00016_clinic_isolation_fix.sql' "$APPLY_LOG"; then
  echo "FATAL: 00016_clinic_isolation_fix.sql did not apply cleanly:" >&2
  sed 's/^/    /' "$APPLY_LOG" >&2
  container_state
  exit 1
fi
if ! grep -q '^OK    00004_pharmacy.sql' "$APPLY_LOG"; then
  echo "FATAL: 00004_pharmacy.sql must apply cleanly on a fresh database." >&2
  sed 's/^/    /' "$APPLY_LOG" >&2
  container_state
  exit 1
fi
unexpected=$(grep '^FAIL  ' "$APPLY_LOG" || true)
if [ -n "$unexpected" ]; then
  echo "FATAL: migration failure(s) on a clean database:" >&2
  printf '%s\n' "$unexpected" | sed 's/^/    /' >&2
  container_state
  exit 1
fi

echo "### 0c. grant Supabase-equivalent privileges + seed"
$BASE -f "$SCRIPT_DIR/grants.sql" >/dev/null 2>&1
$BASE -f "$SCRIPT_DIR/seed.sql" 2>/dev/null | grep -i seeded | sed 's/^/    /'

echo
echo "### 1. RLS policies execute (no 42P17 recursion)"
recursion=0
for t in profiles patients appointments queue invoices soap_notes prescriptions \
         prescription_items lab_orders lab_results hba1c_records activity_logs \
         clinic_staff clinics patient_documents patient_allergies patient_timeline \
         blood_sugar_logs diabetes_assessments doctors doctor_availability medicines \
         clinic_settings patient_notification_prefs scheduled_reminders \
         auto_reminder_config auto_reminder_logs patient_medical_history payments; do
  out=$(as $UA "SELECT count(*) FROM public.$t;")
  printf '%s' "$out" | grep -qi 'infinite recursion' && { recursion=$((recursion+1)); echo "      recursion on $t"; }
done
expect_eq "no infinite-recursion errors on any of 30 tables" "$recursion" "0"

echo
echo "### 2. Clinic isolation on reads"
expect_eq "Dr A (Clinic A) sees 1 patient"          "$(as $UA 'SELECT count(*) FROM public.patients;')" "1"
expect_eq "Dr B (Clinic B) sees 2 patients"         "$(as $UB 'SELECT count(*) FROM public.patients;')" "2"
expect_eq "Admin A (Clinic A) sees 1 patient"       "$(as $UC 'SELECT count(*) FROM public.patients;')" "1"
expect_eq "Dr A sees 1 appointment"                 "$(as $UA 'SELECT count(*) FROM public.appointments;')" "1"
expect_eq "Dr B sees 1 appointment"                 "$(as $UB 'SELECT count(*) FROM public.appointments;')" "1"
expect_eq "Dr A sees 1 invoice, not Clinic B's"     "$(as $UA 'SELECT count(*) FROM public.invoices;')" "1"
secret=$(as $UA "SELECT count(*) FROM public.patients WHERE last_name='PatientOfB';")
expect_eq "Dr A cannot see Clinic B's secret row" "$secret" "0"

echo
echo "### 3. Cross-tenant writes are refused"
before=$(qa "SELECT phone FROM public.patients WHERE last_name='PatientOfB';" | flat)
as $UC "UPDATE public.patients SET phone='+910000000000' WHERE clinic_id='$QB';" >/dev/null 2>&1
after=$(qa "SELECT phone FROM public.patients WHERE last_name='PatientOfB';" | flat)
[ "$before" = "$after" ] && ok "Admin A cannot UPDATE a Clinic B patient" || bad "Admin A cannot UPDATE a Clinic B patient" "phone unchanged" "phone changed"

ins=$(as $UA "INSERT INTO public.appointments (clinic_id,patient_name,appointment_date,start_time,end_time,doctor_name,title,status) VALUES ('$QB','Injected','2026-12-01','11:00','11:30','Dr B','XTENANT','scheduled');")
expect_has "Dr A cannot INSERT an appointment into Clinic B" "$ins" "row-level security"

as $UA "DELETE FROM public.appointments WHERE clinic_id='$QB';" >/dev/null 2>&1
left=$(qa "SELECT count(*) FROM public.appointments WHERE clinic_id='$QB';" | flat)
expect_eq "Dr A's DELETE removes nothing from Clinic B" "$left" "1"

ins_p=$(as $UA "INSERT INTO public.patients (clinic_id,first_name,last_name,date_of_birth) VALUES ('$QB','Cross','Tenant','1991-01-01');")
expect_has "Dr A cannot INSERT a patient into Clinic B" "$ins_p" "row-level security"

echo
echo "### 4. Signup role cannot be escalated"
expect_eq "attacker's self-claimed super_admin is downgraded to patient" \
  "$(qa "SELECT role FROM public.profiles WHERE id='$US';" | flat)" "patient"
expect_eq "attacker sees 0 patients (no cross-tenant read)" "$(as $US 'SELECT count(*) FROM public.patients;')" "0"
expect_eq "attacker sees 0 clinic staff rows" "$(as $US 'SELECT count(*) FROM public.clinic_staff;')" "0"

echo
echo "### 5. anon has no access"
a_sel=$(anon 'SELECT count(*) FROM public.patients;')
expect_has "anon SELECT patients yields nothing of Clinic data" "$a_sel" "^0$"
a_ins=$(anon "INSERT INTO public.patients (clinic_id,first_name,last_name,date_of_birth) VALUES ('$QA','Anon','Insert','1990-01-01');")
expect_has "anon INSERT patient is refused" "$a_ins" "row-level security|permission denied"

echo
echo "### 6. Double booking is impossible; back-to-back still works"
first=$(as $UA "INSERT INTO public.appointments (clinic_id,patient_name,appointment_date,start_time,end_time,doctor_name,title,status) VALUES ('$QA','Slot One','2026-12-02','10:00','10:30','Dr Overlap','slot-1','scheduled');")
expect_not "first booking in the slot succeeds" "$first" "ERROR"
dup1=$(as $UA "INSERT INTO public.appointments (clinic_id,patient_name,appointment_date,start_time,end_time,doctor_name,title,status) VALUES ('$QA','Slot Two','2026-12-02','10:00','10:30','Dr Overlap','slot-2','scheduled');")
expect_has "identical slot is rejected" "$dup1" "exclusion constraint"
dup2=$(as $UA "INSERT INTO public.appointments (clinic_id,patient_name,appointment_date,start_time,end_time,doctor_name,title,status) VALUES ('$QA','Slot Three','2026-12-02','10:15','10:45','Dr Overlap','slot-3','scheduled');")
expect_has "overlapping slot is rejected" "$dup2" "exclusion constraint"
btb=$(as $UA "INSERT INTO public.appointments (clinic_id,patient_name,appointment_date,start_time,end_time,doctor_name,title,status) VALUES ('$QA','Slot Four','2026-12-02','10:30','11:00','Dr Overlap','slot-4','scheduled');")
expect_not "back-to-back slot is accepted" "$btb" "ERROR"

echo
echo "### 7. Nothing is written without a clinic"
expect_eq "0 patients with clinic_id NULL"     "$(qa 'SELECT count(*) FROM public.patients WHERE clinic_id IS NULL;' | flat)" "0"
expect_eq "0 appointments with clinic_id NULL" "$(qa 'SELECT count(*) FROM public.appointments WHERE clinic_id IS NULL;' | flat)" "0"
# the BEFORE INSERT trigger must default the clinic for the app's own writes
as $UA "INSERT INTO public.patients (first_name,last_name,date_of_birth) VALUES ('Trigger','Defaulted','1993-03-03');" >/dev/null 2>&1
expect_eq "patient inserted without clinic_id is attributed to the caller's clinic" \
  "$(qa "SELECT clinic_id FROM public.patients WHERE last_name='Defaulted';" | flat)" "$QA"

echo
echo "### 8. Queue tokens are unique per clinic per day"
t1=$(as $UA "INSERT INTO public.queue (clinic_id,token_number,patient_name,status) VALUES ('$QA',1,'First','waiting');")
expect_not "first token 1 accepted" "$t1" "ERROR"
t2=$(as $UA "INSERT INTO public.queue (clinic_id,token_number,patient_name,status) VALUES ('$QA',1,'Second','waiting');")
expect_has "duplicate token is rejected" "$t2" "duplicate key value"
t3=$(as $UB "INSERT INTO public.queue (clinic_id,token_number,patient_name,status) VALUES ('$QB',1,'Other clinic','waiting');")
expect_not "same token in another clinic is fine" "$t3" "ERROR"

echo
echo "### 9. An admin role is not a tenant (00017 regression)"
# A clinic_admin with no clinic membership must not see other tenants' rows.
expect_eq "orphan clinic_admin sees 0 activity logs"   "$(as $UO 'SELECT count(*) FROM public.activity_logs;')" "0"
expect_eq "orphan clinic_admin sees only own profile"  "$(as $UO 'SELECT count(*) FROM public.profiles;')" "1"
expect_eq "orphan clinic_admin sees 0 clinic settings" "$(as $UO 'SELECT count(*) FROM public.clinic_settings;')" "0"
expect_eq "orphan clinic_admin sees 0 clinics"         "$(as $UO 'SELECT count(*) FROM public.clinics;')" "0"
expect_eq "orphan clinic_admin sees 0 doctors"         "$(as $UO 'SELECT count(*) FROM public.doctors;')" "0"
# A real Clinic A admin sees Clinic A's audit rows, but not unattributable ones
# and nothing from Clinic B. (Patient creation also writes audit rows via the
# log_patient_creation() trigger, so we assert on scope rather than a count.)
expect_eq "Clinic A admin sees no Clinic B activity" \
  "$(as $UC "SELECT count(*) FROM public.activity_logs WHERE clinic_id='$QB';")" "0"
expect_eq "Clinic A admin cannot see the unattributed legacy row" \
  "$(as $UC "SELECT count(*) FROM public.activity_logs WHERE action='Legacy unattributed activity';")" "0"
expect_eq "that legacy row does exist for a superuser" \
  "$(qa "SELECT count(*) FROM public.activity_logs WHERE action='Legacy unattributed activity';" | flat)" "1"
# Attacker still cannot read the log trail.
expect_eq "attacker sees 0 activity logs"              "$(as $US 'SELECT count(*) FROM public.activity_logs;')" "0"

echo
echo "### 10. Clinic-owned catalog / config is tenant-scoped (00019)"
expect_eq "Clinic A staff see only Clinic A lab tests"  "$(as $UA 'SELECT count(*) FROM public.lab_tests;')" "1"
expect_eq "Clinic B staff see only Clinic B lab tests"  "$(as $UB 'SELECT count(*) FROM public.lab_tests;')" "1"
expect_eq "Clinic A staff cannot see Clinic B's test"   "$(as $UA "SELECT count(*) FROM public.lab_tests WHERE name='Clinic B Panel';")" "0"
expect_eq "Clinic A admin sees only its own reminder config" \
  "$(as $UC 'SELECT count(*) FROM public.auto_reminder_config;')" "1"
expect_eq "Clinic A admin cannot see Clinic B's reminder config" \
  "$(as $UC 'SELECT count(*) FROM public.auto_reminder_config WHERE enabled = false;')" "0"
expect_eq "orphan clinic_admin sees 0 lab tests"        "$(as $UO 'SELECT count(*) FROM public.lab_tests;')" "0"
expect_eq "orphan clinic_admin sees 0 reminder config"  "$(as $UO 'SELECT count(*) FROM public.auto_reminder_config;')" "0"
expect_eq "orphan clinic_admin sees 0 reminder logs"    "$(as $UO 'SELECT count(*) FROM public.auto_reminder_logs;')" "0"

echo
echo "### 11. Patient portal access is an explicit account link (00020)"
expect_eq "linked patient account sees exactly its own record" "$(as $UZ 'SELECT count(*) FROM public.patients;')" "1"
expect_eq "linked patient cannot see another clinic's record" \
  "$(as $UZ "SELECT count(*) FROM public.patients WHERE clinic_id='$QB';")" "0"
expect_eq "an account with no link sees no patient record"     "$(as $US 'SELECT count(*) FROM public.patients;')" "0"
expect_eq "unlinked account cannot see the linked patient's appointments" \
  "$(as $US 'SELECT count(*) FROM public.appointments;')" "0"

echo
echo "============================================"
printf 'PASS: %d   FAIL: %d\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
