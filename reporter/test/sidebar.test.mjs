// The sidebar's rules (mod/brief.js), checked against the agents-sidebar spec scenarios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { build, badge, detailOf, duration, nameOf, STALE_MS } from "../../mod/brief.js";

const NOW = 1_800_000_000_000;
let seq = 0;
function agent(status, extra = {}) {
  seq += 1;
  return { address: `t${seq}`, status, tab: `tab${seq}`, space_name: "knowledge_base", title: "", program: { key: "claude", name: "Claude Code" }, seq, since: NOW - 60000, pinned: false, ...extra };
}
function groupsOf(list, { labels = {}, tabs = {} } = {}) {
  return build(list, {
    labelsOf: (a) => labels[a.address] ?? {},
    tabOf: (a) => tabs[a.tab] ?? { id: a.tab, settled: false, named: false, name: "1" },
    sinceOf: (a) => a.since,
    now: NOW,
  });
}
const shape = (gs) => gs.map((g) => [g.label, g.members.length]);

test("Mixed statuses: Needs you 1, Working 3, Done 2, Idle 26 in that order", () => {
  const list = [
    ...Array.from({ length: 26 }, () => agent("idle")),
    agent("done"), agent("working"), agent("blocked"), agent("working"), agent("done"), agent("working"),
  ];
  const gs = groupsOf(list);
  assert.deepEqual(shape(gs).slice(0, 4), [["Needs you", 1], ["Working", 3], ["Done", 2], ["Idle", 26]]);
});

test("Nothing needs the user: no Needs you header", () => {
  const gs = groupsOf([agent("working"), agent("idle")]);
  assert.ok(!gs.some((g) => g.label === "Needs you"));
});

test("Labelled agent: task as name, topic and step below", () => {
  const a = agent("working");
  const labels = { "brief.task": "Herdr sidebar mod research", "brief.topic": "kb", "brief.step": "reading herdr.d.ts" };
  assert.equal(nameOf(a, labels, null), "Herdr sidebar mod research");
  assert.equal(detailOf(a, labels), "kb · reading herdr.d.ts");
  assert.equal(duration(60000), "1m");
});

test("Unlabelled agent in an unnamed tab: the space name, never a tab number", () => {
  const a = agent("idle", { title: "" });
  assert.equal(nameOf(a, {}, { named: false, name: "7" }), "knowledge_base");
  assert.equal(nameOf({ ...a, title: "7" }, {}, { named: false, name: "7" }), "knowledge_base");
  assert.equal(nameOf({ ...a, title: "✳ Claude Code" }, {}, null), "knowledge_base");
  assert.equal(nameOf({ ...a, title: "⠋ Fix login bug" }, {}, null), "Fix login bug");
  assert.equal(nameOf(a, {}, { named: true, name: "li and x" }), "li and x");
  assert.equal(detailOf(a, {}), null);
});

test("Idle grouped by topic, most recent topic first; unlabelled by space", () => {
  const music = agent("idle", { since: NOW - 3 * 60000 });
  const work1 = agent("idle", { since: NOW - 60000 });
  const work2 = agent("idle", { since: NOW - 10 * 60000 });
  const other = agent("idle", { space_name: "blog", since: NOW - 30 * 60000 });
  const labels = { [music.address]: { "brief.topic": "Music" }, [work1.address]: { "brief.topic": "Work" }, [work2.address]: { "brief.topic": "Work" } };
  const gs = groupsOf([music, work1, work2, other], { labels });
  assert.deepEqual(shape(gs), [["Idle", 4], ["Work", 2], ["Music", 1], ["blog", 1]]);
  assert.equal(gs.find((g) => g.label === "Work").kind, "topic");
});

test("Idle over 12 hours goes only into Older than 12h", () => {
  const old = Array.from({ length: 14 }, () => agent("idle", { since: NOW - STALE_MS - 1000 }));
  const fresh = agent("idle", { since: NOW - 60000 });
  const gs = groupsOf([...old, fresh]);
  assert.deepEqual(shape(gs), [["Idle", 1], ["knowledge_base", 1], ["Older than 12h", 14]]);
  assert.equal(gs.at(-1).kind, "stale");
  // A blocked or working agent is never stale, however long ago it changed.
  const longBlocked = agent("blocked", { since: NOW - 2 * STALE_MS });
  assert.equal(groupsOf([longBlocked])[0].label, "Needs you");
});

test("Settled tabs disappear, and come back when their agent is blocked", () => {
  const a = agent("idle");
  const b = agent("blocked");
  const tabs = { [a.tab]: { settled: true }, [b.tab]: { settled: true } };
  const gs = groupsOf([a, b], { tabs });
  assert.deepEqual(shape(gs), [["Needs you", 1]]);
});

test("Pinned agents come first", () => {
  const p = agent("idle", { pinned: true });
  const w = agent("working");
  assert.deepEqual(shape(groupsOf([w, p])), [["Pinned", 1], ["Working", 1]]);
});

test("Dock badge: count of blocked agents, none when zero", () => {
  assert.equal(badge([agent("blocked"), agent("blocked"), agent("idle")]), "2");
  assert.equal(badge([agent("idle")]), null);
});
