#!/usr/bin/env node
// Puts the agents-brief mod into the Herdr desktop app, or takes it out.
//   node scripts/mod.mjs install     link mods/agents-brief → <repo>/mod, show it in the
//                                    active layout's "agents" block
//   node scripts/mod.mjs uninstall   put the block's previous mod back, remove the link
//   node scripts/mod.mjs status
// The block's previous content is kept in ~/.config/agents-brief/installed.json.

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HOME = process.env.HOME || homedir();
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const APP = process.env.HERDR_APP_HOME || join(HOME, ".config", "herdr-app");
const LINK = join(APP, "mods", "agents-brief");
const STATE = join(process.env.AGENTS_BRIEF_HOME || join(HOME, ".config", "agents-brief"), "layout.json");
const BLOCK = "agents";
const SHIPPED = new Set(["main", "terminals", "win98"]);
const OURS = { mod: "agents-brief" };

/** The node with this id in a layout tree, or null. */
export function findBlock(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) {
    const f = findBlock(c, id);
    if (f) return f;
  }
  return null;
}

/** A copy of the tree with the block's content replaced; null when there is no such block. */
export function withContent(tree, id, content) {
  const copy = structuredClone(tree);
  const block = findBlock(copy, id);
  if (!block) return null;
  block.content = content;
  return copy;
}

function app(...args) {
  return execFileSync("herdr-app", args, { encoding: "utf8", timeout: 10000 });
}

function activeLayout() {
  try { return JSON.parse(app("status")).layout || "main"; } catch { return "main"; }
}

function readState() {
  try { return JSON.parse(readFileSync(STATE, "utf8")); } catch { return null; }
}

function writeState(s) {
  mkdirSync(dirname(STATE), { recursive: true });
  if (s) writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n");
  else if (existsSync(STATE)) unlinkSync(STATE);
}

function linked() {
  try { return lstatSync(LINK).isSymbolicLink() && readlinkSync(LINK) === join(ROOT, "mod"); } catch { return false; }
}

function install() {
  const out = [];
  if (!linked()) {
    if (existsSync(LINK)) throw new Error(`${LINK} exists and is not our link; move it away first`);
    mkdirSync(dirname(LINK), { recursive: true });
    symlinkSync(join(ROOT, "mod"), LINK);
    out.push(`linked ${LINK} -> ${join(ROOT, "mod")}`);
  } else out.push(`already linked ${LINK}`);

  const name = activeLayout();
  if (SHIPPED.has(name)) throw new Error(`the active layout "${name}" is one of Herdr's own; switch to a personal layout (Settings > Layouts, or copy one) and run install again`);
  const file = join(APP, "layouts", `${name}.json`);
  const tree = JSON.parse(readFileSync(file, "utf8"));
  const block = findBlock(tree, BLOCK);
  if (!block) throw new Error(`layout "${name}" has no "${BLOCK}" block`);
  if (block.content?.mod === OURS.mod) {
    out.push(`layout "${name}" already shows agents-brief`);
    return out;
  }
  const backup = `${file}.agents-brief-backup`;
  copyFileSync(file, backup);
  writeState({ layout: name, block: BLOCK, previous: block.content ?? null, backup });
  app("do", "layout.set", JSON.stringify({ layout: withContent(tree, BLOCK, OURS) }));
  out.push(`layout "${name}": block "${BLOCK}" now shows agents-brief (was ${JSON.stringify(block.content)}), backup ${backup}`);
  return out;
}

function uninstall() {
  const out = [];
  const s = readState();
  if (s) {
    const file = join(APP, "layouts", `${s.layout}.json`);
    const tree = JSON.parse(readFileSync(file, "utf8"));
    const next = withContent(tree, s.block, s.previous);
    if (next && s.layout === activeLayout()) app("do", "layout.set", JSON.stringify({ layout: next }));
    else if (next) writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
    writeState(null);
    out.push(`layout "${s.layout}": block "${s.block}" shows ${JSON.stringify(s.previous)} again`);
  } else out.push("layout: nothing to restore");
  if (linked()) {
    unlinkSync(LINK);
    out.push(`removed ${LINK}`);
  }
  return out;
}

function status() {
  const s = readState();
  return [`link: ${linked() ? "yes" : "no"} (${LINK})`, `layout: ${s ? `"${s.layout}" block "${s.block}" shows agents-brief` : "not changed"}`];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const action = process.argv[2] ?? "status";
  const fn = { install, uninstall, status }[action];
  if (!fn) {
    console.error("usage: mod.mjs install|uninstall|status");
    process.exit(2);
  }
  try {
    for (const line of fn()) console.log(line);
  } catch (e) {
    console.error(`agents-brief: ${e.message}`);
    process.exit(1);
  }
}
