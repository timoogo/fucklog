#!/usr/bin/env bash
# Detects, after the fact, changes that reached main without going through a
# squash-merged pull request. It does NOT prevent them: GitHub Free offers no
# server-side protection for this private repository.
# Inputs: GITHUB_REPOSITORY, GITHUB_SHA, PUSH_BEFORE (sha before the push),
# PUSH_FORCED ("true" for a force push), GH_TOKEN.
set -euo pipefail

: "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}" "${PUSH_BEFORE:?}" "${PUSH_FORCED:?}"
zero="0000000000000000000000000000000000000000"

if [ "$PUSH_FORCED" = "true" ]; then
  echo "::error::Force push to main detected (now at $GITHUB_SHA)."
  exit 1
fi

if [ "$PUSH_BEFORE" = "$zero" ]; then
  commits="$GITHUB_SHA"
else
  commits="$(git rev-list "$PUSH_BEFORE..$GITHUB_SHA")"
fi

direct=0
for sha in $commits; do
  merged="$(gh api "repos/$GITHUB_REPOSITORY/commits/$sha/pulls" \
    --jq "[.[] | select(.merged_at != null and .merge_commit_sha == \"$sha\")] | length")"
  if [ "$merged" -eq 0 ]; then
    echo "::error::Direct push to main detected: $sha is not the squash commit of a merged pull request."
    direct=1
  fi
done

if [ "$direct" -ne 0 ]; then
  exit 1
fi
echo "Every commit pushed to main comes from a merged pull request."
