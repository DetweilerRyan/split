#!/bin/sh
# Writes the body of the Firewall workflow's PUT to stdout: the firewall file, with each rule given
# the id of the live rule it replaces, so Vercel needn't count it as a new rule beside that one.
# A rule replaces the live rule with the same action at the same place among rules with that
# action, such as the first rate limit rule. A rule with an id of its own, or with no live rule to
# replace, is sent as the file has it. An empty answer, or an object with no rules, such as a 404's
# error, has none to replace. Fails, writing nothing, unless the file holds one object and the
# answer is empty or holds one object, so a run stops before the PUT when it can't read either.
#
# Usage: sh scripts/firewall-request.sh <firewall file> <Vercel's answer to the GET>
set -eu

file=${1:?Name the firewall file, such as vercel/firewall.json}
live=${2:?Name the file holding the response Vercel gave to the GET}

jq -n --slurpfile file "$file" --slurpfile live "$live" '
  def kind: .action.mitigate.action;
  if ($file | length) != 1 or ($file[0] | type) != "object" then
    error("\($ARGS.positional[0]) must hold one JSON object")
  else . end
  | if ($live | length) > 1 or (($live | length) == 1 and ($live[0] | type) != "object") then
    error("\($ARGS.positional[1]) must be empty or hold one JSON object")
  else . end
  | ($live[0].active.rules | if type == "array" then . else [] end) as $liveRules
  | $file[0]
  | if (.rules | type) != "array" then . else
      .rules as $rules
      | .rules = [range(0; $rules | length) as $i | $rules[$i]
        | kind as $kind
        | ([$rules[:$i][] | select(kind == $kind)] | length) as $place
        | ([$liveRules[] | select(kind == $kind)][$place].id) as $id
        | if has("id") or $id == null then . else . + {id: $id} end]
    end
' --args "$file" "$live"
