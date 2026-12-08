// What the agents-brief sidebar shows, with no Herdr calls, so it can be tested in Node.
// main.js reads Herdr's live data, calls build() and draws the result.

export const STALE_MS = 12 * 3600 * 1000;
export const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const SECTIONS = [
  { rank: 4, id: "sec-blocked", label: "Needs you", status: "blocked" },
  { rank: 2, id: "sec-working", label: "Working", status: "working" },
  { rank: 3, id: "sec-done", label: "Done", status: "done" },
];

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// (From Herdr's stock agents mod.)
export const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

/** A terminal title that says something: not empty, a path, the program's own name or its address. */
export function tellingTitle(a) {
  const raw = a?.title ?? "";
  const live = clean(raw);
  const path = /^[~/]|^[A-Za-z]:\\/.test(raw.replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const prog = a?.program;
  const telling = live && live !== a?.address && live !== prog?.name && !path && !live.includes("@")
    && live.toLowerCase() !== prog?.key && !/^\d+$/.test(live) && !/^claude code$/i.test(live);
  return telling ? live : null;
}

/**
 * A row's name: the agent's task, else a tab someone named, else a telling terminal title,
 * else the space. Never a bare tab number.
 */
export function nameOf(a, labels = {}, tab = null) {
  const task = labels["brief.task"];
  if (task) return task;
  if (tab?.named && !/^\d+$/.test(tab.name)) return tab.name;
  return tellingTitle(a) ?? a.space_name ?? a.program?.name ?? a.address;
}

/** The dimmed second line: "topic · step", either part optional. */
export function detailOf(a, labels = {}) {
  const topic = labels["brief.topic"] ?? null;
  const step = labels["brief.step"] ?? null;
  return [topic, step].filter(Boolean).join(" · ") || null;
}

/** The group an idle agent goes under: its topic, else its space. */
export const topicOf = (a, labels = {}) => labels["brief.topic"] || a.space_name || "Other";

/** Agents in a settled tab stay out of the list until they need the user. */
export function visible(a, tab) {
  return !tab?.settled || a.status === "blocked";
}

/**
 * Groups in display order: Pinned, Needs you, Working, Done, idle topics (most recent
 * activity first), then "Older than 12h". Empty groups are left out.
 * opts: { labelsOf(a), tabOf(a), sinceOf(a), rankOf(a), now }
 */
export function build(list, { labelsOf, tabOf, sinceOf, rankOf, now }) {
  const shown = list.filter((a) => visible(a, tabOf(a)));
  const rank = (a) => rankOf?.(a) ?? RANK[a.status] ?? RANK.idle;
  const recent = (x, y) => sinceOf(y) - sinceOf(x) || (y.seq ?? 0) - (x.seq ?? 0);

  const groups = [];
  const pinned = shown.filter((a) => a.pinned).sort(recent);
  if (pinned.length) groups.push({ id: "pinned", kind: "section", label: "Pinned", status: null, members: pinned });
  const rest = shown.filter((a) => !a.pinned);

  for (const s of SECTIONS) {
    const members = rest.filter((a) => rank(a) === s.rank).sort(recent);
    if (members.length) groups.push({ id: s.id, kind: "section", label: s.label, status: s.status, members });
  }

  const idle = rest.filter((a) => rank(a) <= RANK.idle);
  const stale = idle.filter((a) => sinceOf(a) && now - sinceOf(a) > STALE_MS).sort(recent);
  const fresh = idle.filter((a) => !stale.includes(a));
  const byTopic = new Map();
  for (const a of fresh) {
    const t = topicOf(a, labelsOf(a));
    if (!byTopic.has(t)) byTopic.set(t, []);
    byTopic.get(t).push(a);
  }
  const topics = [...byTopic.entries()]
    .map(([t, members]) => ({ id: `topic-${t}`, kind: "topic", label: t, status: null, members: members.sort(recent) }))
    .sort((x, y) => recent(x.members[0], y.members[0]));
  if (topics.length) groups.push({ id: "sec-idle", kind: "section", label: "Idle", status: null, members: fresh, header: true });
  groups.push(...topics);
  if (stale.length) groups.push({ id: "stale", kind: "stale", label: "Older than 12h", status: null, members: stale });
  return groups;
}

/** How many agents need the user: the Dock badge text, or null for none. */
export function badge(list) {
  const n = list.filter((a) => a.status === "blocked").length;
  return n ? String(n) : null;
}

/** "<1m", "21m", "3h", "2d". */
export function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}
