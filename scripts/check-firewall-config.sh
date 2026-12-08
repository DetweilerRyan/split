#!/bin/sh
# Checks Vercel's answer to the Firewall workflow's PUT or GET against the firewall file. Every
# setting in the file must be live as written, and every live rule valid and active. Settings the
# file leaves out, and fields Vercel adds, such as a rule's id, are ignored. Arrays match in order,
# except the value list of an `inc` or `ninc` condition, a set Vercel may answer in another order.
#
# Usage: sh scripts/check-firewall-config.sh <firewall file> <Vercel's response to the PUT or GET>
set -eu

file=${1:?Name the firewall file, such as vercel/firewall.json}
applied=${2:?Name the file holding the response Vercel gave to the PUT or the GET}

problems=$(jq -n --raw-output --slurpfile file "$file" --slurpfile applied "$applied" '
  # Whether every field of this value is in $live with the same value; arrays match in order.
  def within($live):
    if type == "object" then ($live | type) == "object"
      and (to_entries | all(.value as $v | $live[.key] as $l | $v | within($l)))
    elif type == "array" then ($live | type) == "array" and length == ($live | length)
      and ([., $live] | transpose | all(.[1] as $l | .[0] | within($l)))
    else . == $live end;
  # The value with each `inc` and `ninc` list sorted, so those lists match in any order.
  def sets: walk(if type == "object" and (.op == "inc" or .op == "ninc")
    and (.value | type) == "array" then .value |= sort else . end);
  $applied[0].active as $live
  | (if ($file[0] | sets | within($live | sets)) then empty else "The live configuration differs from the file." end),
    ($live.rules[]? | select(.valid != true or .active != true)
      | "Rule \(.name | tojson) is not in force: valid \(.valid), active \(.active), \(.validationErrors | tojson)")
')

if [ -n "$problems" ]; then
  echo "$problems"
  echo 'The live configuration:'
  jq '.active' "$applied"
  exit 1
fi
jq '.active | {firewallEnabled, rules}' "$applied"
