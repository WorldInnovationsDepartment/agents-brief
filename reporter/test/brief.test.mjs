// Runs brief.mjs as the agents do, with a fake `hc` that records its arguments.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BRIEF = join(import.meta.dirname, "..", "brief.mjs");
const FIX = join(import.meta.dirname, "fixtures");

function setup(hcBody = 'printf "%s\\n" "$@" >> "$HC_LOG"') {
  const dir = mkdtempSync(join(tmpdir(), "brief-test-"));
  const hc = join(dir, "hc");
  writeFileSync(hc, `#!/bin/sh\n${hcBody}\n`);
  chmodSync(hc, 0o755);
  const log = join(dir, "hc.log");
  const env = {
    PATH: process.env.PATH, HOME: dir,
    HC_TERMINAL_ID: "t7", AGENTS_BRIEF_HC: hc, HC_LOG: log,
    AGENTS_BRIEF_CACHE: join(dir, "cache"), CODEX_HOME: join(dir, "codex"),
  };
  return { dir, env, log, calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
}

function run(agent, payload, env) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [BRIEF, "--from", agent], { input: typeof payload === "string" ? payload : JSON.stringify(payload), env, encoding: "utf8", timeout: 5000 });
  return { ...r, ms: Date.now() - t0 };
}

const fx = (n) => JSON.parse(readFileSync(join(FIX, `${n}.json`), "utf8"));

test("Session outside Herdr: nothing written, exit 0, no output", () => {
  const s = setup();
  delete s.env.HC_TERMINAL_ID;
  const r = run("claude", fx("claude-PostToolUse"), s.env);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
  assert.deepEqual(s.calls(), []);
});

test("Session inside Herdr: labels go to $HC_TERMINAL_ID only", () => {
  const s = setup();
  const r = run("claude", { ...fx("claude-PostToolUse"), cwd: "/tmp/app" }, s.env);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
  const c = s.calls();
  assert.equal(c[0], "label");
  assert.equal(c[1], "t7");
  assert.ok(c.includes("brief.step=reading README.md"), c.join("|"));
  assert.ok(c.includes("brief.topic=app"), c.join("|"));
});

test("unchanged labels are not written again", () => {
  const s = setup();
  run("claude", fx("claude-PostToolUse"), s.env);
  const n = s.calls().length;
  run("claude", fx("claude-PostToolUse"), s.env);
  assert.equal(s.calls().length, n);
});

test("Claude title is read from the transcript", () => {
  const s = setup();
  const transcript = join(s.dir, "t.jsonl");
  writeFileSync(transcript, [JSON.stringify({ type: "user" }), JSON.stringify({ type: "ai-title", aiTitle: "Herdr desktop agents pane plugins" })].join("\n"));
  run("claude", { ...fx("claude-UserPromptSubmit"), transcript_path: transcript }, s.env);
  assert.ok(s.calls().includes("brief.task=Herdr desktop agents pane plugins"), s.calls().join("|"));
});

test("Codex title is read from session_index.jsonl", () => {
  const s = setup();
  const p = fx("codex-UserPromptSubmit");
  spawnSync("mkdir", ["-p", s.env.CODEX_HOME]);
  writeFileSync(join(s.env.CODEX_HOME, "session_index.jsonl"), JSON.stringify({ id: p.session_id, thread_name: "Review music video generation" }) + "\n");
  run("codex", p, s.env);
  assert.ok(s.calls().includes("brief.task=Review music video generation"), s.calls().join("|"));
});

test("agy: prints {} for its hook protocol and uses its title", async () => {
  const s = setup();
  const { DatabaseSync } = await import("node:sqlite");
  const dbPath = join(s.dir, "cs.db");
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE conversation_summaries (conversation_id text, title text)");
  db.prepare("INSERT INTO conversation_summaries VALUES (?, ?)").run("82580173-657b-495f-aee5-d13f1cd84ad4", "Fix tile cache bug");
  db.close();
  const r = run("agy", fx("agy-PreInvocation"), { ...s.env, AGENTS_BRIEF_AGY_DB: dbPath });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "{}");
  assert.equal(r.stderr, "");
  assert.ok(s.calls().includes("brief.task=Fix tile cache bug"), s.calls().join("|"));
});

test("agy without a title falls back to the prompt", () => {
  const s = setup();
  run("agy", fx("agy-PreInvocation"), { ...s.env, AGENTS_BRIEF_AGY_DB: join(s.dir, "missing.db") });
  assert.ok(s.calls().includes("brief.task=Read the file README.md and reply with its first heading"), s.calls().join("|"));
});

test("Herdr core not running: hc fails, hook still exits 0", () => {
  const s = setup('echo "no herdr server" >&2; exit 1');
  const r = run("claude", fx("claude-PostToolUse"), s.env);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

test("a hanging hc can't hold the agent past 1 second", () => {
  const s = setup("sleep 5");
  const r = run("codex", fx("codex-PostToolUse"), s.env);
  assert.equal(r.status, 0);
  assert.ok(r.ms < 1500, `took ${r.ms} ms`);
});

test("garbage on stdin or an unknown agent: exit 0, nothing written", () => {
  const s = setup();
  assert.equal(run("claude", "not json", s.env).status, 0);
  assert.equal(run("cursor", fx("claude-Stop"), s.env).status, 0);
  assert.deepEqual(s.calls(), []);
});
