// agents-brief: every agent by its task, the ones that need you on top.
// Started from Herdr's stock agents mod (see UPSTREAM.md); what to show lives in brief.js.
// Task, step and topic come from terminal labels (brief.*) set by the agents-brief reporter.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, focused, spaces, run, theme, shared, setShared, setAgentOrder, setBadge, window, layout } from "herdr";
import { RANK, build, badge, detailOf, duration, nameOf } from "./brief.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};

// The agent's icon from the app's program table: a one-color glyph or a picture.
// It is the only thing on a row that says which agent this is.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function loadSet(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

export default class AgentsBrief extends View {
  init(_props, cx) {
    // Folded groups and parents, kept across restarts.
    this.folded = loadSet("folded");
    // The stale group starts folded every time; opening it lasts until the app restarts.
    this.staleOpen = false;
    // When each agent's state last changed, for cores that don't say (a.since null).
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}") ?? {}; } catch { this.changed = {}; }
    this.lastBadge = undefined;
    // Times on rows ("21m") move on without any event.
    cx.timer.every(30000, (cx) => cx.notify());
  }

  fold(id, cx) {
    this.folded.has(id) ? this.folded.delete(id) : this.folded.add(id);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  since(a) {
    return a.since ?? this.changed[a.address]?.at ?? 0;
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(all, addr, lead = []) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  subRow(t, s, shown) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    const name = k.labels?.["brief.task"] || k.name || k.template || k.program?.name || k.address;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(26)
      .flex_none()
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      .children(s.lines.map((l) => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", (el) => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), (el) => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(name))
      .child(this.status(t, { status: st }, true));
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false) {
    if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? (t.done ?? t.dim) : t.dim + "00");
  }

  render(cx) {
    const t = theme();
    const collapsed = narrow();
    const all = terminals();
    const byAddress = new Map(all.map((x) => [x.address, x]));
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);

    const b = badge(list);
    if (b !== this.lastBadge) {
      setBadge(b);
      this.lastBadge = b;
    }

    // A kept sub-agent (one with a pane) shows in its parent's tree, not as its own row, unless pinned.
    const nested = new Set(collapsed ? [] : list.flatMap((a) => this.tree(all, a.address).map((s) => s.t.address)));
    list = list.filter((a) => a.pinned || !nested.has(a.address));

    const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
    const labelsOf = (a) => byAddress.get(a.address)?.labels ?? {};
    // A helper's done is its own row's news: it doesn't pull a working parent out of Working.
    const kidRank = (k) => { const s = kidStatus(k, this.listed); return RANK[s === "done" ? "idle" : s] ?? 0; };
    const urgency = new Map(list.map((a) => [a.address, Math.max(RANK[a.status] ?? 0, ...this.tree(all, a.address).map((s) => kidRank(s.t)))]));

    const groups = build(list, {
      labelsOf,
      tabOf: (a) => tabs.get(a.tab),
      sinceOf: (a) => this.since(a),
      rankOf: (a) => urgency.get(a.address),
      now,
    });
    const isOpen = (g) => (g.kind === "stale" ? this.staleOpen : !this.folded.has(g.id));

    // Navigation follows the screen: every listed row, top to bottom, folded ones last.
    const order = [];
    for (const g of groups) if (!g.header && isOpen(g)) for (const a of g.members) if (!order.includes(a.address)) order.push(a.address);
    for (const g of groups) for (const a of g.members) if (!order.includes(a.address)) order.push(a.address);
    setAgentOrder(order);

    const row = (a, i, subs = []) => {
      const pic = icon(a.program, 16, t.foreground);
      const labels = labelsOf(a);
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26).mx(6).px(2).rounded(6).flex_none().items_center().gap(4)
          .when(a.focused, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .tooltip(nameOf(a, labels, tabs.get(a.tab)))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.status(t, a, true)));
      }
      const name = nameOf(a, labels, tabs.get(a.tab));
      const detail = detailOf(a, labels);
      const when = this.since(a);
      const idle = a.status === "idle" && !a.focused;
      const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none().p(2).rounded(4).text_color(t.dim).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(a.pinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !a.pinned });
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13));
      const open = !this.folded.has(a.address);
      const firstLine = h_flex().w_full().min_w(0).gap(9).items_center()
        .when(Boolean(pic), (el) => el.child(div().id(`agent-fold-${a.address}`)
          .when(subs.length > 0, (el) => el.on_click((_e, cx) => { cx.stop_propagation(); this.fold(a.address, cx); }))
          .child(pic)))
        .child(div().flex_1().min_w(0).truncate().text_color(idle ? t.muted : t.foreground).child(name))
        .when(Boolean(machine), (el) => el.child(div().text_size(10).text_color(t.dim).child(machine)))
        .when(subs.length > 0 && !open, (el) => el.child(div().text_size(11).text_color(t.dim).child(`+${subs.length}`)))
        .when(this.hovered === a.address, (el) => el.child(pin))
        .when(this.hovered !== a.address && Boolean(when), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(now - when))))
        .child(this.status(t, a, true));
      return v_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .py(detail ? 5 : 6)
        .flex_none()
        .rounded(8)
        .gap(1)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .child(firstLine)
        .when(Boolean(detail), (el) => el.child(div().pl(25).truncate().text_size(11.5).text_color(t.dim).child(detail)));
    };

    const withKids = (a, i) => {
      const subs = collapsed ? [] : this.tree(all, a.address);
      const r = row(a, i, subs);
      if (this.folded.has(a.address)) return [r];
      return [r, ...subs.map((s) => this.subRow(t, s, shown))];
    };

    const settleAll = (g) => {
      for (const id of new Set(g.members.map((a) => a.tab))) run("tab.settle", { id });
    };

    const header = (g) => {
      const open = isOpen(g);
      const topic = g.kind === "topic";
      return h_flex()
        .id(`h-${g.id}`)
        .px(8)
        .pl(topic ? 14 : 8)
        .pt(topic ? 4 : 8)
        .h(topic ? 24 : 30)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(11)
        .font_medium()
        .when(!g.header, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => {
            if (g.kind !== "stale") return this.fold(g.id, cx);
            this.staleOpen = !this.staleOpen;
            cx.notify();
          }))
        .when(!g.header, (el) => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(10).flex_none().text_color(t.dim)))
        .child(div().truncate().text_color(t[g.status] ?? (topic ? t.muted : t.dim)).child(g.label))
        .child(div().text_color(t.dim).child(String(g.members.length)))
        .child(div().flex_1())
        .when(g.kind === "stale", (el) => el.child(div()
          .id("settle-all")
          .px(6).h(18).rounded(5).flex().items_center()
          .text_size(10.5).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Put these tabs away. They keep running and come back when they need you.")
          .on_click((_e, cx) => { cx.stop_propagation(); settleAll(g); })
          .child("settle all")));
    };

    const flat = groups.filter((g) => !g.header).flatMap((g) => g.members);
    const rows = collapsed
      ? flat.filter((a, i) => flat.indexOf(a) === i).flatMap(withKids)
      : groups.flatMap((g) => [header(g), ...(g.header || !isOpen(g) ? [] : g.members.flatMap(withKids))]);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) => el.child(
        h_flex().px(16).h(41).pt(14).pb(5).flex_none().items_center()
          .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))))
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status.")))
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").children(rows))
      .when(collapsed, (el) => el.child(
        h_flex().h(28).items_center().justify_center()
          .child(div().id("collapse").text_size(13).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click(toggleSidebar).child("»"))));
  }
}
