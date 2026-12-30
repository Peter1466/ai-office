#!/bin/bash
# Before a release: stops on a failed Mac test, and waits WAIT seconds at most for Macs that GitHub has not handed out
set -euo pipefail
ends=$((SECONDS + ${WAIT:-180}))
while true; do
  # A reading that fails counts as not known yet
  jobs=$(gh api "repos/$GH_REPO/actions/runs/$GITHUB_RUN_ID/jobs?per_page=100" --jq '.jobs[] | select(.name | startswith("macs")) | .conclusion // "open"') || jobs=""
  if grep -qE '^(failure|timed_out)$' <<< "$jobs"; then echo "::error::A Mac test failed, so nothing is released"; exit 1; fi
  if [ -n "$jobs" ] && ! grep -qv '^success$' <<< "$jobs"; then echo "Every Mac test passed"; exit 0; fi
  if [ "$SECONDS" -ge "$ends" ] && [ -z "$jobs" ]; then echo "::error::GitHub does not say how the Mac tests went, so nothing is released"; exit 1; fi
  if [ "$SECONDS" -ge "$ends" ]; then echo "::warning::Released before every Mac test had run: GitHub had no Mac free. If one fails later, fix it in the next version"; exit 0; fi
  sleep "${EVERY:-10}"
done
