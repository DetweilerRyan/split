#!/bin/sh
# Writes the body of the Firewall workflow's PATCH to stdout: a `rules.update` that turns the first
# live rate limit rule into the firewall file's first one, in place, under the live rule's id. The
# rule goes as the file has it, less any id, which the update's value can't hold. Writes nothing
# when the file or the answer has no rate limit rule, such as an empty answer or a 404's error, so
# the PUT applies the file instead. Fails, writing nothing, unless the file holds one object and
# the answer is empty or holds one object, so a run stops before the PATCH when it can't read
# either.
#
# Usage: sh scripts/firewall-patch.sh <firewall file> <Vercel's answer to the GET>
set -eu

file=${1:?Name the firewall file, such as vercel/firewall.json}
live=${2:?Name the file holding the response Vercel gave to the GET}

jq -n --slurpfile file "$file" --slurpfile live "$live" '
  def limits:
    if type == "array" then map(select(.action.mitigate.action == "rate_limit")) else [] end;
  if ($file | length) != 1 or ($file[0] | type) != "object" then
    error("\($ARGS.positional[0]) must hold one JSON object")
  else . end
  | if ($live | length) > 1 or (($live | length) == 1 and ($live[0] | type) != "object") then
    error("\($ARGS.positional[1]) must be empty or hold one JSON object")
  else . end
  | ($live[0].active.rules | limits | .[0].id) as $id
  | ($file[0].rules | limits | .[0]) as $rule
  | if $id == null or $rule == null then empty
    else {action: "rules.update", id: $id, value: ($rule | del(.id))} end
' --args "$file" "$live"
