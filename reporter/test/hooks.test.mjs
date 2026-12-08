// scripts/hooks.mjs against a throwaway HOME.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOOKS = join(import.meta.dirname, "..", "..", "scripts", "hooks.mjs");

function home() {
  const h = mkdtempSync(join(tmpdir(), "hooks-home-"));
  mkdirSync(join(h, ".claude"), { recursive: true });
  mkdirSync(join(h, ".codex"), { recursive: true });
  mkdirSync(join(h, ".gemini", "config"), { recursive: true });
  // Existing content, deliberately not in our formatting.
  writeFileSync(join(h, ".claude", "settings.json"), '{"model":"opus","hooks":{"Stop":[{"hooks":[{"type":"command","command":"other"}]}]}}');
  writeFileSync(join(h, ".codex", "hooks.json"), '{\n  "hooks": {\n    "SessionStart": [{"hooks": [{"command": "bash herdr-agent-state.sh session", "type": "command"}]}]\n  }\n}');
  writeFileSync(join(h, ".gemini", "config", "hooks.json"), '{"herdr":{"PreInvocation":[{"command":"bash herdr.sh","type":"command"}]}}');
  return h;
}
const run = (h, ...a) => spawnSync(process.execPath, [HOOKS, ...a], { env: { PATH: process.env.PATH, HOME: h }, encoding: "utf8" });
const files = (h) => [join(h, ".claude", "settings.json"), join(h, ".codex", "hooks.json"), join(h, ".gemini", "config", "hooks.json")];

test("install adds our entries beside the existing ones, once", () => {
  const h = home();
  assert.equal(run(h, "install").status, 0);
  const once = files(h).map((f) => readFileSync(f, "utf8"));
  assert.equal(run(h, "install").status, 0);
  assert.deepEqual(files(h).map((f) => readFileSync(f, "utf8")), once);
  const claude = JSON.parse(once[0]);
  assert.equal(claude.model, "opus");
  assert.equal(claude.hooks.Stop.length, 2);
  assert.match(JSON.stringify(claude.hooks.PostToolUse), /--from claude/);
  const codex = JSON.parse(once[1]);
  assert.match(codex.hooks.SessionStart[0].hooks[0].command, /herdr-agent-state/);
  assert.match(JSON.stringify(codex.hooks.PermissionRequest), /--from codex/);
  const agy = JSON.parse(once[2]);
  assert.ok(agy.herdr);
  assert.match(JSON.stringify(agy["agents-brief"]), /--from agy/);
  assert.match(run(h, "status").stdout, /claude: installed[\s\S]*codex: installed[\s\S]*agy: installed/);
});

test("install then uninstall leaves every file byte-identical", () => {
  const h = home();
  const before = files(h).map((f) => readFileSync(f, "utf8"));
  run(h, "install");
  run(h, "uninstall");
  assert.deepEqual(files(h).map((f) => readFileSync(f, "utf8")), before);
});

test("uninstall keeps changes the user made after install", () => {
  const h = home();
  run(h, "install");
  const f = files(h)[0];
  const doc = JSON.parse(readFileSync(f, "utf8"));
  doc.theme = "dark";
  writeFileSync(f, JSON.stringify(doc));
  run(h, "uninstall", "claude");
  const after = JSON.parse(readFileSync(f, "utf8"));
  assert.equal(after.theme, "dark");
  assert.doesNotMatch(JSON.stringify(after), /agents-brief/);
});

test("Claude hooks go into ~/.claude and $CLAUDE_CONFIG_DIR, and uninstall finds both", () => {
  const h = home();
  const alt = join(h, ".claude-work");
  mkdirSync(alt);
  writeFileSync(join(alt, "settings.json"), '{"theme":"dark"}');
  const env = { PATH: process.env.PATH, HOME: h, CLAUDE_CONFIG_DIR: alt };
  spawnSync(process.execPath, [HOOKS, "install", "claude"], { env });
  for (const f of [join(h, ".claude", "settings.json"), join(alt, "settings.json")]) {
    assert.match(readFileSync(f, "utf8"), /--from claude/);
  }
  // Uninstall from a shell without CLAUDE_CONFIG_DIR still cleans both.
  spawnSync(process.execPath, [HOOKS, "uninstall", "claude"], { env: { PATH: process.env.PATH, HOME: h } });
  assert.equal(readFileSync(join(alt, "settings.json"), "utf8"), '{"theme":"dark"}');
  assert.doesNotMatch(readFileSync(join(h, ".claude", "settings.json"), "utf8"), /agents-brief/);
});

test("layout helpers swap only the agents block", async () => {
  const { findBlock, withContent } = await import("../../scripts/mod.mjs");
  const tree = { id: "root", children: [{ id: "sidebar", children: [{ id: "agents", content: { mod: "space-groups-agents" } }] }] };
  const next = withContent(tree, "agents", { mod: "agents-brief" });
  assert.equal(findBlock(next, "agents").content.mod, "agents-brief");
  assert.equal(findBlock(tree, "agents").content.mod, "space-groups-agents");
  assert.equal(withContent(tree, "missing", {}), null);
  assert.deepEqual(withContent(next, "agents", { mod: "space-groups-agents" }), tree);
});
