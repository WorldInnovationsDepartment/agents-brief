#!/usr/bin/env node
// Adds or removes the agents-brief hook entries in each agent's own config.
//   node scripts/hooks.mjs install   [claude] [codex] [agy]
//   node scripts/hooks.mjs uninstall [claude] [codex] [agy]
//   node scripts/hooks.mjs status
// With no agent names it does all three. Every file is backed up before it is changed,
// entries are found by the reporter's path, and running it twice changes nothing.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HOME = process.env.HOME || homedir();
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPORTER = join(ROOT, "reporter", "brief.mjs");
const MARK = "agents-brief/reporter/brief.mjs";
const BACKUPS = process.env.AGENTS_BRIEF_BACKUPS || join(HOME, ".config", "agents-brief", "backups");

const cmd = (agent) => `node --no-warnings '${REPORTER}' --from ${agent}`;
const handler = (agent) => ({ type: "command", command: cmd(agent), timeout: 3 });

export const TARGETS = {
  claude: {
    // Every Claude config folder in use: ~/.claude (plain `claude`), $CLAUDE_CONFIG_DIR (an alias
    // such as a shell alias), folders listed in $AGENTS_BRIEF_CLAUDE_DIRS, and any we installed into before.
    files: () => unique([
      join(HOME, ".claude"),
      process.env.CLAUDE_CONFIG_DIR,
      ...(process.env.AGENTS_BRIEF_CLAUDE_DIRS ?? "").split(":"),
    ].filter(Boolean).map((d) => join(d, "settings.json"))
      .concat(Object.keys(readManifest()).filter((f) => f.endsWith("/settings.json")))),
    events: ["SessionStart", "UserPromptSubmit", "PostToolUse", "Notification", "Stop"],
    // { hooks: { Event: [ { matcher?, hooks: [handler] } ] } }
    add(doc) {
      doc.hooks ??= {};
      for (const e of this.events) {
        const list = (doc.hooks[e] ??= []);
        if (!hasMark(list)) list.push(e === "PostToolUse" ? { matcher: "*", hooks: [handler("claude")] } : { hooks: [handler("claude")] });
      }
      return doc;
    },
    remove(doc) { return removeGrouped(doc, "hooks"); },
    has(doc) { return this.events.every((e) => hasMark(doc.hooks?.[e] ?? [])); },
  },
  codex: {
    files: () => [join(process.env.CODEX_HOME || join(HOME, ".codex"), "hooks.json")],
    events: ["SessionStart", "UserPromptSubmit", "PostToolUse", "PermissionRequest", "Stop"],
    add(doc) {
      doc.hooks ??= {};
      for (const e of this.events) {
        const list = (doc.hooks[e] ??= []);
        if (!hasMark(list)) list.push({ hooks: [handler("codex")] });
      }
      return doc;
    },
    remove(doc) { return removeGrouped(doc, "hooks"); },
    has(doc) { return this.events.every((e) => hasMark(doc.hooks?.[e] ?? [])); },
  },
  agy: {
    files: () => [join(HOME, ".gemini", "config", "hooks.json")],
    events: ["SessionStart", "PreInvocation", "PostToolUse", "Stop"],
    // Named hooks: { "agents-brief": { Event: [handler] | [ { matcher, hooks: [handler] } ] } }
    add(doc) {
      const own = {};
      for (const e of this.events) own[e] = e === "PostToolUse" ? [{ matcher: "*", hooks: [handler("agy")] }] : [handler("agy")];
      doc["agents-brief"] = own;
      return doc;
    },
    remove(doc) { delete doc["agents-brief"]; return doc; },
    has(doc) { return Boolean(doc["agents-brief"]); },
  },
};

function unique(list) {
  return [...new Set(list)];
}

function hasMark(list) {
  return JSON.stringify(list).includes(MARK);
}

function removeGrouped(doc, key) {
  for (const [e, list] of Object.entries(doc[key] ?? {})) {
    const kept = list.filter((g) => !JSON.stringify(g).includes(MARK));
    if (kept.length) doc[key][e] = kept;
    else delete doc[key][e];
  }
  if (doc[key] && !Object.keys(doc[key]).length) delete doc[key];
  return doc;
}

const MANIFEST = () => join(dirname(BACKUPS), "installed.json");
function readManifest() {
  try { return JSON.parse(readFileSync(MANIFEST(), "utf8")); } catch { return {}; }
}
function writeManifest(m) {
  mkdirSync(dirname(MANIFEST()), { recursive: true });
  writeFileSync(MANIFEST(), JSON.stringify(m, null, 2) + "\n");
}

function read(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

function backup(file) {
  if (!existsSync(file)) return null;
  mkdirSync(BACKUPS, { recursive: true });
  const name = file.replace(HOME, "~").replace(/[\/~]+/g, "_").replace(/^_/, "");
  const to = join(BACKUPS, `${name}.${new Date().toISOString().replace(/[:.]/g, "-")}`);
  copyFileSync(file, to);
  return to;
}

function write(file, doc, original) {
  const text = JSON.stringify(doc, null, 2) + "\n";
  if (text === original) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return true;
}

export function apply(action, agents) {
  const out = [];
  for (const a of agents) {
    const t = TARGETS[a];
    if (!t) throw new Error(`unknown agent: ${a}`);
    for (const file of t.files()) out.push(applyFile(action, a, t, file));
  }
  return out;
}


function applyFile(action, a, t, file) {
  const original = existsSync(file) ? readFileSync(file, "utf8") : null;
  const doc = read(file);
  if (action === "status") {
    return `${a}: ${t.has(doc) ? "installed" : "not installed"} (${file})`;
  }
  const next = action === "install" ? t.add(structuredClone(doc)) : t.remove(structuredClone(doc));
  if (JSON.stringify(next) === JSON.stringify(doc)) {
    return `${a}: already ${action === "install" ? "installed" : "removed"} (${file})`;
  }
  const saved = backup(file);
  const manifest = readManifest();
  if (action === "install" && saved && !manifest[file]) manifest[file] = saved;
  const before = action === "uninstall" ? manifest[file] : null;
  if (before && existsSync(before) && JSON.stringify(JSON.parse(readFileSync(before, "utf8"))) === JSON.stringify(next)) {
    // Back to exactly what was there before install, formatting included.
    copyFileSync(before, file);
  } else {
    write(file, next, original);
  }
  if (action === "uninstall") delete manifest[file];
  writeManifest(manifest);
  return `${a}: ${action === "install" ? "installed" : "removed"} (${file})${saved ? `, backup ${saved}` : ""}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [action = "status", ...rest] = process.argv.slice(2);
  if (!["install", "uninstall", "status"].includes(action)) {
    console.error("usage: hooks.mjs install|uninstall|status [claude] [codex] [agy]");
    process.exit(2);
  }
  const agents = rest.length ? rest : Object.keys(TARGETS);
  for (const line of apply(action, agents)) console.log(line);
  if (action === "install" && agents.includes("codex")) {
    console.log("codex: open Codex and approve the new hooks once with /hooks; Codex skips hooks it hasn't approved.");
  }
}
