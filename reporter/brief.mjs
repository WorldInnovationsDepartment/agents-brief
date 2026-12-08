#!/usr/bin/env node
// agents-brief reporter: run from an agent's hooks as
//   node brief.mjs --from claude|codex|agy
// It reads the hook payload on stdin and labels this Herdr terminal ($HC_TERMINAL_ID)
// with brief.task, brief.step and brief.topic. It never fails the agent: any error, a
// missing terminal or a slow Herdr ends in exit 0, and it prints nothing (agy gets "{}").

import { execFile } from "node:child_process";
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENTS, claudeTitle, codexTitle, normalize, reduce, repoName } from "./lib.mjs";

const BUDGET_MS = 900;
const HERE = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const agent = args[args.indexOf("--from") + 1];

// The hook protocol answer: agy parses stdout as a JSON object; the others want nothing.
function finish() {
  if (agent === "agy") process.stdout.write("{}");
  process.exit(0);
}
setTimeout(finish, BUDGET_MS).unref();

main().catch((e) => {
  if (process.env.AGENTS_BRIEF_DEBUG) process.stderr.write(`agents-brief: ${e?.stack ?? e}\n`);
}).finally(finish);

async function main() {
  const terminal = process.env.HC_TERMINAL_ID;
  const input = await readStdin();
  if (!terminal || !AGENTS.includes(agent)) return;
  const payload = JSON.parse(input || "{}");
  const ev = normalize(agent, payload);

  const home = process.env.HOME || homedir();
  const own = join(home, ".config", "agents-brief", "topics.json");
  const config = JSON.parse(readFileSync(process.env.AGENTS_BRIEF_TOPICS || (existsSync(own) ? own : join(HERE, "topics.json")), "utf8"));
  const cacheFile = join(process.env.AGENTS_BRIEF_CACHE || join(tmpdir(), "agents-brief"), `${terminal.replace(/[^\w.-]/g, "_")}.json`);
  const prev = readJson(cacheFile);

  // Titles cost a file read: look only when a turn starts or ends, or when there is none yet.
  const needTitle = ["start", "prompt", "stop"].includes(ev.event) || !prev?.labels?.["brief.task"] || prev?.sessionId !== ev.sessionId;
  const title = needTitle ? await readTitle(ev, home) : prev?.title ?? null;

  const { state, labels } = reduce(prev, ev, { title, config, home, repoOf: (cwd) => repoName(cwd, existsSync) });
  state.title = title;
  writeJson(cacheFile, state);

  if (Object.keys(labels).length) await label(terminal, labels);
}

function readStdin() {
  return new Promise((done) => {
    if (process.stdin.isTTY) return done("");
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (data += c));
    process.stdin.on("end", () => done(data));
    process.stdin.on("error", () => done(data));
  });
}

async function readTitle(ev, home) {
  try {
    if (ev.agent === "claude" && ev.transcript) return claudeTitle(tail(ev.transcript, 512 * 1024)) ?? claudeTitle(readFileSync(ev.transcript, "utf8"));
    if (ev.agent === "codex" && ev.sessionId) {
      const index = join(process.env.CODEX_HOME || join(home, ".codex"), "session_index.jsonl");
      return codexTitle(tail(index, 256 * 1024), ev.sessionId);
    }
    if (ev.agent === "agy" && ev.sessionId) return await agyTitle(ev.sessionId, home);
  } catch { /* no title: the first prompt stands in */ }
  return null;
}

/** The end of a file, at most `bytes` long. */
function tail(path, bytes) {
  const fd = openSync(path, "r");
  try {
    const size = fstatSync(fd).size;
    const len = Math.min(size, bytes);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/** agy's own title for a conversation, from its summaries database (read-only). */
async function agyTitle(id, home) {
  // node:sqlite warns that it is experimental on Node 22: keep the agent's stderr clean.
  process.removeAllListeners("warning");
  const { DatabaseSync } = await import("node:sqlite");
  const path = process.env.AGENTS_BRIEF_AGY_DB || join(home, ".gemini/antigravity-cli/conversation_summaries.db");
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const row = db.prepare("SELECT title FROM conversation_summaries WHERE conversation_id = ?").get(id);
    return row?.title || null;
  } finally {
    db.close();
  }
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}`;
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, path);
}

function label(terminal, labels) {
  const hc = process.env.AGENTS_BRIEF_HC || "hc";
  const pairs = Object.entries(labels).map(([k, v]) => `${k}=${String(v).replace(/[\r\n]+/g, " ")}`);
  return new Promise((done) => {
    execFile(hc, ["label", terminal, ...pairs], { timeout: BUDGET_MS - 100 }, () => done());
  });
}
