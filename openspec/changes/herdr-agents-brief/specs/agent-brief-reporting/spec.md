# Spec Delta

## Purpose

Lets each agent session (Claude Code, Codex, agy) tell Herdr what it is working on, so the sidebar can show a task, a current step and a topic instead of a folder name and tab number.

## ADDED Requirements

### Requirement: Labels on the agent's own terminal
The reporter SHALL write the labels `brief.task`, `brief.step` and `brief.topic` on the Herdr terminal named by `HC_TERMINAL_ID`, and on no other terminal.

#### Scenario: Session inside Herdr
- **WHEN** a hook fires in a session whose environment has `HC_TERMINAL_ID=t12h`
- **THEN** the labels are set on terminal `t12h`

#### Scenario: Session outside Herdr
- **WHEN** a hook fires and `HC_TERMINAL_ID` is not set
- **THEN** the reporter exits successfully without writing anything

### Requirement: Task name from the agent's own title
The reporter SHALL set `brief.task` to the agent's own session title: Claude Code's latest `ai-title`, Codex's `thread_name`. When no title exists (including agy until a title source is found), it SHALL use the first user prompt, trimmed to 60 characters at a word boundary.

#### Scenario: Claude session with an ai-title
- **WHEN** the session log's latest `ai-title` is "Herdr desktop agents pane plugins"
- **THEN** `brief.task` is "Herdr desktop agents pane plugins"

#### Scenario: Title changes later
- **WHEN** the agent writes a newer title
- **THEN** the next hook replaces `brief.task` with it

#### Scenario: No title yet
- **WHEN** no title exists and the first prompt is "lets implement our own plugin like you proposed custom and make it a repo"
- **THEN** `brief.task` is that prompt cut to at most 60 characters, ending on a whole word

### Requirement: Current step
The reporter SHALL set `brief.step` to a short phrase for the latest tool call (verb and target, e.g. "reading herdr.d.ts", "running tests"), and, when the agent asks the user something, to "asks: " followed by the question trimmed to 60 characters.

#### Scenario: Tool call
- **WHEN** the agent reads the file `/x/y/herdr.d.ts`
- **THEN** `brief.step` is "reading herdr.d.ts"

#### Scenario: Agent asks the user
- **WHEN** the agent emits a notification or question "Publish now or schedule?"
- **THEN** `brief.step` is "asks: Publish now or schedule?"

### Requirement: Topic from paths
The reporter SHALL set `brief.topic` to the first top-level folder of the knowledge base that the session touches (for example `Projects/Music/...` gives "Music", `Projects/Work/...` gives "Work", `Journal/...` gives "Plan"), and otherwise to the repo name of the session's working folder. Once set from a vault folder, the topic SHALL NOT change for that session.

#### Scenario: Vault session touching music notes
- **WHEN** a session in the knowledge base first edits `Projects/Music/Tracks/song.md`
- **THEN** `brief.topic` is "Music" and stays "Music" after it later reads `Journal/Weeks/2026-W50.md`

#### Scenario: Session in a code repo
- **WHEN** a session works in `~/work/acme/app-acme`
- **THEN** `brief.topic` is "app-acme"

### Requirement: Never block the agent
The reporter SHALL finish within 1 second, SHALL exit with status 0 on any error, and SHALL write nothing to the agent's output, so a failure never stops or slows the agent.

#### Scenario: Herdr core not running
- **WHEN** `hc label` fails because herdr-core is down
- **THEN** the hook exits 0 and the agent continues normally

### Requirement: One script for all agents
The same reporter SHALL serve Claude Code, Codex and agy, selected by an argument naming the agent, and SHALL produce the same labels for the same facts whichever agent reports them.

#### Scenario: Same step from two agents
- **WHEN** a Codex session and a Claude session each run a shell command `npm test`
- **THEN** both terminals get `brief.step` = "running npm test"
