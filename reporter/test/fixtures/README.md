# Hook payload fixtures

Captured from real sessions on 2026-12-08 (home folder replaced by `/Users/me`, long outputs cut):

1. `claude-UserPromptSubmit`, `claude-PostToolUse`, `claude-Stop`: Claude Code 2.x, print mode.
2. `agy-SessionStart`, `agy-PreInvocation`, `agy-PostInvocation`, `agy-PostToolUse`, `agy-Stop`: agy 1.5.26, print mode.

Written by hand from each tool's documented field names, not captured:

1. `claude-Notification`: print mode never asks the user anything.
2. `codex-*`: Codex 0.174 couldn't run a session (the workspace was out of credits). Its binary uses the same field names as Claude Code (`session_id`, `transcript_path`, `tool_name`, `tool_input`, `last_assistant_message`). Replace these with captured payloads when Codex runs again.
