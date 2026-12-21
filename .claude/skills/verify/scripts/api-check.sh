#!/usr/bin/env bash
# Exercises the API through the frontend proxy on :3000 with a fake login.
# Usage: api-check.sh <cookie.json from login.js>
set -u
CK="connect.sid=$(node -e 'console.log(require(process.argv[1]).value)' "$1")"; B=localhost:3000
T=$(TZ=America/Los_Angeles date +%F); d(){ TZ=America/Los_Angeles date -d "+$1 day" +%F; }
r(){ m=$1; p=$2; shift 2; out=$(curl -s -o /tmp/r.body -w '%{http_code}' -X "$m" -b "$CK" -H 'Content-Type: application/json' "$@" "$B$p"); echo "[$out] $m $p :: $(head -c 300 /tmp/r.body)"; }
r GET /api/health
r POST /api/ingredient -d "{\"name\":\"Kimchi\",\"date_start\":\"$T\",\"date_expire\":\"$(d 9)\",\"quantity\":1,\"fridge_bool\":true}"
r POST /api/ingredient/import -d "{\"ingredients\":[{\"name\":\"Oat milk\",\"date_start\":\"$T\",\"date_expire\":\"$(d 5)\",\"quantity\":1,\"fridge_bool\":true}]}"
r POST /api/ingredient -d '{"name":""}'                      # expect 422
r POST /api/ingredient --data-raw '{bad json'                # expect 400 Invalid JSON
r POST /api/shopping -d '{"name":"Eggs","quantity":12}'
r POST /api/shopping/bulk -d '{"items":[{"name":"Rice"},{"name":"Eggs"}]}'
r PATCH /api/me/settings -d '{"celiac_mode":true}'
r POST /api/gluten/classify-kitchen -d "{\"local_date\":\"$T\"}"   # Gemini (gluten)
r POST /api/receipts/parse -d "{\"local_date\":\"$T\",\"lines\":[\"WHL MILK 1GAL 3.99\",\"SRDGH BREAD 4.49\",\"VISA ****1234\"]}"  # Gemini (receipt); VISA line must be dropped
r POST /api/recipes/suggest -d "{\"dish\":\"\",\"ingredients\":[\"kimchi\"],\"local_date\":\"$T\"}"  # OpenAI web search + Gemini extract
r POST /api/meals -d "{\"date\":\"$(d 12)\",\"local_date\":\"$T\",\"recipe\":{\"provider\":\"ai\",\"title\":\"Kimchi rice\",\"ingredients\":[{\"name\":\"kimchi\",\"amount\":\"1 cup\"},{\"name\":\"rice\",\"amount\":\"1 cup\"}],\"steps\":[\"Fry.\"]}}"
r GET "/api/meals/needs?local_date=$T"                       # kimchi expires_before, rice missing
echo "unauthenticated /api/ingredient: $(curl -s -o /dev/null -w '%{http_code}' $B/api/ingredient) (expect 401)"
echo "--- logout behind HTTPS proxy (expect Secure; HttpOnly; SameSite=Lax)"; curl -s -i -H 'X-Forwarded-Proto: https' -b "$CK" localhost:8080/auth/logout | grep -iE '^(HTTP|set-cookie)'
echo "--- calls the mock received"; curl -s localhost:9099/_log
