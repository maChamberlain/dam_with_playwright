#!/usr/bin/env bash
# Usage: run-quiet.sh <name> <command...>
# Full output goes to _temporary/logs/<name>.log; only failures reach the screen.
name="$1"; shift
dir="$(cd "$(dirname "$0")/.." && pwd)/_temporary/logs"
mkdir -p "$dir"
log="$dir/$name.log"
"$@" >"$log" 2>&1
code=$?
if [ "$code" -eq 0 ]; then
  echo "PASS $name (log: _temporary/logs/$name.log)"
else
  echo "FAIL $name, exit $code (log: _temporary/logs/$name.log)"
  tail -n 40 "$log"
fi
exit "$code"
