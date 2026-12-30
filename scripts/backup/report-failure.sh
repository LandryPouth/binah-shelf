#!/usr/bin/env bash
# Open the issue of a failed backup workflow, or add to the one already open (story 13-04). The
# repository is public: the issue holds the run's address only.
#
# Variables: GH_TOKEN, GH_REPO, ISSUE_TITLE, RUN_URL.
set -euo pipefail

body="The run failed: ${RUN_URL}
See docs/ops/backups.md. Close this issue once a run succeeds."

# Only the workflow's own issues: anyone may open one with the same title on a public repository.
# Filtered here on the author: `gh issue list --app github-actions` finds none of them.
number=$(gh issue list --state open --limit 500 --json number,title,author \
  --jq "map(select(.author.login == \"app/github-actions\" and .title == \"${ISSUE_TITLE}\")) | .[0].number // empty")
if [ -n "$number" ]; then
  gh issue comment "$number" --body "$body"
else
  gh issue create --title "$ISSUE_TITLE" --body "$body"
fi
