#!/usr/bin/env bash
# End-to-end check of project savings, the approval flow and generated project
# codes against a running API.
#
# Needs a FRESH database with the demo data (SEED_DEMO_DATA=true), because it moves
# the demo projects through the approval flow and expects the projects it creates
# to get this year's first codes (PRJ-<year>-001 ...). Use a throwaway database,
# never your real one, e.g.:
#   DB_NAME=PmSavingsCheck PORT=3100 SEED_DEMO_DATA=true npx nx serve api
#   bash scripts/smoke-savings.sh
#
# Exits non-zero at the first failed check and says which one failed.
set -u

BASE="${BASE:-http://localhost:3100/api}"
PASSWORD="Password@123"
YEAR="$(date +%Y)"
NEW_PROJECT='{"name":"Smoke check","status":"PLANNING","priority":"MEDIUM","startDate":"2026-01-05","endDate":"2026-03-31"}'
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

STATUS=""
BODY=""

fail() {
  echo "FAILED: $1" >&2
  [ -n "${STATUS:-}" ] && echo "  last response: HTTP $STATUS $BODY" >&2
  exit 1
}

pass() { echo "ok: $1"; }

# call METHOD PATH TOKEN [JSON] -> sets STATUS and BODY
call() {
  local method="$1" path="$2" token="$3" data="${4:-}" out
  local args=(-s -w $'\n%{http_code}' -X "$method" "$BASE$path")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$data" ] && args+=(-H 'Content-Type: application/json' -d "$data")
  out="$(curl "${args[@]}")" || fail "curl $method $path could not reach $BASE"
  STATUS="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

# js EXPR -> evaluates EXPR with the last response parsed as `b`
js() {
  B="$BODY" node -e "const b = JSON.parse(process.env.B); const r = ($1); console.log(r === undefined ? '' : r);" \
    || fail "could not read '$1' from the response"
}

expect_status() { # STATUS... , description
  local want="$1" what="$2"
  [ "$STATUS" = "$want" ] || fail "$what: expected HTTP $want"
}

expect_stage() { # expected stage, description (reads a project from BODY)
  local got
  got="$(js 'b.savings.stage')"
  [ "$got" = "$1" ] || fail "$2: expected stage $1, got '$got'"
}

login() { # email -> token
  call POST /auth/login "" "{\"email\":\"$1\",\"password\":\"$PASSWORD\"}"
  case "$STATUS" in 200 | 201) ;; *) return 0 ;; esac
  js 'b.accessToken'
}

# prj N -> this year's project code number N, e.g. PRJ-2026-004
prj() { printf 'PRJ-%s-%03d' "$YEAR" "$1"; }

# project_id CODE -> id (from the project list, never hard-coded)
project_id() {
  call GET /projects "$AARAV"
  expect_status 200 "list projects"
  js "(b.find((p) => p.code === '$1') || {}).id"
}

echo "Smoke test against $BASE"

AARAV="$(login aarav.patel@example.com)"
ANITA="$(login anita.desai@example.com)"
VIKRAM="$(login vikram.shah@example.com)"
MEERA="$(login meera.iyer@example.com)"
PRIYA="$(login priya.sharma@example.com)"
for t in "$AARAV" "$ANITA" "$VIKRAM" "$MEERA" "$PRIYA"; do
  [ -n "$t" ] || fail "login: a demo account could not sign in (is this a fresh demo database?)"
done

CRM="$(project_id CRM-01)"
MOB="$(project_id MOB-02)"
ERP="$(project_id ERP-03)"
WEB="$(project_id WEB-04)"
SEC="$(project_id SEC-05)"
for id in "$CRM" "$MOB" "$ERP" "$WEB" "$SEC"; do
  [ -n "$id" ] || fail "demo projects CRM-01..SEC-05 not all found (is this a fresh demo database?)"
done
pass "signed in and found the demo projects"

# 1. Users never receive savings ---------------------------------------------
for path in /projects "/projects/$CRM" "/projects?approvalStage=APPROVED" /dashboard; do
  call GET "$path" "$PRIYA"
  expect_status 200 "1. Priya GET $path"
  case "$BODY" in
    *'"savings"'*) fail "1. Priya's response to GET $path contains savings" ;;
  esac
done
call GET "/projects/$CRM/savings/history" "$PRIYA"
expect_status 403 "1. Priya GET savings history"
pass "1. Users get no savings data and no history (403)"

# 2. MOB-02: CEO too early, then Finance, then CEO ------------------------------
call POST "/projects/$MOB/savings/approve" "$MEERA"
expect_status 403 "2. CEO approving while waiting for Finance"
call POST "/projects/$MOB/savings/approve" "$VIKRAM"
expect_status 200 "2. Finance approves"
expect_stage WAITING_CEO "2. after Finance"
call POST "/projects/$MOB/savings/approve" "$MEERA"
expect_status 200 "2. CEO approves"
expect_stage APPROVED "2. after CEO"
pass "2. MOB-02 goes WAITING_FINANCE -> WAITING_CEO -> APPROVED, CEO refused early"

# 3. Saving the same figures or only a name keeps an approval ---------------------
call GET "/projects/$CRM" "$AARAV"
expect_status 200 "3. read CRM-01"
FIGURES="$(js 'JSON.stringify({manualHoursPerMonth: b.savings.manualHoursPerMonth, systemHoursPerMonth: b.savings.systemHoursPerMonth, costPerHour: b.savings.costPerHour, systemCostPerMonth: b.savings.systemCostPerMonth})')"
NAME="$(js 'b.name')"
call PATCH "/projects/$CRM" "$AARAV" "$FIGURES"
expect_status 200 "3. PATCH CRM-01 with its current figures"
expect_stage APPROVED "3. same figures"
call PATCH "/projects/$CRM" "$AARAV" "{\"name\":\"$NAME (renamed)\"}"
expect_status 200 "3. PATCH CRM-01 with only a new name"
expect_stage APPROVED "3. new name only"
pass "3. Same figures and a rename leave CRM-01 APPROVED"

# 4. Changing a figure restarts approval ----------------------------------------------
call PATCH "/projects/$CRM" "$AARAV" '{"costPerHour":null}'
expect_status 200 "4. PATCH CRM-01 costPerHour null"
expect_stage NOT_SENT "4. after clearing costPerHour"
call GET "/projects/$CRM/savings/history" "$AARAV"
expect_status 200 "4. CRM-01 history"
[ "$(js 'b[0].action')" = "RESTARTED" ] || fail "4. newest CRM-01 history entry should be RESTARTED, got '$(js 'b[0].action')'"
call POST "/projects/$CRM/savings/send" "$AARAV"
expect_status 400 "4. send with a missing cost per hour"
case "$BODY" in
  *"Fill in"*) ;;
  *) fail "4. send refusal should say 'Fill in…'" ;;
esac
pass "4. Clearing a figure restarts approval (RESTARTED) and a send without it gets 400"

# 5. SEC-05: wrong step refused, right step rejects with a reason ----------------------
call POST "/projects/$SEC/savings/reject" "$VIKRAM" '{"reason":"Not my step"}'
expect_status 403 "5. Finance rejecting at step 1"
call POST "/projects/$SEC/savings/reject" "$ANITA" '{"reason":"Hours look too high"}'
expect_status 200 "5. Manager rejects at step 1"
expect_stage NOT_SENT "5. after rejection"
call GET "/projects/$SEC/savings/history" "$ANITA"
expect_status 200 "5. SEC-05 history"
[ "$(js 'b[0].action + ":" + b[0].step + ":" + b[0].comment')" = "REJECTED:1:Hours look too high" ] \
  || fail "5. newest SEC-05 history entry should be REJECTED step 1 'Hours look too high'"
pass "5. SEC-05 rejected by the Manager with a reason, wrong step refused"

# 6. Race: two Finance approvals at once on ERP-03, both from a page showing step 2 ----
call POST "/projects/$ERP/savings/send" "$AARAV"
expect_status 200 "6. Aarav sends ERP-03"
call POST "/projects/$ERP/savings/approve" "$ANITA"
expect_status 200 "6. Anita approves ERP-03 at step 1"
expect_stage WAITING_FINANCE "6. ERP-03 after step 1"
for n in 1 2; do
  curl -s -w $'\n%{http_code}' -X POST "$BASE/projects/$ERP/savings/approve" \
    -H "Authorization: Bearer $VIKRAM" -H 'Content-Type: application/json' \
    -d '{"stage":"WAITING_FINANCE"}' > "$TMP/race$n" &
done
wait
OK=0
CONFLICT=0
CODES=""
for n in 1 2; do
  out="$(cat "$TMP/race$n")"
  STATUS="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
  CODES="$CODES $STATUS"
  case "$STATUS" in
    2??) OK=$((OK + 1)) ;;
    409)
      [ "$(js "b.message.startsWith('Someone else just acted on these savings')")" = true ] \
        || fail "6. race: the 409 should carry the conflict message"
      CONFLICT=$((CONFLICT + 1))
      ;;
  esac
done
[ "$OK" = 1 ] && [ "$CONFLICT" = 1 ] || fail "6. race: expected one 2xx and one 409, got$CODES"
call GET "/projects/$ERP/savings/history" "$AARAV"
expect_status 200 "6. ERP-03 history"
STEP2="$(js "b.filter((e) => e.action === 'APPROVED' && e.step === 2).length")"
[ "$STEP2" = 1 ] || fail "6. ERP-03 history should have exactly one step-2 APPROVED, found $STEP2"
pass "6. Parallel Finance approvals from the same page: one wins, one gets 409 ($CODES ), one step-2 APPROVED in history"

# 7. Deleting: only projects whose savings were never sent ----------------------------------
expect_message() { # expected message, description
  local got
  got="$(js 'b.message')"
  [ "$got" = "$1" ] || fail "$2: expected the message '$1', got '$got'"
}
call POST /projects "$AARAV" "$NEW_PROJECT"
expect_status 201 "7. create a project to delete"
[ "$(js 'b.code')" = "$(prj 1)" ] || fail "7. first new project should be $(prj 1), got '$(js 'b.code')'"
NEVER_SENT="$(js 'b.id')"
call DELETE "/projects/$NEVER_SENT" "$AARAV"
expect_status 204 "7. delete a project whose savings were never sent"
call DELETE "/projects/$CRM" "$AARAV"
expect_status 400 "7. delete CRM-01 (NOT_SENT with approval history)"
expect_message "These savings have an approval history, so the project can't be deleted. Set its status to Cancelled instead." \
  "7. CRM-01 deletion refusal"
call DELETE "/projects/$WEB" "$AARAV"
expect_status 400 "7. delete WEB-04 (APPROVED)"
expect_message "These savings are waiting for approval or approved, so the project can't be deleted. Set its status to Cancelled instead." \
  "7. WEB-04 deletion refusal"
call GET "/projects/$CRM" "$AARAV"
expect_status 200 "7. CRM-01 still exists"
[ "$(js 'b.savings.hasHistory')" = true ] || fail "7. CRM-01 should report hasHistory true"
pass "7. Never-sent project deleted (204); CRM-01 with history and APPROVED WEB-04 refused (400)"

# 8. Dashboard -------------------------------------------------------------------------------
call GET /dashboard "$MEERA"
expect_status 200 "8. dashboard as Meera"
WAITING_ME="$(js 'b.savings.waitingForMe')"
[ "${WAITING_ME:-0}" -ge 1 ] || fail "8. Meera's savings.waitingForMe should be >= 1, got '$WAITING_ME'"
call GET /dashboard "$AARAV"
expect_status 200 "8. dashboard as Aarav"
ACHIEVED="$(js 'b.savings.approvedAchieved.projects')"
EXPECTED="$(js 'b.savings.approvedExpected.projects')"
[ "$ACHIEVED" = 1 ] || fail "8. approvedAchieved.projects should be 1 (WEB-04), got '$ACHIEVED'"
[ "$EXPECTED" = 1 ] || fail "8. approvedExpected.projects should be 1 (MOB-02), got '$EXPECTED'"
pass "8. Dashboard totals and Meera's waiting-for-me count"

# 9. Generated project codes (check 7 took number 001) ---------------------------------------
create_project() { # -> sets STATUS and BODY
  call POST /projects "$AARAV" "$NEW_PROJECT"
  expect_status 201 "9. create a project without a code"
}

create_project
P1="$(js 'b.id')"
[ "$(js 'b.code')" = "$(prj 2)" ] || fail "9. next new project should be $(prj 2), got '$(js 'b.code')'"
create_project
P2="$(js 'b.id')"
[ "$(js 'b.code')" = "$(prj 3)" ] || fail "9. next new project should be $(prj 3), got '$(js 'b.code')'"

call PATCH "/projects/$P1" "$AARAV" '{"code":"MY-CODE"}'
expect_status 400 "9. PATCH a project with a code"
call POST /projects "$AARAV" '{"code":"MY-CODE","name":"Typed code","status":"PLANNING","priority":"MEDIUM","startDate":"2026-01-05","endDate":"2026-03-31"}'
expect_status 400 "9. POST a project with a code"
call GET "/projects/$P1" "$AARAV"
expect_status 200 "9. read $(prj 2)"
[ "$(js 'b.code')" = "$(prj 2)" ] || fail "9. $(prj 2)'s code changed to '$(js 'b.code')'"

call DELETE "/projects/$P2" "$AARAV"
expect_status 204 "9. delete $(prj 3)"
create_project
[ "$(js 'b.code')" = "$(prj 4)" ] || fail "9. after deleting $(prj 3) the next code should be $(prj 4), got '$(js 'b.code')'"

for n in 1 2; do
  curl -s -w $'\n%{http_code}' -X POST "$BASE/projects" \
    -H "Authorization: Bearer $AARAV" -H 'Content-Type: application/json' \
    -d "$NEW_PROJECT" > "$TMP/create$n" &
done
wait
CODES=""
for n in 1 2; do
  out="$(cat "$TMP/create$n")"
  STATUS="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
  expect_status 201 "9. parallel create $n"
  CODES="$CODES $(js 'b.code')"
done
case "$CODES" in
  " $(prj 5) $(prj 6)" | " $(prj 6) $(prj 5)") ;;
  *) fail "9. parallel creates should get $(prj 5) and $(prj 6), got$CODES" ;;
esac
pass "9. Codes $(prj 2)/$(prj 3) generated, code refused (400), $(prj 3) not reused ($(prj 4)), parallel creates got$CODES"

# 10. Departments and brands (own names, so the demo data doesn't matter) -----------------------
call GET /departments "$PRIYA"
expect_status 200 "10. Priya GET /departments"
call GET /brands "$PRIYA"
expect_status 200 "10. Priya GET /brands"
call POST /departments "$PRIYA" '{"name":"Nope"}'
expect_status 403 "10. Priya POST /departments"
call GET /projects "$PRIYA"
expect_status 200 "10. Priya GET /projects"
[ "$(js 'b.length > 0 && b.every((p) => "department" in p && !("savings" in p))')" = true ] \
  || fail "10. Priya's projects should each have a department key and no savings"

call POST /departments "$AARAV" '{"name":"QA Dept"}'
expect_status 201 "10. create department QA Dept"
QA="$(js 'b.id')"
call POST /departments "$AARAV" '{"name":"qa dept"}'
expect_status 400 "10. create department 'qa dept' (duplicate)"
expect_message 'A department named "qa dept" already exists.' "10. duplicate department"
call POST /brands "$AARAV" '{"name":"Brand A"}'
expect_status 201 "10. create brand A"
BRAND_A="$(js 'b.id')"
call POST /brands "$AARAV" '{"name":"Brand B"}'
expect_status 201 "10. create brand B"
BRAND_B="$(js 'b.id')"

call POST /projects "$AARAV" "{\"name\":\"Smoke DB\",\"status\":\"PLANNING\",\"priority\":\"MEDIUM\",\"startDate\":\"2026-01-05\",\"endDate\":\"2026-03-31\",\"departmentId\":$QA,\"brandIds\":[$BRAND_A,$BRAND_B]}"
expect_status 201 "10. create project Smoke DB"
SMOKE_DB="$(js 'b.id')"
[ "$(js 'JSON.stringify(b.brands.map((x) => x.name))')" = '["Brand A","Brand B"]' ] \
  || fail "10. Smoke DB brands should be Brand A and Brand B"

call GET "/projects?brandId=$BRAND_A" "$AARAV"
expect_status 200 "10. filter by brand A"
[ "$(js "JSON.stringify((b.find((p) => p.name === 'Smoke DB') || {brands: []}).brands.map((x) => x.name))")" = '["Brand A","Brand B"]' ] \
  || fail "10. ?brandId should list Smoke DB with both of its brands"
call GET "/projects?departmentId=$QA" "$AARAV"
expect_status 200 "10. filter by department"
[ "$(js "b.some((p) => p.name === 'Smoke DB')")" = true ] || fail "10. ?departmentId should list Smoke DB"
call GET "/projects?search=Brand%20B" "$AARAV"
expect_status 200 "10. search by brand name"
[ "$(js "b.some((p) => p.name === 'Smoke DB')")" = true ] || fail "10. ?search=Brand B should list Smoke DB"

call DELETE "/brands/$BRAND_A" "$AARAV"
expect_status 400 "10. delete brand A while in use"
expect_message "This brand is used by 1 project(s). Remove it from those projects first." "10. brand in use"
call DELETE "/projects/$SMOKE_DB" "$AARAV"
expect_status 204 "10. delete Smoke DB"
call DELETE "/brands/$BRAND_A" "$AARAV"
expect_status 204 "10. delete brand A after its project is gone"
call DELETE "/brands/$BRAND_B" "$AARAV"
expect_status 204 "10. delete brand B"
call DELETE "/departments/$QA" "$AARAV"
expect_status 204 "10. delete department QA Dept"

call POST /projects "$AARAV" '{"name":"Smoke client","client":"x","status":"PLANNING","priority":"MEDIUM","startDate":"2026-01-05","endDate":"2026-03-31"}'
expect_status 400 "10. POST a project with a client"
call POST /projects "$AARAV" '{"name":"Smoke brand","brandIds":[999999],"status":"PLANNING","priority":"MEDIUM","startDate":"2026-01-05","endDate":"2026-03-31"}'
expect_status 400 "10. POST a project with an unknown brand"
expect_message "Brand #999999 does not exist." "10. unknown brand"

call GET /dashboard "$AARAV"
expect_status 200 "10. dashboard as Aarav"
[ "$(js "['Adidas', 'Target', 'Under Armour'].every((n) => b.savings.byBrand.some((r) => r.name === n))")" = true ] \
  || fail "10. savings.byBrand should have Adidas, Target and Under Armour rows"
[ "$(js "b.savings.byDepartment.some((r) => r.name === 'Finance')")" = true ] \
  || fail "10. savings.byDepartment should have a Finance row"
pass "10. Departments and brands: lists, duplicates, filters, delete rule, bad input, dashboard totals"

echo "All savings checks passed"
