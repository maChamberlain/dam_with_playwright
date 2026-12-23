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
  # Maven, Vitest, Playwright, TypeScript and lint failure lines, without colour codes or repeats.
  maven='^\[ERROR\] (  |Tests run:|COMPILATION|.*\.java:\[)|^Caused by:'
  node='^ FAIL |^ +× |Error:|error TS[0-9]+|^ +[0-9]+\) \[|^ +[0-9]+ (failed|passed)|^ +Tests +[0-9]'
  failures=$(sed 's/\x1b\[[0-9;]*m//g' "$log" | grep -E "$maven|$node" | awk '!seen[$0]++' | cut -c1-250 | head -n 30)
  if [ -n "$failures" ]; then
    echo "$failures"
  else
    tail -n 40 "$log"
  fi
fi
exit "$code"
