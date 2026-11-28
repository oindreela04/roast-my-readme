#!/usr/bin/env bash
# Sets up the Roast My README experiment in Flagsmith with the Flagsmith CLI (v2+),
# following https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent
#
#   flagsmith login                                   # once, opens your browser
#   flagsmith init --create-project "Roast My README" # or `flagsmith init` to pick one
#   flagsmith environment list                        # copy a client-side key
#
#   ./scripts/setup-flagsmith.sh setup   <env-key>   # flag + metrics + experiment (not started)
#   ./scripts/setup-flagsmith.sh start   <env-key>   # start it (locks the flag); do this once the app is live
#   ./scripts/setup-flagsmith.sh results <env-key>   # refresh + print results (refresh allowed every 5 min)
#
# Run `setup` once per environment (e.g. Production for real visitors, Staging for
# the simulator). Stops on the first error and shows it, rather than guessing.

set -euo pipefail

CMD="${1:-}"; ENV="${2:-}"
FLAG="result_tone"
VARIANT_VALUE="roast_first"
EXPERIMENT_NAME="Roast vs checklist tone"
HYPOTHESIS="If we open the report with a playful roast instead of a neutral checklist, the share of visitors who copy at least one fix will rise by at least 15%, because humour holds attention long enough for people to reach the fixes, without lowering how helpful people rate the report."
DASHBOARD="${FLAGSMITH_DASHBOARD:-https://app.flagsmith.com}"

die() { echo "✖ $*" >&2; exit 1; }
say() { echo "→ $*"; }
[[ -n "$CMD" && -n "$ENV" ]] || die "usage: $0 setup|start|results <client-side environment key>"
command -v flagsmith >/dev/null || die "Flagsmith CLI not found. Install: curl -fsSL https://get.flagsmith.com | sh  (or: npm i -g @flagsmith/cli)"
ver="$(flagsmith --version | grep -oE 'v[0-9]+' | tr -d v)"
[[ "${ver:-0}" -ge 2 ]] || die "Flagsmith CLI v2+ required (found: $(flagsmith --version))"

# The CLI can print "Error: ..." yet still exit 0, so treat any error output as a failure.
fs() {
  local err out; err="$(mktemp)"
  if ! out="$(flagsmith -e "$ENV" "$@" 2>"$err")" || grep -qiE '^(error|✖)' "$err"; then
    cat "$err" >&2; rm -f "$err"; die "flagsmith $* failed (error above)"
  fi
  rm -f "$err"; printf '%s\n' "$out"
}
api() { fs api "$@"; }
num() { [[ "$2" =~ ^[0-9]+$ ]] || die "Expected a numeric $1, got '$2'"; }

flagsmith auth status >/dev/null 2>&1 || die "Not logged in. Run: flagsmith login"
project_id="$(api "api/v1/environments/$ENV/" --jq '.project')"
num "project id for environment $ENV" "$project_id"

experiment_id() {
  api "api/v1/environments/$ENV/experiments/" --jq "(.results? // .)[] | select(.name == \"$EXPERIMENT_NAME\") | .id" | head -1
}

case "$CMD" in
setup)
  say "Environment $ENV (project $project_id)"

  # 1. Warehouse
  n="$(api "api/v1/environments/$ENV/warehouse-connections/" --jq '(.results? // .) | length')"
  [[ "$n" != "0" ]] || die "No warehouse connected for this environment. Connect one first: https://docs.flagsmith.com/experimentation/connect-a-warehouse (Experiments page → connect the Flagsmith managed warehouse)."
  say "Warehouse connected ✓"

  # 2. Multivariate flag with a KEYED variation (unkeyed variations record no exposures).
  #    Control is the flag's own value, "control"; the app treats any non-"roast_first" value as the checklist tone.
  if (fs feature get "$FLAG" --json) >/dev/null 2>&1; then
    say "Flag $FLAG exists"
  else
    fs feature create "$FLAG" --value control --enabled --description "Report tone: control = checklist first, roast_first = roast first"
    say "Created flag $FLAG"
  fi
  if [[ -z "$(fs feature get "$FLAG" --jq "(.variants // .multivariate_options // [])[] | select(.key == \"$VARIANT_VALUE\") | .id")" ]]; then
    fs feature variant add "$FLAG" --value "$VARIANT_VALUE" --key "$VARIANT_VALUE" --weight 0
    say "Added variation $VARIANT_VALUE (key $VARIANT_VALUE)"
  fi
  feature_id="$(fs feature get "$FLAG" --jq '.id')"
  variant_id="$(fs feature get "$FLAG" --jq "(.variants // .multivariate_options // [])[] | select(.key == \"$VARIANT_VALUE\") | .id")"
  if ! [[ "$feature_id" =~ ^[0-9]+$ && "$variant_id" =~ ^[0-9]+$ ]]; then fs feature get "$FLAG" --json; die "Couldn't read the flag/variation ids (flag shown above)."; fi
  say "Flag id $feature_id, variation id $variant_id ✓"

  # 3. Metrics (event names must match what src/experiment.js sends)
  metric() { # name aggregation event
    local id
    id="$(api "api/v1/environments/$ENV/experiment-metrics/" --jq "(.results? // .)[] | select(.name == \"$1\") | .id" | head -1)"
    if [[ -z "$id" ]]; then
      id="$(printf '{"name":"%s","aggregation":"%s","direction":"up","definition":{"version":1,"event":"%s"}}' "$1" "$2" "$3" \
        | api "api/v1/environments/$ENV/experiment-metrics/" -X POST --input - --jq '.id')"
      say "Created metric \"$1\" ($2 of $3) → id $id" >&2
    fi
    num "metric id for $1" "$id"
    echo "$id"
  }
  m_fix="$(metric 'Fix adoption' occurrence fix_copied)"
  m_share="$(metric 'Shares' occurrence report_shared)"
  m_again="$(metric 'Repeat use' count repo_analyzed)"
  m_rate="$(metric 'Helpfulness' mean report_rated)"

  # 4. Experiment (not started). 100% rollout; the variation gets 50%, control the rest.
  if [[ -n "$(experiment_id)" ]]; then
    say "Experiment already exists (id $(experiment_id))"
  else
    body() { # guardrail direction (empty = no guardrail)
      local guard=""
      [[ -n "$1" ]] && guard=", {\"metric\": $m_rate, \"expected_direction\": \"$1\"}"
      cat <<JSON
{"feature": $feature_id, "name": "$EXPERIMENT_NAME", "hypothesis": "$HYPOTHESIS",
 "metrics": [
   {"metric": $m_fix,   "expected_direction": "increase"},
   {"metric": $m_share, "expected_direction": "increase"},
   {"metric": $m_again, "expected_direction": "increase"}$guard
 ],
 "experiment_rollout": {"enabled": true, "rollout_percentage": 100,
   "feature_state_value": {"type": "string", "value": "control"},
   "multivariate_feature_state_values": [{"multivariate_feature_option": $variant_id, "percentage_allocation": 50}]}}
JSON
    }
    exp=""
    # Guardrail = "must not decrease". Try the likely API spellings; the first one accepted wins.
    for dir in not_decrease not-decrease; do
      if exp="$(body "$dir" | api "api/v1/environments/$ENV/experiments/" -X POST --input - --jq '.id' 2>/tmp/fs-exp-err)" && [[ "$exp" =~ ^[0-9]+$ ]]; then
        say "Created experiment $exp with Helpfulness as a not-decrease guardrail"; break
      fi
      exp=""
    done
    if [[ -z "$exp" ]]; then
      cat /tmp/fs-exp-err >&2
      say "API rejected the guardrail direction (above). Creating without it; add 'Helpfulness' as a guardrail (should not decrease) in the dashboard."
      exp="$(body "" | api "api/v1/environments/$ENV/experiments/" -X POST --input - --jq '.id')"
      num "experiment id" "$exp"
      say "Created experiment $exp"
    fi
    say "Note: the primary metric is the first one listed (Fix adoption). Check it's marked Primary in the dashboard."
  fi
  echo
  echo "✓ Set up. Next: deploy the app with VITE_FLAGSMITH_ENV_KEY=$ENV, then: $0 start $ENV"
  echo "  $DASHBOARD/project/$project_id/environment/$ENV/experiments/$(experiment_id)"
  ;;

start)
  id="$(experiment_id)"; [[ -n "$id" ]] || die "No experiment named \"$EXPERIMENT_NAME\". Run setup first."
  api "api/v1/environments/$ENV/experiments/$id/start/" -X POST >/dev/null
  status="$(api "api/v1/environments/$ENV/experiments/$id/" --jq '.status')"
  say "Experiment $id status: $status"
  [[ "$status" == "running" ]] || die "Expected status 'running'."
  echo "  $DASHBOARD/project/$project_id/environment/$ENV/experiments/$id"
  ;;

results)
  id="$(experiment_id)"; [[ -n "$id" ]] || die "No experiment found. Run setup first."
  (api "api/v1/environments/$ENV/experiments/$id/results/refresh/" -X POST) >/dev/null 2>&1 \
    && say "Refresh requested (allowed once every 5 minutes; results update within about a minute)" \
    || say "Refresh not accepted right now (rate-limited to once per 5 min); showing latest results"
  api "api/v1/environments/$ENV/experiments/$id/results/" --json
  echo "  $DASHBOARD/project/$project_id/environment/$ENV/experiments/$id"
  ;;

*) die "unknown command: $CMD (use setup | start | results)";;
esac
