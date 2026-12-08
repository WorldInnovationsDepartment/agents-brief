# Design

## Context

- The Herdr desktop app (`herdr-app`) draws its sidebar with JS mods in `~/.config/herdr-app/mods/`. The stock `agents` mod builds rows as "space · detail" and falls back to the tab number. Mod API: `~/.config/herdr-app/herdr.d.ts` and `AGENTS.md`. TUI plugins (`herdr-plugin.toml`) do not apply.
- Every Herdr terminal sets `HC_TERMINAL_ID`. `hc label <terminal> k=v` attaches labels, and a mod reads them live through `terminals()[i].labels`.
- Herdr already tracks agent status (working, blocked, done, idle) for all three agents. This change adds only the description.
- Titles that already exist: Claude Code writes `{"type":"ai-title","aiTitle":...}` to the session transcript; Codex writes `thread_name` to `~/.codex/session_index.jsonl` keyed by session id. agy keeps `conversation_summaries.db`, but its format is unknown.
- Hooks: Claude Code (`settings.json` → `hooks`); Codex (`~/.codex/hooks.json`, `features.hooks = true`, already holding Herdr's `herdr-agent-state.sh`, which Herdr overwrites on update); agy (named hooks with `SessionStart`, `PreToolUse`, `PostToolUse`, `PreInvocation`, `PostInvocation`, `Stop`, JSON on stdin).

## Goals / Non-Goals

**Goals:**
- One repo is the only home for the mod, the reporter and the installer.
- Works for Claude Code, Codex and agy. Any other agent still gets a usable row through the fallback.

**Non-Goals:**
- Changing Herdr's shipped mods, or the TUI.
- Cost, context or quota gauges.
- Model calls to name or classify sessions.
- Remote machines (`hc machine`); local terminals only in v1.

## Decisions

1. **Labels, not files, carry the data.** The reporter runs `hc label $HC_TERMINAL_ID brief.task=… brief.step=… brief.topic=…`. The data lives and dies with the terminal, and the mod needs no watchers. Alternatives: JSON files watched with `watchFolder` (they need cleanup and a terminal-to-file mapping); `herdr-app do tab.rename` (overwrites names the user typed and carries only one field).
2. **Reporter in Node 22, no dependencies.** One file, `reporter/brief.mjs`, run as `node brief.mjs --from claude|codex|agy <event>`. It reads the hook JSON from stdin and maps each agent's payload to one common event: `{prompt, tool, target, question, transcript, sessionId, cwd}`. Then shared code computes the labels. Node is installed and matches the mod's language. Python was rejected so the repo uses one language.
3. **Skip writes that change nothing.** The reporter caches the last labels it wrote in `$TMPDIR/agents-brief/<terminal>.json` and calls `hc` only when a value changes, which keeps PostToolUse hooks cheap. The task title is re-read only on prompt and stop events, not on every tool call.
4. **Topic rules in data.** `reporter/topics.json` maps the vault root plus path prefixes to topics (`Projects/Music` → Music, `Projects/Work` → Work, `Journal` → Plan, …) and folder aliases (`notes` → n). Changing a topic means editing data, not code.
5. **The mod starts from the stock `agents` mod.** Copy its source into `mod/` once, rename it `agents-brief`, and replace the row and section logic. Keep the stock icon drawing (`program.icon` via `svg`/`image`), click handling and `setAgentOrder`. Rewriting from scratch would lose tested details such as sub-agents, pins and the narrow rail.
6. **Install by symlink.** `install.sh` links `~/.config/herdr-app/mods/agents-brief` → `<repo>/mod`, swaps the sidebar block's mod in the user's layout from `agents` to `agents-brief`, and adds hook entries for each agent. For Codex it adds a separate entry in `hooks.json` and does not edit `herdr-agent-state.sh`. `uninstall.sh` reverses each step from a backup.
7. **Settle via app command.** "settle all" calls `run("tab.settle", {id})` for each tab. The Dock badge uses `setBadge`, and fold state is stored in `localStorage`.

## Risks / Trade-offs

- [The app may not load a symlinked mod folder] → Checked on 2026-12-08 (herdr-app 0.1.20): `herdr-app check` passes through the link, and the running app opened and rendered a symlinked mod. Install by symlink.
- [Labels may reach the mod too slowly] → Checked on 2026-12-08: `hc label` showed up in `terminals()[i].labels` after 189–508 ms (3 tries), within the 2-second requirement. `terminals()` also carries `title`, `report` and `status_ms`.
- [agy hook config location and title source were unknown] → Found on 2026-12-08: agy reads named hooks from `~/.gemini/config/hooks.json`, where Herdr already keeps one called `herdr`; we add a sibling named `agents-brief`. Payloads use camelCase (`conversationId`, `lastUserInput`, `toolCall.name/args`, `transcriptPath`). agy expects a JSON object on stdout, so the reporter prints `{}` for agy (this goes to agy's hook protocol, not the agent's output). The title is in `~/.gemini/antigravity-cli/conversation_summaries.db` (`conversation_summaries.title`, keyed by `conversation_id`), read with `node:sqlite` in read-only mode. Interactive sessions get a title (17 of 39 had one); print-mode runs don't, so they fall back to `lastUserInput`. agy has no notification event, so agy rows get no "asks: …" line.
- [Codex hooks need approval] → Codex runs a hook only after the user approves it once in the TUI (`/hooks`), which stores a `trusted_hash` in `config.toml`. That includes `-c` overrides. `install.sh` must say so; it can't approve on the user's behalf.
- [Codex payloads are not captured] → Codex could not run on 2026-12-08 (the workspace was out of credits). Its binary uses Claude Code's field names (`session_id`, `transcript_path`, `tool_name`, `tool_input`, `last_assistant_message`) and has a `PermissionRequest` event, which provides the "asks: …" line. Fixtures for Codex are hand-written until a live capture.
- [The stock mod changes in a Herdr update] → Our copy is pinned, so the update doesn't reach it. Record the source version in `mod/UPSTREAM.md` and diff it on updates.
- [Labels are visible to every Herdr client and to `hc ls`] → They hold only task titles and short steps, never prompt bodies beyond 60 characters.
- [Hook latency] → 1-second budget, cached writes, exit 0 on any error.

## Migration Plan

Run `install.sh`; the stock `agents` mod stays installed. Rollback: run `uninstall.sh`, which restores the layout and the hook configs from their backups.

## Open Questions

- Should the "Older than 12h" threshold become a setting? It's a constant for now, and changing it later doesn't affect the specs.
