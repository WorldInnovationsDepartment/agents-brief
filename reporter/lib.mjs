// Pure logic for the agents-brief reporter: no process, network or Herdr calls here.
// brief.mjs does the I/O and passes readers in, so every rule can be tested with fixtures.

import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const AGENTS = ["claude", "codex", "agy"];
export const MAX = 60;

/** Cuts text to at most `max` characters, ending on a whole word, on one line. */
export function trimWords(text, max = MAX) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : flat.slice(0, max)).replace(/[\s,.;:!?-]+$/, "");
}

// ---------------------------------------------------------------- normalise

/**
 * Turns one agent's hook payload into the common event:
 * { event, sessionId, transcript, cwd, prompt, tool: {name, input} | null, question }
 * `event` is one of: start, prompt, tool, ask, stop, other.
 */
export function normalize(agent, p) {
  if (!AGENTS.includes(agent)) throw new Error(`unknown agent: ${agent}`);
  return agent === "agy" ? fromAgy(p) : fromClaudeLike(agent, p);
}

function fromClaudeLike(agent, p) {
  const name = p.hook_event_name ?? "";
  const base = {
    agent,
    sessionId: p.session_id ?? null,
    transcript: p.transcript_path ?? null,
    cwd: p.cwd ?? null,
    prompt: null,
    tool: null,
    question: null,
  };
  switch (name) {
    case "SessionStart":
      return { ...base, event: "start" };
    case "UserPromptSubmit":
      return { ...base, event: "prompt", prompt: p.prompt ?? null };
    case "PreToolUse":
    case "PostToolUse":
      return { ...base, event: "tool", tool: { name: p.tool_name ?? "", input: p.tool_input ?? {} } };
    case "Notification":
      // Claude also notifies "waiting for your input" when idle: that isn't a question.
      if (p.notification_type === "idle_prompt") return { ...base, event: "other" };
      return { ...base, event: "ask", question: p.message ?? null };
    case "PermissionRequest":
      return { ...base, event: "ask", question: `approve ${stepPhrase({ name: p.tool_name ?? "", input: p.tool_input ?? {} })}` };
    case "Stop":
      return { ...base, event: "stop", question: lastQuestion(p.last_assistant_message) };
    default:
      return { ...base, event: "other" };
  }
}

function fromAgy(p) {
  const name = p.hookEventName ?? "";
  const base = {
    agent: "agy",
    sessionId: p.conversationId ?? null,
    transcript: p.transcriptPath ?? null,
    cwd: p.cwd ?? p.workspacePaths?.[0] ?? null,
    // agy repeats the last prompt on every event; prompt events are where it is new.
    prompt: p.lastUserInput ?? null,
    tool: null,
    question: null,
  };
  switch (name) {
    case "SessionStart":
      return { ...base, event: "start" };
    case "PreInvocation":
      return { ...base, event: p.invocationNum === 0 ? "prompt" : "other" };
    case "PreToolUse":
    case "PostToolUse":
      return { ...base, event: "tool", tool: { name: p.toolCall?.name ?? "", input: p.toolCall?.args ?? {} } };
    case "Stop":
      return { ...base, event: "stop" };
    default:
      return { ...base, event: "other" };
  }
}

/** The last line of a reply, when it is a question to the user. */
export function lastQuestion(message) {
  const lines = String(message ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  // Drop markdown around the line: "> **Publish now or schedule?**"
  const last = (lines.at(-1) ?? "").replace(/^[*_>#\-\s`]+|[*_`\s]+$/g, "");
  return last.endsWith("?") ? last : null;
}

// ---------------------------------------------------------------- step

const READ = /^(read|read_file|view_file|view|notebookread|read_url_content)$/i;
const EDIT = /^(edit|write|multiedit|notebookedit|apply_patch|write_to_file|write_file|replace_file_content|multi_replace_file_content|edit_file|create_file)$/i;
const RUN = /^(bash|shell|run_command|exec_command|local_shell|container\.exec|unified_exec)$/i;
const SEARCH = /^(grep|glob|grep_search|find_by_name|codebase_search|list_dir|ls|toolsearch)$/i;
const WEB = /^(webfetch|websearch|search_web|web_search|read_url|browser.*)$/i;

/** A short phrase for a tool call: "reading herdr.d.ts", "running npm test". */
export function stepPhrase(tool) {
  if (!tool?.name) return "";
  const { name, input = {} } = tool;
  const file = firstPath(tool);
  if (READ.test(name) && file) return `reading ${basename(file)}`;
  if (EDIT.test(name)) return file ? `editing ${basename(file)}` : "editing files";
  if (RUN.test(name)) return trimWords(`running ${commandText(input)}`, 40);
  if (SEARCH.test(name)) {
    const what = input.pattern ?? input.query ?? input.Query ?? input.SearchPath ?? input.path ?? "";
    return trimWords(what ? `searching ${what}` : "searching", 40);
  }
  if (WEB.test(name)) {
    const url = input.url ?? input.Url ?? "";
    const host = url ? safeHost(url) : "";
    return trimWords(`browsing ${host || input.query || input.Query || "the web"}`, 40);
  }
  if (/^(agent|task)$/i.test(name)) return trimWords(`delegating ${input.description ?? ""}`.trim(), 40);
  if (/^skill$/i.test(name)) return trimWords(`using ${input.skill ?? "a skill"}`, 40);
  const mcp = /^mcp__.+?__(.+)$/.exec(name);
  if (mcp) return trimWords(`using ${mcp[1].replace(/[_-]+/g, " ")}`, 40);
  return trimWords(`using ${name.replace(/[_-]+/g, " ")}`, 40);
}

function commandText(input) {
  const c = input.command ?? input.CommandLine ?? input.cmd ?? "";
  if (Array.isArray(c)) {
    // ["bash", "-lc", "npm test"] → "npm test"
    const i = c.findIndex((x) => x === "-c" || x === "-lc");
    return String(i >= 0 ? c[i + 1] ?? "" : c.join(" "));
  }
  return String(c);
}

function safeHost(url) {
  try { return new URL(url).host; } catch { return ""; }
}

const PATH_KEYS = ["file_path", "path", "Path", "notebook_path", "TargetFile", "AbsolutePath", "filePath", "target_file"];

/** Every file path a tool call names, in order. */
export function toolPaths(tool) {
  if (!tool) return [];
  const input = tool.input ?? {};
  const out = [];
  for (const k of PATH_KEYS) if (typeof input[k] === "string" && input[k]) out.push(input[k]);
  // apply_patch bodies: "*** Update File: path", "*** Add File: path"
  const patch = typeof input === "string" ? input : input.input ?? input.patch ?? "";
  if (typeof patch === "string") {
    for (const m of patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) out.push(m[1].trim());
  }
  return out;
}

function firstPath(tool) {
  return toolPaths(tool)[0] ?? null;
}

// ---------------------------------------------------------------- topic

export function expandHome(p, home) {
  return p.startsWith("~/") ? join(home, p.slice(2)) : p;
}

/** The vault a path is inside, and the path relative to it. */
function inVault(path, cwd, config, home) {
  const abs = isAbsolute(path) ? path : resolve(cwd ?? "/", path);
  for (const v of config.vaults ?? []) {
    const root = expandHome(v.root, home);
    const rel = relative(root, abs);
    if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return { vault: v, rel };
    if (rel === "") return { vault: v, rel: "" };
  }
  return null;
}

/** The topic a vault-relative path gives, or null when it gives none (a root file, an ignored folder). */
export function vaultTopic(vault, rel) {
  const parts = rel.split(sep).filter(Boolean);
  if (parts.length < 2) return null; // a file at the vault root, or the root itself
  if ((vault.ignore ?? []).includes(parts[0])) return null;
  for (const r of vault.rules ?? []) {
    const pre = r.prefix.split("/");
    const wild = pre.at(-1) === "*";
    const fixed = wild ? pre.slice(0, -1) : pre;
    if (!fixed.every((seg, i) => parts[i] === seg)) continue;
    if (wild) {
      // "Projects/*": the folder under Projects, only if the path goes deeper than that folder's name.
      const name = parts[fixed.length];
      if (!name || parts.length <= fixed.length + 1) continue;
      return r.topic.replace("$1", name);
    }
    return r.topic;
  }
  return parts[0];
}

/**
 * The next topic state, given the previous one and a new event.
 * state: { topic, sticky }. A topic from a vault folder is sticky: nothing replaces it.
 */
export function nextTopic(state, ev, config, home, repoOf) {
  if (state?.sticky) return state;
  for (const p of toolPaths(ev.tool)) {
    const hit = inVault(p, ev.cwd, config, home);
    if (!hit) continue;
    const t = vaultTopic(hit.vault, hit.rel);
    if (t) return { topic: t, sticky: true };
  }
  if (state?.topic) return state;
  if (!ev.cwd) return state ?? { topic: null, sticky: false };
  const vaultCwd = inVault(ev.cwd, ev.cwd, config, home);
  if (vaultCwd) return { topic: vaultCwd.vault.label ?? basename(expandHome(vaultCwd.vault.root, home)), sticky: false };
  const repo = repoOf(ev.cwd);
  return { topic: config.aliases?.[repo] ?? repo, sticky: false };
}

/** The repo folder name for a working folder: the nearest parent with .git, else the folder itself. */
export function repoName(cwd, exists) {
  let dir = cwd;
  for (;;) {
    if (exists(join(dir, ".git"))) return basename(dir);
    const up = dirname(dir);
    if (up === dir) return basename(cwd);
    dir = up;
  }
}

// ---------------------------------------------------------------- task

/** The latest Claude `ai-title` in transcript text (JSONL), or null. */
export function claudeTitle(text) {
  let title = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes('"ai-title"')) continue;
    try {
      const o = JSON.parse(line);
      if (o.type === "ai-title" && o.aiTitle) title = o.aiTitle;
    } catch { /* a cut first line of a tail read */ }
  }
  return title;
}

/** The latest Codex `thread_name` for a session in session_index.jsonl text, or null. */
export function codexTitle(text, sessionId) {
  let title = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes(sessionId)) continue;
    try {
      const o = JSON.parse(line);
      if (o.id === sessionId && o.thread_name) title = o.thread_name;
    } catch { /* skip */ }
  }
  return title;
}

/** The task name: the agent's own title, else the session's first prompt, trimmed. */
export function taskName(title, firstPrompt) {
  if (title && title.trim()) return trimWords(title);
  if (firstPrompt && firstPrompt.trim()) return trimWords(firstPrompt);
  return null;
}

// ---------------------------------------------------------------- state

/**
 * Applies one event to the cached state and returns { state, labels } where labels holds
 * only the values that changed. `title` is the agent's own title, read by the caller.
 */
export function reduce(prev, ev, { title, config, home, repoOf }) {
  // A new session in the same terminal starts over.
  const fresh = !prev || (ev.sessionId && prev.sessionId && prev.sessionId !== ev.sessionId);
  const s = fresh ? { sessionId: ev.sessionId ?? null, labels: {} } : { ...prev, labels: { ...prev.labels } };
  if (ev.sessionId) s.sessionId = ev.sessionId;

  if (ev.prompt && !s.firstPrompt && (ev.event === "prompt" || ev.agent === "agy")) s.firstPrompt = ev.prompt;

  const next = { ...s.labels };
  const task = taskName(title, s.firstPrompt);
  if (task) next["brief.task"] = task;

  if (ev.event === "tool") {
    const step = stepPhrase(ev.tool);
    if (step) next["brief.step"] = step;
  } else if (ev.event === "ask" && ev.question) {
    next["brief.step"] = `asks: ${trimWords(ev.question)}`;
  } else if (ev.event === "stop") {
    next["brief.step"] = ev.question ? `asks: ${trimWords(ev.question)}` : "finished";
  } else if (ev.event === "prompt") {
    next["brief.step"] = "thinking";
  }

  s.topicState = nextTopic(s.topicState, ev, config, home, repoOf);
  if (s.topicState?.topic) next["brief.topic"] = s.topicState.topic;

  const changed = {};
  for (const [k, v] of Object.entries(next)) if (s.labels[k] !== v) changed[k] = v;
  s.labels = next;
  return { state: s, labels: changed };
}
