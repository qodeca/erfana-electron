#!/bin/bash
# Self-test for the G1 summary parser (g1_summary in build/lib/common.sh, G1-Summary in build/build-windows.ps1).
#   bash build/tests/run.sh       – exits non-zero on the first mismatch; the PowerShell half runs only if pwsh is installed
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/common.sh"
fails=0
check() { # check <what> <got> <want>
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got [$2], want [$3]"; fails=$((fails + 1)); fi
}
want_names=$'spec/chromium.spec.ts > navigator.usb > supports device.forget()\nspec/chromium.spec.ts > font fallback > should use Helvetica for sans-serif on Mac, and Arial on Windows and Linux'

# A failing run: counts from the "Tests" summary line, names from the FAIL lines (with and without |project|,
# colour codes stripped, each once).
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
sed $'s/^ FAIL  |parallel|/ \x1b[31mFAIL\x1b[39m  |parallel|/' "$HERE/g1-vitest-fail.log" > "$tmp"
g1_summary "$tmp"
check "sh fail: failed count" "$G1_FAILED" 2
check "sh fail: passed count" "$G1_PASSED" 497
check "sh fail: names" "$G1_NAMES" "$want_names"
# Without FAIL lines the × lines name the failures.
grep -v 'FAIL' "$HERE/g1-vitest-fail.log" > "$tmp"
g1_summary "$tmp"
check "sh ×-only: names" "$G1_NAMES" $'navigator.usb > supports device.forget()\nfont fallback > should use Helvetica for sans-serif on Mac, and Arial on Windows and Linux'
g1_summary "$HERE/g1-vitest-pass.log"
check "sh pass: failed count" "$G1_FAILED" 0
check "sh pass: passed count" "$G1_PASSED" 208
check "sh pass: names" "$G1_NAMES" ""
# No summary line (a crash): unknown counts, which step_test treats as FAIL.
printf 'RUN  v3.2.4\nSegmentation fault\n' > "$tmp"
g1_summary "$tmp"
check "sh no summary: failed count" "$G1_FAILED" "?"

if command -v pwsh >/dev/null; then
  # Only the G1-Summary function is loaded from the script (by its syntax tree); the script itself is not run.
  got="$(G1_PS1="$HERE/../build-windows.ps1" G1_FAIL="$HERE/g1-vitest-fail.log" G1_PASS="$HERE/g1-vitest-pass.log" \
    pwsh -NoProfile -NonInteractive -Command '
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($env:G1_PS1, [ref]$null, [ref]$null)
    $fn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq "G1-Summary" }, $true)
    . ([scriptblock]::Create($fn.Extent.Text))
    foreach ($f in $env:G1_FAIL, $env:G1_PASS) { $r = G1-Summary (Get-Content $f); "$($r.Failed)|$($r.Passed)|$($r.Names -join ";")" }
  ')"
  check "ps1 fail+pass" "$got" "2|497|${want_names//$'\n'/;}"$'\n'"0|208|"
else
  echo "skip ps1 (pwsh not installed)"
fi

[ "$fails" -eq 0 ] && echo "g1 parser self-test: PASS" || { echo "g1 parser self-test: $fails FAILED"; exit 1; }
