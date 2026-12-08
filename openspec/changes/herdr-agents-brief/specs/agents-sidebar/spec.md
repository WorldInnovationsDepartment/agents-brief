# Spec Delta

## Purpose

Shows every agent in the Herdr desktop app so the user can see at a glance what needs them, what is running and what each agent is about, using the labels published by agent-brief-reporting.

## ADDED Requirements

### Requirement: Sections by urgency
The sidebar SHALL list agents in four sections, in this order: Needs you (status blocked), Working, Done (status done, not yet looked at), Idle. Each section header SHALL show its count, and an empty section SHALL be hidden.

#### Scenario: Mixed statuses
- **WHEN** there are 1 blocked, 3 working, 2 done and 26 idle agents
- **THEN** the sidebar shows "Needs you 1", "Working 3", "Done 2" and "Idle 26" in that order

#### Scenario: Nothing needs the user
- **WHEN** no agent is blocked
- **THEN** no "Needs you" header is shown

### Requirement: Row content
Each row SHALL show the agent's program icon, its task name and the time since its status last changed. The agent's name (Claude, Codex, agy) SHALL NOT appear as text. A second, dimmed line SHALL show the topic and the current step, separated by " · ".

#### Scenario: Labelled agent
- **WHEN** a Claude agent has `brief.task`="Herdr sidebar mod research", `brief.topic`="kb", `brief.step`="reading herdr.d.ts", working for 1 minute
- **THEN** its row shows the Claude icon, "Herdr sidebar mod research", "1m", and below "kb · reading herdr.d.ts"

### Requirement: Fallback without labels
For an agent without `brief.task`, the row SHALL use the tab's name if someone named it, else the terminal title the program set, else the space name. It SHALL never show a bare tab number.

#### Scenario: Unlabelled agent in an unnamed tab
- **WHEN** an agent has no labels, its tab is unnamed and its terminal title is empty
- **THEN** the row shows the space name, e.g. "knowledge_base", without "· 7"

### Requirement: Idle grouped by topic
Within Idle, agents SHALL be grouped by `brief.topic` (unlabelled agents by space name) into foldable groups ordered by most recent activity. Folding state SHALL persist across app restarts.

#### Scenario: Folding a topic
- **WHEN** the user folds "Work" and restarts Herdr
- **THEN** "Work" is still folded and shows its count

### Requirement: Stale agents fold away
Idle agents whose status has not changed for more than 12 hours SHALL appear only in one folded "Older than 12h" group with its count. The group SHALL offer "settle all", which settles every tab in it; a settled tab SHALL disappear from the sidebar until it is shown again or one of its agents needs the user.

#### Scenario: Settle all
- **WHEN** 14 agents are idle for more than 12 hours and the user clicks "settle all"
- **THEN** their tabs are settled and the group disappears

#### Scenario: Settled agent needs the user
- **WHEN** an agent in a settled tab becomes blocked
- **THEN** it appears again under "Needs you"

### Requirement: Navigation and selection
Clicking a row SHALL show that agent's terminal. The sidebar SHALL publish its row order so the app's next and previous agent commands follow the order on screen.

#### Scenario: Next agent
- **WHEN** the user runs the next-agent command from the first "Working" row
- **THEN** focus moves to the second row as shown in the sidebar

### Requirement: Dock badge
The app icon badge SHALL show the number of agents that need the user, and SHALL be cleared when that number is zero.

#### Scenario: Two blocked agents
- **WHEN** two agents are blocked
- **THEN** the Dock icon shows "2"

#### Scenario: All handled
- **WHEN** no agent is blocked
- **THEN** the Dock icon has no badge

### Requirement: Live updates
The sidebar SHALL reflect a change of status or labels within 2 seconds, without the user doing anything.

#### Scenario: New step
- **WHEN** an agent's `brief.step` changes to "running tests"
- **THEN** its row shows "running tests" within 2 seconds
