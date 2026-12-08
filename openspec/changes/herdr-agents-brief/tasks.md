# Tasks

## 1. Repo and spikes

- [x] 1.1 Add README.md, package.json (`node --test` as `npm test`), .gitignore, and `mod/UPSTREAM.md` recording the herdr-app version the stock mod was copied from; verify `npm test` runs (no tests yet).
- [x] 1.2 Spike: link a trivial mod folder into `~/.config/herdr-app/mods/` and run `herdr-app check`; record in design.md whether symlinks load (decides link vs copy in 5.1).
- [x] 1.3 Spike: run `hc label $HC_TERMINAL_ID brief.task=test` and read it back from a throwaway mod's `terminals()`; record the delay (must be ≤ 2 s for the live-updates requirement).
- [ ] 1.4 Spike: in one agy session, find the hook config file and dump each event's stdin; record the field names and whether a session title exists. Do the same for Codex `Stop` and any notification event. Save sample payloads under `reporter/test/fixtures/`.

## 2. Reporter core

- [x] 2.1 Write `reporter/brief.mjs` with stdin parsing, the `--from` adapters (claude, codex, agy) and the common event shape; verify with fixture tests for each agent.
- [x] 2.2 Implement the task name: Claude's latest `ai-title` from the transcript, Codex's `thread_name` from `session_index.jsonl`, and the first prompt trimmed to 60 characters on a word boundary as the fallback; verify with tests for each spec scenario.
- [x] 2.3 Implement the step phrases (reading/editing/running/searching + target; "asks: …"); verify the "Same step from two agents" scenario in tests.
- [x] 2.4 Implement the topic from `reporter/topics.json` (vault prefixes, sticky once set, repo name otherwise); verify the vault and code-repo scenarios in tests.
- [x] 2.5 Implement the label writer: skip when `HC_TERMINAL_ID` is missing, write only changed values, 1-second timeout, exit 0 on any error, no output; verify with tests using a fake `hc` on PATH, including "core not running".

## 3. Agent hooks

- [x] 3.1 Claude Code: write hook entries (UserPromptSubmit, PostToolUse, Notification, Stop) for `~/.claude-work/settings.json`; verify in a live session that `hc ls`/the stock sidebar show the labels.
- [ ] 3.2 Codex: write a separate `hooks.json` entry beside Herdr's; verify in a live Codex session, and that `herdr-agent-state.sh` is unchanged.
- [x] 3.3 agy: write hooks in the file found in 1.4; verify in a live agy session.

## 4. Sidebar mod

- [x] 4.1 Copy the stock `agents` mod into `mod/`, rename it `agents-brief` (mod.json, ids, shared keys); verify `herdr-app check mod` passes and it renders like the stock mod.
- [x] 4.2 Build the sections (Needs you, Working, Done, Idle) with counts, hiding empty ones; verify with `herdr-app shot` against the mixed-statuses scenario.
- [x] 4.3 Build the rows: icon only, task, time, dimmed "topic · step", and the fallback chain with no bare tab numbers; verify with a screenshot of a labelled and an unlabelled agent.
- [ ] 4.4 Group Idle by topic with folding saved in `localStorage`; verify folding survives an app restart.
- [ ] 4.5 Add the "Older than 12h" group with "settle all" (`tab.settle`) and re-show settled agents when blocked; verify both spec scenarios manually.
- [ ] 4.6 Add `setAgentOrder` for the on-screen order, click-to-show, and `setBadge` with the blocked count; verify next-agent order and the Dock badge going from 2 to empty.
- [x] 4.7 Document the mod's behaviour and topics.json in README.md; verify the README's steps match the running mod.

## 5. Install and integration

- [ ] 5.1 Write `install.sh` (link or copy per 1.2, swap the sidebar block to `agents-brief`, add the hooks from group 3, back up every file it edits) and `uninstall.sh`; verify install → uninstall leaves the configs byte-identical to the backups.
- [ ] 5.2 End-to-end: with Claude, Codex and agy sessions running, verify every spec scenario on screen within 2 seconds, and record the result in README.md.

## Workflow follow-up

- Archive the change after the user has used the sidebar for a few days and confirmed it.
