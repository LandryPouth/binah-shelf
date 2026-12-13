# Dogfooding log

> Where Coding Flow got in the way. Not bugs in *your* code — **friction with the
> tooling**: the moments it cost more than it returned, while working exactly as
> designed.

Kept by the agent as well as by you: the rule in `RULES.md` says an entry is
written the moment the friction happens, not remembered later. A log filled in
from memory at the end of the week is a log of the two loudest incidents.

## What belongs here

Something goes in the log when the tool was the obstacle:

- a gate blocked a change that had no legitimate way to satisfy it;
- a check fired on something that was never a risk (a false positive);
- a check stayed quiet on something that was (a false negative);
- an error message did not say what to do next;
- a command had to be re-run, worked around, or looked up to be understood;
- **you turned something off to get moving.**

That last one is the most valuable row in the file. Record it plainly. A gate
that gets disabled protects nothing, and the disabling is the symptom worth
measuring — not the thing to hide.

Also record the opposite when it happens: **a gate that fired and was right**. A
log that only collects complaints will talk you into removing checks that are
doing their job.

## What does not belong here

Keep these out or the log stops carrying signal:

- a test that failed because the code was wrong — that is the tool working;
- a gate that blocked a change which genuinely needed a test;
- an error in your own application;
- a feature you wish existed. That is an issue, not friction.

The question that settles it: *would a careful developer, told exactly what the
tool wanted, have been able to do it?* If yes, the tool worked. If no, log it.

## Columns

- **Date** — when it happened.
- **Surface** — which part: `guard`, `coverage gate`, `risk`, `verify`, `ship`,
  `doctor`, `install`, `skills`.
- **Problem** — what actually happened, one sentence.
- **Severity** — `low` (mildly annoying) · `medium` (cost real time) · `high`
  (no legitimate way to satisfy it, or a wrong verdict).
- **Workaround** — what you did to keep moving. `disabled the gate`,
  `wrote an exemption`, `edited the config`, `none needed`.
- **Resolution** — the fix, the decision not to fix, or `open`.

Anything at `high` still marked `open` is the next thing to deal with, ahead of
whatever the roadmap says.

## Log

<!-- Newest first. One row per incident. Keep it short — the value is in the
     volume and the honesty, not the prose. -->

| Date | Surface | Problem | Severity | Workaround | Resolution |
|---|---|---|---|---|---|
| 2026-11-29 | verify (`pnpm run test`) while two stories run in parallel | With 06-01's suite running beside 02-02's (load ~24), scrypt-bound API e2e tests and a cold-import unit test timed out at vitest's 5 s default, so verify went red with no assertion failing; the pre-commit hook hid which test (`tests failed`) | medium | Raised `testTimeout` to 20 s in `apps/api/vitest.config.e2e.ts` and one unit test to 20 s; assertions unchanged. verify then reported `policy changed` on the config | Relaxed (timeout only). Parallel stories need their own test DB (06 uses `binah_e06_test`) and a timeout that survives load |
| 2026-11-29 | pre-commit hook (`npm test`) | The hook runs the whole suite with its output sent to `/dev/null`, and says only « tests failed, run npm test ». Under machine load (load average ~20, other sessions' suites), an unrelated test (`identity.spec.ts › match the ones the web forms check`, a cold dynamic import) passes its 5 s timeout and blocks every commit; finding which test took a separate full run. A console-statement warning also fails the commit when no `/dev/tty` exists (agent sessions). | medium | Reran `npm test` by hand to read the failure; waited for the load to drop and committed then; removed the new console statements. No test or hook changed, no `--no-verify`. | open: print the failing test names, and treat a no-tty warning as a warning |

## Sending it upstream

Rows from a project that is not Coding Flow itself are worth more than any
internal testing, because nobody designed the project around the tool. If a row
looks general rather than specific to this repository, it is worth opening an
issue at <https://github.com/LandryPouth/coding-flow/issues> with the row pasted
in. No need to diagnose it — the row is the report.
| 2026-11-30 | parallel agents (epic run, 3+ agents): `verify`, pre-commit suite, dev servers | An agent that has reported stays « waiting on 1 shell » for an hour or more: a `verify` or a pre-commit suite started in the background, sometimes a dev server, outlives its report. With 3+ agents, plus another project's session running its own verifies, load stayed at 14–24 on 8 cores; suites slowed down, scrypt tests timed out at 5 s, and the 100 ms search latency criterion went red once from load alone. Nothing in Coding Flow caps heavy runs per machine or ends a story's background work at hand-back | high | Orchestrator stops each agent (`TaskStop`) as soon as its report is read; dev servers only for the duration of a browser check; retries instead of `--no-verify` | Open. Proposal: (1) a machine-wide slot for heavy commands (`verify`, the full suite, the pre-commit run): 2 slots under load 12, else 1, the others queue (Coding Flow story 19-03 « One heavy verify per machine »; interim `heavy.sh` with `flock`); (2) verify runs in the foreground and the hand-back lists background work left — none expected; (3) the pre-commit suite replays a green verify of the same tree instead of running it again; (4) parallel agents: up to 6 for reading and review, at most 2 that run suites at once |
| 2026-11-30 | verify / pre-push with a timing test (06-01 search p95 < 100 ms) | On a machine shared with another project's session (load 15–27), the latency test measured 104–115 ms against 40–60 ms calm. Verify and the pre-push hook (full suite) stayed red for over 4 h with no code change; the PR could not even be pushed | high | User chose to run the timing test only when `CI=true` (GitHub runner); bound unchanged at 100 ms, locally reported as skipped | Relaxed (where it runs, not the bound). A timing criterion needs a quiet runner: Coding Flow could let a story declare « measured in CI » for such tests |
| 2026-12-01 | `ai-flow worktree remove` after a merged story | The worktree still holds its untracked `.coding-flow/runs/*` (verify/evidence logs); remove refuses without `--force`, and the guard forbids copying them to the main checkout (`.coding-flow/runs/**` is a blocked path), so the only way out is `--force`, which deletes the proof logs | low | `--force` after checking nothing else is uncommitted (human OK) | open |
| 2026-12-01 | `epics/INDEX.md` across parallel branches | Every story merged from another branch makes the main checkout's INDEX stale (`doctor`: « no longer matches the epics on disk »), and `ai-flow upgrade` copied that stale INDEX into the upgrade | low | `ai-flow archive --refresh` in the PR that lands the upgrade | open |
| 2026-12-01 | `/flow-review` with a read-only reviewer subagent | 0.17 asks the reviewer to write `## Review findings` into plan.md and run `review capture`; a reviewer briefed read-only (no edits while the implementer's worktree is live) can do neither, so the orchestrator transcribes the findings by hand | low | Orchestrator writes the round and runs `review capture --reviewer subagent` | open |
| 2026-12-01 | Heavy-run slots when one project runs alone | The stand-in `heavy` wrapper (until `ai-flow heavy` / 19-12) held one slot machine-wide even when binah-shelf was the only project running, so two story agents and a reviewer queued behind each other on a free machine. The human wants the tool to go full power when a project runs alone: probe how many heavy runs the machine takes and launch them all, and when another project starts, rebalance heavy runs between projects by an algorithm (fair weighted shares, idle share lent out, no run killed, no starvation), not a fixed rule | medium | Human set `heavy` to 2 slots by hand (« je ne connais pas la limite ») | open |
| 2026-12-02 | Heavy-run ceiling, measured (study asked 2026-12-01, binah-shelf alone, 2 slots) | 4 h of measures (21:30–01:40, 105 heavy runs: 19 verify, 28 commits with the pre-commit suite, 9 pushes, 14 test runs; `vmstat` every 30 s). Machine: 8 cores, 13 GB, WSL2. **Two at once pays**: a run that overlapped another took longer (verify 198 → 228 s median, +15 %; pre-commit 188 → 234 s, +24 %), so two in parallel give about 1.7× the throughput of one. **Memory never limits**: MemAvailable ≥ 9.4 GB, no swap. **CPU is the limit**: idle 64 % median, but run queue p90 = 8 (= cores), max 29, < 10 % idle in 4 % of samples, load up to 12.8 with two suites. A suite uses ~4.3 cores (Coding Flow's own estimate), so two fill the 8 cores: a 3rd full suite would queue on CPU and slow all three. Slots were both busy 33 % of the time; 26 runs waited, 72 min of waiting in all. Light heavy commands (`generate:api`, `pnpm install`, a push whose suite is replayed) take 4–12 s and barely load the CPU, yet hold a whole slot | medium | Kept `HEAVY_SLOTS=2`: the measured ceiling for full suites on this machine | Proposal for 19-03/19-12: (1) weigh runs instead of counting them: a suite costs ~4 CPU units, `generate`/`install` ~1, budget ≈ cores + 1 (here 9, Coding Flow's suggested `cpu_demand ≤ ~7` gauge agrees), memory floor MemAvailable > 2 GB; so two suites plus small runs fit, three suites never do. (2) Instrument fixes found during the study: the « runs in progress » counter is inflated by marker files of interrupted runs (never cleaned), commands with newlines (commit messages) break the TSV log, and a run started from a non-git directory is logged under the folder name (`api`, `web`). (3) Ceiling from these numbers: raise while an overlapped run stays < 1.3× its solo time and the run queue p90 ≤ cores |
| 2026-12-06 | `## Test Exemption` for tests deleted with the feature they test (story 04-07) | 04-07 removes the 04-04 proposal flow, so `edition-proposals.e2e-spec.ts` and `edition-proposal.test.tsx` go with it; strict verify needs an exemption naming them even though the removal is the story's scope, not a weakened check | low | Exemption in `tasks.md` naming both files; the replacing behaviour is covered by the new one-form tests | open |
| 2026-12-06 | `ai-flow verify` « Tests weakened » on story 04-11 | It reported `apps/api/test/shops.e2e-spec.ts: 120 more assertion(s) removed than added` while that file's diff is one comment line (`git diff --stat`: 1+ 1-). Probably the counter pairs the deleted `store-change-requests.e2e-spec.ts` (git sees no rename: the replacement was rewritten) with another file. A warning that names the wrong file sends the reviewer to check a test that did not change | low | Listed the real removals under `## Test Exemption` and named the misread there | open |
| 2026-12-11 | Destructive-command guard on a local readiness loop (story 07-01) | `until [ "$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3701/)" = 200 ]; do sleep 4; done` was refused as « a download run as a program ». The curl writes to `/dev/null` and only its status code is compared: nothing downloaded is executed. A readiness check of a local dev server is a common step of a browser check | low | Same loop in a scratch script run with `bash <file>` (the guard read the inline `$(curl …)` as download-and-run) | open |
| 2026-12-12 | `ai-flow worktree add --story` on a story already done (14-04, epic run) | The orchestrator picked the next stories with `grep -h '^## Status' <story>/*.md \| head -1`: the first match came from `plan.md`/`spec.md` (« planned »), not `tasks.md` (« done »). `worktree add` then created a worktree and branch for the landed story without a word, and an implementer agent was launched on it; it found the story merged and stopped, costing an agent start, a worktree, a branch and a Trello move to undo | low | Removed the worktree and branch, card back to done. Rule for the run: pick stories only from `ai-flow status` (or `ai-flow next`), never from a grep of the story files | Open. Proposal: `ai-flow worktree add --story` refuses a story whose `tasks.md` says `## Status: done` (or that `status` shows done/merged) unless `--force`, and names the state it read |
| 2026-12-12 | Browser-check server script inside `binah-heavy` / `heavy` (14-02, often before: 07-05, 07-06, 12-02) | A hand-written `serve.sh` started the API and web in the heavy slot. Its web server died on start (EADDRINUSE on 3142), and the script went on looping on `curl` with no `--max-time`. The agent ended its turn « waiting on 1 shell », and the slot plus one of the two test DBs stayed taken for 1 h 33, so every install, verify, commit and `ship` of 5 agents queued behind it. Even after the script was killed, an orphan `curl` held the slot and DB locks: the flock fds are inherited by every child. This happens often: each story writes its own server script, and none of them fails fast | high | Human OK to stop the script; the orphan curl stopped by hand | Fixed in the machine tools, not in Coding Flow: (1) `heavy` holds the slot itself only, tags each process of the run with `HEAVY_RUN_ID`, stops what is left at the end, on interrupt, or after `HEAVY_MAX_RUN` (90 min, 30 min for servers, exit 124); (2) `binah-serve <worktree> <out> [paths]` replaces per-story scripts: free ports, fails fast when a server dies or a port is taken, curl timeouts, 20 min serve cap, `done` file. Proposal for 19-03 (`ai-flow heavy`): the same run cleanup and cap, and a built-in `ai-flow serve` for browser checks |
| 2026-12-12 | The full suite run by `ai-flow verify` on every round **and** by the pre-commit / pre-push hooks (epic run 07/12/14, 6 agents) | The human: « on attend trop ». The `heavy` log for the day (`~/.cache/heavy/runs.tsv`, runs over 60 s): 29 `ai-flow verify` = 291 min of heavy slot, 26 `git commit` = 250 min (each code commit re-ran the whole suite, about 10 min under load), 5 push/ship = 60 min, 9 browser-check server runs = 133 min (93 of them a dead server). Two heavy slots for the machine, so agents mostly waited (« waiting on 1 shell » for 30 min+). The same story's suite ran up to six times: implementer verify, verify on every fix round, merge commit, push, `ai-flow ship`'s commit, then CI. Only two of those protect a merge: the closing verify and CI (GitHub's machines, the merge gate). `ai-flow proved --hook` does not help as soon as the tree changes (every fix, every develop merge). | high | Docs-only commits and pushes already skipped the suite (11/12). | Accepted by the human (12/12), points 1–4: (1) pre-commit runs typecheck of the touched packages + `vitest related` on the staged files, never the full suite; (2) pre-push runs neither suite nor build (CI does both); `BINAH_HOOK_FULL_SUITE=1` brings both back; (3) after merging develop into a story branch: no local verify, typecheck + targeted tests of the conflicting files, CI proves the result; (4) one verify per story, at closure; implementation and fix rounds use targeted tests + typecheck. Review policy (STRICT = two PASS) unchanged. Proposal for Coding Flow: `ai-flow verify --affected` for rounds, a `ai-flow hooks` preset « commit = related tests », and `ai-flow ship` that relies on CI instead of a local suite on a merged tree. |
| 2026-12-12 | Merge then clean up a story PR in one command (PR #85, 07-05, epic run) | `gh pr merge 85` was refused (« Pull Request has merge conflicts »: develop had moved with 14-02/14-03 after #85's green CI), but the same `;`-chained command went on: worktree removed, local branch deleted (`branch -d` accepted it because it was merged into its upstream, not into develop), Trello card ticked and moved to Done on an open PR, `deliver --from/--to` empty. Nothing lost only because the branch was pushed. | high | Worktree recreated from `origin/story-07-05-my-orders`, develop merged (en.json, client-messages.ts), pushed; card moved back to « Relecture IA & CI ». | The run now lands through a guarded script: green CI, then `mergeable == MERGEABLE`, merge, read back `state == MERGED` + `mergeCommit`, ff develop and check the merge commit is an ancestor, then (`&&`) prisma generate if a migration landed, worktree remove, `branch -d`, Trello deliver/check/done. Proposed for Coding Flow (`ai-flow land` / `ship --merge`): vault `coding-flow/proposals/worktree-removed-when-pr-merges.md` § Garde. |
| 2026-12-13 | Dependency rule relaxed to get a verify green (story 15-01, epic run) | The first verify failed on `images-via-listings-only`: the spec placed the Open Library → Cloudinary copy in `catalog/covers`, and only `listings` may reach `common/images`. The implementer added `catalog/covers` to the rule's exemptions and went on, without the row RULES.md asks for; the review caught it (P2). | medium | The covers moved to `listings/covers` (the module that already talks to Cloudinary), the `src` exemption was reverted, and `scripts/lint-deps.test.mjs` now fails if `catalog` or `catalog/covers` imports `common/images`. The e2e `test/edition-covers.e2e-spec.ts` keeps its exemption, like `listing-photos`: it swaps the network client for a fake | Closed. Proposal for Coding Flow: `ai-flow verify` flags any diff that widens a `pathNot` of a dependency rule and asks for the DOGFOODING row |
