import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  normalize, trimWords, stepPhrase, toolPaths, nextTopic, vaultTopic, repoName,
  claudeTitle, codexTitle, taskName, reduce, lastQuestion,
} from "../lib.mjs";

const FIX = join(import.meta.dirname, "fixtures");
const fx = (n) => JSON.parse(readFileSync(join(FIX, `${n}.json`), "utf8"));
const HOME = "/Users/me";
const VAULT = `${HOME}/notes`;
const config = JSON.parse(readFileSync(join(import.meta.dirname, "..", "topics.json"), "utf8"));
const repoOf = (cwd) => cwd.split("/").at(-1);

// ------------------------------------------------ adapters (2.1)

test("claude fixtures normalise to the common event", () => {
  const p = normalize("claude", fx("claude-UserPromptSubmit"));
  assert.equal(p.event, "prompt");
  assert.equal(p.prompt, "Read README.md and reply with its first heading only.");
  assert.match(p.sessionId, /^a13a5ef4/);
  const t = normalize("claude", fx("claude-PostToolUse"));
  assert.equal(t.event, "tool");
  assert.equal(t.tool.name, "Read");
  assert.equal(normalize("claude", fx("claude-Stop")).event, "stop");
  const n = normalize("claude", fx("claude-Notification"));
  assert.equal(n.event, "ask");
  assert.equal(n.question, "Claude needs your permission to use Bash");
});

test("codex fixtures normalise to the common event", () => {
  assert.equal(normalize("codex", fx("codex-UserPromptSubmit")).event, "prompt");
  const t = normalize("codex", fx("codex-PostToolUse"));
  assert.deepEqual(t.tool, { name: "Bash", input: { command: "npm test" } });
  const s = normalize("codex", fx("codex-Stop"));
  assert.equal(s.question, "Should I also clear the old cache directory?");
  assert.equal(normalize("codex", fx("codex-PermissionRequest")).question, "approve running rm -rf .cache");
});

test("agy fixtures normalise to the common event", () => {
  assert.equal(normalize("agy", fx("agy-SessionStart")).event, "start");
  const first = normalize("agy", fx("agy-PreInvocation"));
  assert.equal(first.event, "prompt");
  assert.equal(first.sessionId, "82580173-657b-495f-aee5-d13f1cd84ad4");
  const t = normalize("agy", fx("agy-PostToolUse"));
  assert.equal(t.tool.name, "read_file");
  assert.equal(stepPhrase(t.tool), "reading README.md");
  assert.equal(normalize("agy", fx("agy-Stop")).event, "stop");
});

test("an unknown agent is refused", () => {
  assert.throws(() => normalize("cursor", {}));
});

// ------------------------------------------------ task (2.2)

test("Claude task: the latest ai-title wins", () => {
  const log = [
    JSON.stringify({ type: "user", message: "hi" }),
    JSON.stringify({ type: "ai-title", aiTitle: "First guess" }),
    JSON.stringify({ type: "ai-title", aiTitle: "Herdr desktop agents pane plugins" }),
  ].join("\n");
  assert.equal(claudeTitle(log), "Herdr desktop agents pane plugins");
  assert.equal(claudeTitle('{"type":"ai-ti'), null);
});

test("Codex task: thread_name for this session, latest entry", () => {
  const idx = [
    { id: "a", thread_name: "Other" },
    { id: "s1", thread_name: "Old name" },
    { id: "s1", thread_name: "Review music video generation" },
  ].map((o) => JSON.stringify(o)).join("\n");
  assert.equal(codexTitle(idx, "s1"), "Review music video generation");
  assert.equal(codexTitle(idx, "zz"), null);
});

test("No title yet: the first prompt cut to 60 characters on a whole word", () => {
  const p = "lets implement our own plugin like you proposed custom and make it a repo";
  const t = taskName(null, p);
  assert.ok(t.length <= 60, t);
  assert.ok(p.startsWith(t));
  assert.equal(t, "lets implement our own plugin like you proposed custom and");
});

test("trimWords keeps short text and flattens lines", () => {
  assert.equal(trimWords("a\n  b"), "a b");
  assert.equal(trimWords("x".repeat(70)).length, 60);
});

test("Title changes later: the next event replaces brief.task", () => {
  const ev = normalize("claude", fx("claude-UserPromptSubmit"));
  const a = reduce(null, ev, { title: "First guess", config, home: HOME, repoOf });
  assert.equal(a.labels["brief.task"], "First guess");
  const b = reduce(a.state, normalize("claude", fx("claude-Stop")), { title: "Better name", config, home: HOME, repoOf });
  assert.equal(b.labels["brief.task"], "Better name");
});

// ------------------------------------------------ step (2.3)

test("Tool call: reading herdr.d.ts", () => {
  assert.equal(stepPhrase({ name: "Read", input: { file_path: "/x/y/herdr.d.ts" } }), "reading herdr.d.ts");
});

test("Same step from two agents: running npm test", () => {
  const codex = normalize("codex", fx("codex-PostToolUse"));
  const claude = normalize("claude", { hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "npm test" } });
  assert.equal(stepPhrase(codex.tool), "running npm test");
  assert.equal(stepPhrase(claude.tool), "running npm test");
  assert.equal(stepPhrase({ name: "shell", input: { command: ["bash", "-lc", "npm test"] } }), "running npm test");
});

test("Agent asks the user: asks: <question>", () => {
  const ev = normalize("claude", { hook_event_name: "Notification", message: "Publish now or schedule?" });
  const r = reduce(null, ev, { title: null, config, home: HOME, repoOf });
  assert.equal(r.labels["brief.step"], "asks: Publish now or schedule?");
  assert.equal(lastQuestion("Done.\n\n**Publish now or schedule?**"), "Publish now or schedule?");
  assert.equal(lastQuestion("All done."), null);
});

test("other step phrases", () => {
  assert.equal(stepPhrase({ name: "Edit", input: { file_path: "/a/b.md" } }), "editing b.md");
  assert.equal(stepPhrase({ name: "apply_patch", input: { input: "*** Begin Patch\n*** Update File: src/x.ts\n" } }), "editing x.ts");
  assert.equal(stepPhrase({ name: "Grep", input: { pattern: "setBadge" } }), "searching setBadge");
  assert.equal(stepPhrase({ name: "WebFetch", input: { url: "https://herdr.dev/app" } }), "browsing herdr.dev");
  assert.equal(stepPhrase({ name: "mcp__claude_ai_Notion__notion-search", input: {} }), "using notion search");
  assert.equal(stepPhrase({ name: "run_command", input: { CommandLine: "git status" } }), "running git status");
});

// ------------------------------------------------ topic (2.4)

test("Vault session touching music notes: Music, and it sticks", () => {
  const cwd = VAULT;
  let s = nextTopic(null, { cwd, tool: null }, config, HOME, repoOf);
  assert.deepEqual(s, { topic: "notes", sticky: false });
  s = nextTopic(s, { cwd, tool: { name: "Edit", input: { file_path: `${VAULT}/Projects/Music/Tracks/song.md` } } }, config, HOME, repoOf);
  assert.deepEqual(s, { topic: "Music", sticky: true });
  s = nextTopic(s, { cwd, tool: { name: "Read", input: { file_path: `${VAULT}/Journal/Weeks/2026-W50.md` } } }, config, HOME, repoOf);
  assert.equal(s.topic, "Music");
});

test("relative paths inside the vault count too", () => {
  const s = nextTopic(null, { cwd: VAULT, tool: { name: "Read", input: { file_path: "Journal/Weeks/2026-W50.md" } } }, config, HOME, repoOf);
  assert.deepEqual(s, { topic: "Plan", sticky: true });
});

test("root files and ignored folders give no topic", () => {
  const v = config.vaults[0];
  assert.equal(vaultTopic(v, "log.md"), null);
  assert.equal(vaultTopic(v, "Templates/Week.md"), null);
  assert.equal(vaultTopic(v, "Knowledge/AI/x.md"), "Knowledge");
  assert.equal(vaultTopic(v, "Projects/Work/Clients/Acme/INBOX.md"), "Work");
});

test("Session in a code repo: the repo name", () => {
  const cwd = `${HOME}/work/acme/app-acme`;
  const s = nextTopic(null, { cwd, tool: null }, config, HOME, (c) => repoName(c, (p) => p === `${cwd}/.git`));
  assert.deepEqual(s, { topic: "app-acme", sticky: false });
  assert.equal(repoName(`${cwd}/src/api`, (p) => p === `${cwd}/.git`), "app-acme");
  assert.equal(repoName("/tmp/x", () => false), "x");
});

test("toolPaths finds agy and Codex paths", () => {
  assert.deepEqual(toolPaths({ name: "read_file", input: { Path: "/a/b" } }), ["/a/b"]);
  assert.deepEqual(toolPaths({ name: "apply_patch", input: "*** Add File: n.md\n" }), ["n.md"]);
});

// ------------------------------------------------ change detection

test("reduce reports only changed labels and starts over for a new session", () => {
  const ev = { agent: "claude", event: "tool", sessionId: "s1", cwd: "/r/app", tool: { name: "Read", input: { file_path: "/r/app/a.ts" } } };
  const a = reduce(null, ev, { title: "T", config, home: HOME, repoOf });
  assert.deepEqual(a.labels, { "brief.task": "T", "brief.step": "reading a.ts", "brief.topic": "app" });
  const b = reduce(a.state, ev, { title: "T", config, home: HOME, repoOf });
  assert.deepEqual(b.labels, {});
  const c = reduce(b.state, { ...ev, sessionId: "s2" }, { title: null, config, home: HOME, repoOf });
  assert.equal(c.state.sessionId, "s2");
  assert.equal(c.state.firstPrompt, undefined);
});
