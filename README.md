<p align="center"><img src="assets/icon.svg" width="88" alt="agents-brief"></p>

<h1 align="center">agents-brief</h1>

<p align="center">A sidebar for <a href="https://herdr.dev">Herdr</a> that names each AI agent by its task and shows the ones waiting for you first.<br>Works with Claude Code, Codex and agy.</p>

```text
v Needs you 1
  [C] Blog: launch post               2m  !
      blog · asks: Publish now or schedule?
v Working 2
  [C] Sidebar mod research            1m
      notes · reading herdr.d.ts
  [X] Map: tile cache bug            21m
      map · running npm test
v Done 1
  [A] Budget: December categories     8m
Idle 6
  v Music 3
  > Work 2
> Older than 12h 14           settle all
```

The stock sidebar shows `my-repo · 7` for every agent. This one shows the **task**, the **current step** and the **topic**. Agents are sorted by what they need from you, and the Dock badge counts the ones waiting. The agent's icon is the only sign of which agent runs a row.

## Install

Requires Herdr desktop and Node 22+.

```bash
git clone https://github.com/WorldInnovationsDepartment/agents-brief && cd agents-brief
./install.sh            # sidebar + hooks for Claude Code, Codex and agy
./install.sh claude     # or just one agent
./uninstall.sh          # everything back as it was
```

Codex runs new hooks only after you approve them once: open Codex and run `/hooks`.

## How it works

```text
agent hook --> reporter/brief.mjs --> hc label $HC_TERMINAL_ID --> mod/ draws the sidebar
```

1. **Reporter.** A hook runs `reporter/brief.mjs` on each prompt, tool call and stop. It sets three labels on the agent's own terminal:
   1. `brief.task`: the agent's own session title, or else the first prompt.
   2. `brief.step`: what the agent is doing now, for example "running npm test", "asks: …" or "finished".
   3. `brief.topic`: the notes folder the session works in, or else the repo name.

   A run takes about 40 ms and never fails the agent.
2. **Mod.** `mod/` reads those labels and groups agents under Needs you, Working, Done and Idle. Idle agents are grouped by topic, and idle agents older than 12 hours fold into one group with **settle all**.

The installer backs up every file it touches to `~/.config/agents-brief/`. Running it twice changes nothing.

## Topics

Copy `reporter/topics.json` to `~/.config/agents-brief/topics.json` and point `root` at your notes folder. With `{ "prefix": "Projects/*", "topic": "$1" }`, the folder `Projects/Music/…` becomes the topic **Music**. The next hook run picks up changes.

## Develop

```bash
npm test         # reporter, installer and sidebar rules
npm run check    # herdr-app check on the mod
```

The installer links `mod/` into Herdr, so saving a file there reloads the sidebar. Set `AGENTS_BRIEF_DEBUG=1` to print reporter errors. Specs and design notes are in `openspec/`.

## License

MIT, except `mod/main.js`, which started as a copy of Herdr's shipped `agents` mod and keeps Herdr's terms (see `mod/UPSTREAM.md`).
