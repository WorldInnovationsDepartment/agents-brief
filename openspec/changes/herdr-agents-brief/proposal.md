# Proposal

## Why

The Herdr desktop app's agents sidebar names each row by its space and tab number ("knowledge_base · 7"). With 20+ agents, most started from the same knowledge-base folder, there is no way to tell what each one is doing or which ones need attention. Claude Code, Codex and agy already know a task name and their current step; Herdr never sees it.

## What Changes

- A hook script, shared by Claude Code, Codex and agy, that publishes each session's task name, current step and topic as labels on its Herdr terminal.
- A new Herdr desktop mod, `agents-brief`, that replaces the stock agents sidebar in the user's layout:
  - each row shows the agent's icon (the only sign of which agent runs it), its task name and time in state, with a second line for topic and current step;
  - sections in this order: Needs you, Working, Done (unread), Idle grouped by topic;
  - idle agents older than 12 hours fold into one group with a "settle all" action;
  - the Dock badge shows how many agents need the user.
- An install script that links the mod into `~/.config/herdr-app/mods/` and adds one hook entry per agent, without touching Herdr's own integration files.
- Nothing changes in Herdr's shipped mods; the stock `agents` mod stays available.

## Capabilities

### New Capabilities
- `agent-brief-reporting`: how an agent session publishes its task, step and topic to its Herdr terminal, for Claude Code, Codex and agy.
- `agents-sidebar`: what the sidebar shows, in what order, and the actions it offers (settle, badge, navigation order).

### Modified Capabilities

None.

## Impact

- New repo: `~/my/projects/herdr-mods/agents-brief` (mod source, hook script, install script, tests).
- User config touched by the installer: `~/.config/herdr-app/mods/agents-brief` (link), the layout's sidebar block, `~/.claude-work/settings.json` hooks, `~/.codex/hooks.json` (new entry beside Herdr's), agy's hook config.
- Runtime dependencies: Node 22 (hook script), `hc` and `herdr-app` CLIs. No network access, no model calls.
