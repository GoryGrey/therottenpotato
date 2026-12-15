# Scheduled automation

The hosting plan has no cron trigger and the deployment target has no scheduler
on the free tier. So "scheduled" here has one honest meaning:

> A task on the owner's own machine starts `scripts/research-daemon.ts` on an
> interval. The daemon runs a small number of bounded cycles, writes a log and a
> heartbeat, and exits.

Nothing runs in the cloud. If the owner's machine is off, nothing runs. The
studio says so, and the health page shows the age of the last real run from the
database rather than pretending a cron exists.

For the v0.7.0 operational hardening — the attention dashboard, the heartbeat
saved to the database, failed-cycle recovery, quality-first drafting, research
packets and the temporary Windows task test — see the section
[Operational hardening (v0.7.0)](#operational-hardening-v070-15-december-2026)
at the end of this document. For how automation should work once deployed to
Cloudflare, see [`docs/CLOUDFLARE_AUTOMATION.md`](CLOUDFLARE_AUTOMATION.md).

## What the daemon is allowed to do

- Fetch registered feeds and store new items (`newsroom` step).
- Run specialized discovery across the 14 beats and store relevant leads only (`discovery` step).
- Prepare cited drafts from unused leads and leave them in `draft` (`drafts` step).
- Report source health and what is due (`health` step).
- Harvest review candidates and verify stored scores (`reviews`, `scores`; in live mode `scores` runs `verify-scores --fix`).
- Refresh the real catalogue records from `scripts/add-products.ts` (`catalog` step).
- Acquire media **only** when the owner passes `--live` and includes the
  `media` step. Every image still needs an approval decision.
- Write a daily summary line and a Markdown report at `.data/logs/reports/daily-YYYY-MM-DD.md`.

It never publishes an article. It never sends an email. It never places an
order. Drafts it touches stay `draft` until a person opens the studio.

## Commands

```bash
# One dry cycle (default): fetch a few feeds, report, write nothing.
bun run research:daemon

# Prove the loop: three cycles, five seconds apart, dry run.
bun run scripts/research-daemon.ts --cycles 3 --interval 5 --dry-run --steps newsroom,health,summary

# Live cycle on demand: stores new items, never publishes.
bun run research:daemon:live

# Print the latest daily report without running a cycle.
bun run research:report

# Read the heartbeat.
bun run research:daemon:status
```

| Flag | Meaning | Default |
| --- | --- | --- |
| `--cycles N` | Cycles to run. `0` means unlimited, which then requires `--max-hours`. | `1` |
| `--interval S` | Seconds between cycles. | `900` |
| `--jitter S` | Random seconds added to the wait, capped at the interval. | `30` |
| `--budget MS` | Per-step time budget. A step that overruns is reported as `timeout`. | `90000` |
| `--dry-run` / `--live` | Dry run writes no items or articles. | dry run |
| `--steps a,b,c` | `newsroom,discovery,drafts,reviews,scores,catalog,health,media,summary`. `media` is never in the live default. | `newsroom,health,summary` |
| `--report-only` | Print the latest daily report and exit without running a cycle. | off |
| `--newsroom-limit N` | Feeds per cycle. | `4` |
| `--max-hours H` | Hard wall-clock stop. | `6` |
| `--lock PATH` | Lock file, so two workers cannot overlap. | `.data/daemon.lock` |
| `--log DIR` | Log and heartbeat directory. | `.data/logs` |
| `--quiet` | Do not echo to stdout. | off |

Exit codes: `0` ok, `3` another worker holds the lock, `4` a step failed after
two attempts, `5` the wall-clock limit was reached.

Recovery rules:

- A lock left by a dead process is taken over and the takeover is logged, so a
  crash does not block the next scheduled run forever.
- A failing step is retried once after a short backoff, then reported. The next
  cycle still runs; one bad feed must not stop the worker.
- SIGINT/SIGTERM finish the current step and stop cleanly, then release the lock.

## Real repeated execution (12:24 UTC, 14 December 2026)

Command actually run:

```
bun run scripts/research-daemon.ts --cycles 3 --interval 5 --dry-run --steps newsroom,health,summary
```

Output, verbatim and trimmed only of the JSON log echo:

```
[12:24:04.461Z] start · dry run · steps newsroom,health,summary · cycles 3 · interval 5s · lock age 0s
[12:24:05.804Z] step newsroom · dry run · 4 feed(s) · found 80 · new 1 · duplicate 79
[12:24:05.810Z] step health · 4 enabled · 4 due · 0 failing
[12:24:05.820Z] step summary · items 282 (unused 270) · drafts 0 · published 0 · due 4 · failed jobs 0
[12:24:05.835Z] summary · found 282 · new 270 · drafts 0 · due 4 · published 0 · failures 0
[12:24:05.842Z] wait · 8s until the next cycle
[12:24:14.772Z] step newsroom · dry run · 4 feed(s) · found 80 · new 1 · duplicate 79
[12:24:14.777Z] step health · 4 enabled · 4 due · 0 failing
[12:24:14.793Z] step summary · items 282 (unused 270) · drafts 0 · published 0 · due 4 · failed jobs 0
[12:24:14.799Z] summary · found 282 · new 270 · drafts 0 · due 4 · published 0 · failures 0
[12:24:14.823Z] wait · 9s until the next cycle
[12:24:24.748Z] step newsroom · dry run · 4 feed(s) · found 80 · new 1 · duplicate 79
[12:24:24.761Z] step health · 4 enabled · 4 due · 0 failing
[12:24:24.794Z] step summary · items 282 (unused 270) · drafts 0 · published 0 · due 4 · failed jobs 0
[12:24:24.806Z] summary · found 282 · new 270 · drafts 0 · due 4 · published 0 · failures 0
[12:24:24.829Z] stop · 3 cycle(s) completed, 0 cycle(s) with a failure, finished
EXIT=0
```

The waits are 8s and 9s because jitter (0-5s) is added to the 5s interval.

Heartbeat after that run, `.data/logs/daemon-status.json`:

```json
{
  "pid": 8900,
  "mode": "dry-run",
  "database": ".data/rottenpotato.db",
  "steps": ["newsroom", "health", "summary"],
  "intervalSeconds": 5,
  "startedAt": "2026-12-14T12:24:04.432Z",
  "updatedAt": "2026-12-14T12:24:24.824Z",
  "cyclesCompleted": 3,
  "cyclesRequested": 3,
  "lastCycle": {
    "cycle": 3,
    "ok": true,
    "steps": [
      { "step": "newsroom", "status": "ok", "durationMs": 905, "detail": "dry run · 4 feed(s) · found 80 · new 1 · duplicate 79" },
      { "step": "health", "status": "ok", "durationMs": 1, "detail": "4 enabled · 4 due · 0 failing" },
      { "step": "summary", "status": "ok", "durationMs": 2, "detail": "items 282 (unused 270) · drafts 0 · published 0 · due 4 · failed jobs 0" }
    ]
  },
  "nextRunAt": null,
  "lastOutcome": "ok",
  "lastError": null
}
```

Each line of the run is also appended to
`.data/logs/daemon-2026-12-14.jsonl` as JSON (`kind: start|step|summary|wait|stop`).

What this proves: the loop, the interval, the jitter, the per-step reporting,
the summary and the heartbeat all work, and the run stops by itself. What it
does **not** prove: that a live ingestion cycle is safe to run unattended for
days. That is the owner's decision, and the first live rung must be observed.

## Live cycle, 15 December 2026 (v0.6.0)

This is the first live run that includes the 0.6.0 steps. Command actually run:

```
bun run scripts/research-daemon.ts --live --cycles 1 --budget 150000 --steps newsroom,discovery,drafts,reviews,scores,catalog,health,summary --log .data/logs
```

Output (log echo lines removed):

```
[2026-12-15T03:39:43.965Z] start · LIVE · steps newsroom,discovery,drafts,health,reviews,scores,catalog,summary · cycles 1 · interval 900s · lock age 0s
[2026-12-15T03:39:47.890Z] step newsroom · live · 4 feed(s) · found 68 · new 18 · duplicate 50
[2026-12-15T03:39:55.066Z] step discovery · live · 10 source(s) · found 461 · new 1 · duplicate 154 · stored 1 · rejected 305 stale / 1 off-topic
[2026-12-15T03:39:55.140Z] step drafts · live · 8 draft(s) prepared · … · nothing published
[2026-12-15T03:39:55.186Z] step health · 4 enabled · 4 due · 0 failing
[2026-12-15T03:40:01.376Z] step reviews · scripts/harvest-reviews.ts exit 0 · Candidates waiting for acceptance: 0 (0 ready, 0 need evidence)
[2026-12-15T03:40:01.499Z] step scores · scripts/verify-scores.ts exit 0 · Recalculated values were kept.
[2026-12-15T03:40:01.563Z] step catalog · scripts/add-products.ts exit 0
[2026-12-15T03:40:01.590Z] step summary · items 1485 (unused 1463) · drafts 0 · published 0 · due 4 · failed jobs 0 · report written
[2026-12-15T03:40:01.604Z] stop · 1 cycle(s) completed, 0 cycle(s) with a failure, finished
EXIT=0
```

The daily report written by that cycle (regenerated on the same day after the newsletter draft was composed) is `.data/logs/reports/daily-2026-12-15.md`. It lists 62 real products (5 rated, 10 provisional, 47 unrated), 54 accepted reviews, 41 published articles, 12 waiting for an editor, 1,485 news items, 0 benchmarks and delivery blocked.

### Repeat run (idempotency proof)

A second live cycle with the write-light steps was run immediately afterwards:

```
bun run scripts/research-daemon.ts --live --cycles 1 --budget 150000 --steps newsroom,discovery,scores,health,summary --log .data/logs
```

```
[2026-12-15T03:51:00.343Z] start · LIVE · steps newsroom,discovery,health,scores,summary · cycles 1 · interval 900s · lock age 0s
[2026-12-15T03:51:04.338Z] step newsroom · live · 4 feed(s) · found 68 · new 0 · duplicate 68
[2026-12-15T03:51:12.690Z] step discovery · live · 10 source(s) · found 461 · new 0 · duplicate 155 · stored 0 · rejected 305 stale / 1 off-topic
[2026-12-15T03:51:12.695Z] step health · 4 enabled · 4 due · 0 failing
[2026-12-15T03:51:12.841Z] step scores · scripts/verify-scores.ts exit 0 · Recalculated values were kept.
[2026-12-15T03:51:12.872Z] step summary · items 1485 (unused 1463) · drafts 12 · published 41 · due 4 · failed jobs 0 · report written
[2026-12-15T03:51:12.895Z] stop · 1 cycle(s) completed, 0 cycle(s) with a failure, finished
EXIT=0
```

Result: zero new news items, zero new discovery rows, zero duplicate queue growth, unchanged 41 published articles and unchanged scores (all 15 scored products still have a newest `ok` verification). One GitHub search query still returns a lead that the stale filter removes, which is why every run reports it as found and rejected rather than storing it.

The summary line in the first run prints `drafts 0` and `published 0` for counts created in that cycle; the stored inventory stays 41 published and 12 awaiting an editor, and the Markdown report shows the stored totals.

## Enabling real scheduled execution

`scripts/install-task.ps1` registers one user-level Windows Task. It needs no
administrator rights. **It has not been run**: registering a task changes the
owner's system.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-task.ps1
```

That registers `RottenPotatoResearch`, every 30 minutes, running:

```
bun run scripts/research-daemon.ts --live --cycles 1 --steps newsroom,discovery,drafts,reviews,scores,catalog,health,summary --log .data/logs
```

**Status: not registered.** No command in this section has been run on the owner's machine.

Useful controls:

```powershell
# Run one cycle now and inspect the last/next run and result
Start-ScheduledTask -TaskName RottenPotatoResearch
Get-ScheduledTaskInfo -TaskName RottenPotatoResearch

# Pause the schedule (keeps the task) and resume it
Disable-ScheduledTask -TaskName RottenPotatoResearch
Enable-ScheduledTask -TaskName RottenPotatoResearch

# Stop a cycle that is currently running
Stop-ScheduledTask -TaskName RottenPotatoResearch

# Remove the task completely
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-task.ps1 -Unregister

# Check whether it exists
Get-ScheduledTask -TaskName RottenPotatoResearch
```

The task writes to `.data/logs/task.log` in addition to the daemon log. It runs
at most one instance at a time (`-MultipleInstances IgnoreNew`) and stops after
20 minutes if a step hangs. Its cycle never publishes an article, never sends
email, never approves media and never edits a score by hand.

Other hosts: the daemon is a normal process. `cron`, `systemd --user`,
`launchd` or a container scheduler can start the same command. No cloud service
or paid plan is required.

## Operational hardening (v0.7.0, 15 December 2026)

### What needs a human: attention queues

The newsroom dashboard (`/admin/newsroom`) now opens with a **Needs attention**
panel built from stored rows only. `src/lib/newsroom-attention.ts` computes it
and the same function powers the CLI. It checks:

- **drafts** waiting for an editor, with brand-voice state, fact-check state,
  source-link count and whether an angle is recorded;
- **news leads**: unused leads, ranked and fresh-ranked leads, and stale leads
  older than 30 days (automation ignores stale leads when it drafts);
- **research feeds**: failing feeds with consecutive failures and last error,
  enabled feeds not checked for 48 hours, never-checked feeds;
- **failed ingestion jobs** and the latest newsroom cycle when it failed or
  completed with failures;
- **score verifications**: scored products whose newest verification is not
  `ok`, and scored products not re-verified in 72 hours;
- **review candidates** awaiting a decision and reviews pending moderation;
- **daemon heartbeat**: last outcome, failed or timed-out steps, staleness over
  36 hours, and a missing heartbeat when the database has activity.

Each item has a severity (`high`, `medium`, `low`), an area, a one-line detail
and a link to the page that fixes it. High severity always sorts first. The
panel never publishes, accepts a candidate or edits a score.

An **Editorial topic selection** table shows the top five unused leads ordered
by stored relevance, then freshness. Popularity, star counts and page views are
never inputs. The same ranking now drives draft building: `buildDrafts()` in
`src/lib/newsroom.ts` ignores leads older than 21 days (`maxAgeDays`, default
21) and orders ranked discovery leads ahead of unranked mainstream items
(`qualityFirst`, default true). This is an additive option change; a draft is
still never published automatically.

### Commands

```bash
# What needs a human, from stored rows (read-only for editorial content)
bun run scripts/newsroom-attention.ts
bun run scripts/newsroom-attention.ts --json
bun run scripts/newsroom-attention.ts --topics --limit 5

# Research packet for one stored lead, and optionally save it under .data/research-packets/
bun run scripts/newsroom-attention.ts --packet <news_item_id>
bun run scripts/newsroom-attention.ts --packet <news_item_id> --write-packet

# Same attention summary from the daemon
bun run scripts/research-daemon.ts --attention
```

The daily report written by the `summary` step now ends with a
`## Needs attention` section (up to eight items) so the Markdown log shows what
an editor must look at.

### Heartbeat in the database and failed-cycle recovery

- The daemon still writes the JSON heartbeat to `.data/logs/daemon-status.json`,
  and now also stores the same object under the `settings` key
  `daemon.heartbeat`. A deployed Worker cannot read `.data/logs/`, so this is
  how `/admin/newsroom` can show the last outcome, the per-step result and a
  stale or failed heartbeat from D1.
- Every step result now records `attempts`. A failed step is still retried once
  after 1.5 seconds; if both attempts fail the cycle is marked failed.
- On startup the daemon reads the previous heartbeat. If its last outcome was
  `failed`, it emits a `recovery` log line and starts a fresh bounded cycle.
  `consecutiveFailedCycles` is carried across runs and reset to 0 on a clean
  cycle.
- The existing bindings remain: lock file (exit 3 when another worker holds
  it), per-step time budget (`--budget`), cycle budget, hard wall-clock stop
  (`--max-hours`), bounded cycles (`--cycles`), one request at a time per feed,
  and no publish, no email, no media approval and no score editing by hand.

### Verification, 15 December 2026

Run against a **copy** of `.data/rottenpotato.db` under `.data/qa-newsroom/`;
the live database was not modified by this workstream.

| Check | Result |
| --- | --- |
| `bun test src/lib/newsroom-attention.test.ts` | 8 pass, 0 fail (84 assertions): empty DB, mixed seeded queues, missing/stale heartbeat, topic ranking, research packet, quality-first draft ordering, heartbeat upsert |
| Attention CLI on the DB copy | `Open items: 14 (high 2, medium 11, low 1)`; two voice-flagged drafts listed first; 12 drafts waiting; 1,463 unused leads (1,123 fresh ranked, 15 stale); 65/68 feeds enabled; 4 research sources due; top topic `LiberNT/LiberNT` at relevance 87 |
| Research packet CLI | Packet for the top lead includes source URL, feed summary, ranking notes, related coverage, suggested angle and a 7-item verification checklist |
| Daemon dry cycle (`--steps health`, copy DB) | exit 0; heartbeat saved under `settings` (`daemon.heartbeat`, 789 bytes) |
| Recovery path (simulated failed previous heartbeat) | log line `recovery · previous run ended failed (simulated feed timeout); starting a fresh bounded cycle`; next heartbeat `ok`, `consecutiveFailedCycles: 0` |
| `--report-only` on the copy | Prints the report with the new `## Needs attention` section |
| `/admin/newsroom` over HTTP (temp owner, spare port 8795, copy DB) | unauth 303 → `/login?next=%2Fadmin%2Fnewsroom`; login 303; dashboard 200 with `id="attention"`, `Needs attention`, `id="topics"`, `Editorial topic selection`, heartbeat, flagged-draft row and `LiberNT/LiberNT`; `/admin/health` 200; `/admin/reviews` 200 |
| Temp task server stopped, copy DB and temp owner removed | port 8795 not listening; temp DB copy deleted |

### Windows Task Scheduler script verification

- `scripts/install-task.ps1` parses with zero PowerShell parser errors.
- The script now finds `bun.exe` via `Get-Command bun`, `$env:FREEBUFF_BUN`, or two
  common user install paths (including the desktop app's bundled `bun.exe`),
  fails clearly if the path does not exist, and creates `.data\logs` before
  registering. PowerShell's PATH on the owner's machine did not include `bun`,
  so this mattered.
- The permanent `RottenPotatoResearch` task was **not** registered.
- A temporary bounded task was registered and removed:

| Step | Evidence |
| --- | --- |
| Task name | `RottenPotatoQATest-1797330899` |
| Action | `cmd.exe /c` a one-off `.cmd` file that runs `bun run scripts/research-daemon.ts --attention` against the QA DB copy |
| Trigger / limits | one-off trigger two hours in the future (started manually), 2-minute execution limit, `MultipleInstances IgnoreNew` |
| Registration | succeeded (`registered: true`) as the current user, limited rights, no admin prompt |
| Start | `Start-ScheduledTask` succeeded; state `Ready` after completion |
| Last result | `0` (success), last run `2026-12-15T05:35:03-05:00` |
| Output | `.data/qa-newsroom/task-run.log`, 2,773 bytes, began `Open items: 13 (high 2, medium 10, low 1)` — 13 because the DB copy now held a fresh heartbeat |
| Removal | `Unregister-ScheduledTask` succeeded; `Get-ScheduledTask -TaskName '<name>'` returned nothing (`stillExists: false`) |
| Post-check | `Get-ScheduledTask -TaskName 'RottenPotato*'` returned no tasks |

Evidence files are in `.data/qa-newsroom/`: `task-test-result.json`,
`task-run.log`, `temp-task-test.ps1`, `task-attention.cmd`, `newsroom.html`,
`http-check.ts`, `dev-8795.log` and `logs/`.

### Remaining gaps

- No scheduled task is registered. The owner must run
  `scripts/install-task.ps1` to enable the 30-minute cycle.
- `daemon.heartbeat` is only written when the daemon runs with this version; the
  live local database will show "not stored in this database yet" until the
  first new cycle.
- There is no bulk dismiss action for the 15 stale unused leads; they are
  reported, not deleted.
- Research packet preparation prints a Markdown packet and can save it under
  `.data/research-packets/`. There is no admin button for it yet.
- No language model is used anywhere in the pipeline. Fact-checking and the
  final quality decision remain human work.

## Limits

- No cloud schedule, so the site keeps serving while research is idle; it does
  not research while the owner's machine is off.
- The daemon reads a local SQLite file. On Cloudflare the Worker cannot run it;
  the authenticated button in the studio is the only remote trigger.
- Review discovery still depends on publisher feeds. A quiet week means no new
  candidates, and that is reported as zero, not as success.
- Media acquisition stays manual on purpose: an automatic approve step would
  turn an unverified picture into a published product image.
