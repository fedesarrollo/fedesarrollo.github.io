/* ============================================================================
   pivot.js - "Rate by firm profile" as a pivot table
   ============================================================================
   The 88 basic profiles of each jurisdiction are a four-way grid: jurisdiction
   x sector x firm size x firm age. The reader chooses which of the four go in
   the rows (one or two levels) and which in the columns, and which values of
   each to keep. A dimension on neither axis is summarised: each cell is the
   average, the lowest or the highest rate of the profiles it gathers, and its
   tooltip always gives the range, so an average never hides a spread.

   Every profile weighs the same, as in the chapter: these are legal
   possibilities, not firms.
   ========================================================================= */

import { h } from "../../ui/dom.js";
import { heat, hideTip, wire, withTip, sortHead, orderHead, rank } from "./heat.js";
import { SIZES, AGES, RATE_MAX, rateText, pctText } from "./chapter.js";

export const DIMS = ["code", "sector", "size", "age"];
export const DIM_LABELS = { code: "Jurisdiction", sector: "Sector", size: "Firm size", age: "Firm age" };
const DIM_PLURAL = { code: "Jurisdictions", sector: "Sectors", size: "Sizes", age: "Ages" };
export const STATS = { mean: "Average", min: "Lowest", max: "Highest" };

/* The default reproduces the chapter's table: jurisdiction then size down the
   side, the eleven sectors across, both ages (split cells where they differ). */
export function pivotDefaults() {
  return {
    rows: ["code", "size"], cols: "sector", stat: "mean",
    pick: { code: null, sector: null, size: null, age: null },
  };
}

/* The values each dimension takes, in their natural order. */
export function dimValues(grid, codes) {
  const order = new Map();
  for (const r of grid) order.set(r.sector, r.sector_order);
  return {
    code: codes,
    sector: [...order.keys()].sort((a, b) => order.get(a) - order.get(b)),
    size: SIZES,
    age: AGES,
  };
}

const kept = (cfg, dim, all) => all.filter((v) => !cfg.pick[dim] || cfg.pick[dim].has(v));

const agg = {
  mean: (xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
  min: (xs) => Math.min(...xs),
  max: (xs) => Math.max(...xs),
};

/* ---- moving a dimension ------------------------------------------------- */

/* Move `dim` to "rows" (before `before`, or at the end), "cols" or "out" (not
   shown: summarised). Whatever it displaces goes where `dim` came from, so the
   rows always hold one or two dimensions and the columns exactly one.
   Returns an error message instead of moving when the move would leave the
   rows or the columns empty. */
export function moveDim(cfg, dim, target, before = null) {
  const rows = [...cfg.rows];
  const from = rows.includes(dim) ? "rows" : cfg.cols === dim ? "cols" : "out";
  const fromAt = rows.indexOf(dim);
  if (target === from && target !== "rows") return null;

  if (target === "out") {
    if (from === "cols") return "The columns need a dimension: drag another one onto them to swap.";
    if (rows.length === 1) return "The rows need at least one dimension.";
    cfg.rows = rows.filter((d) => d !== dim);
    return null;
  }

  if (target === "cols") {
    const old = cfg.cols;
    cfg.cols = dim;
    if (from === "rows") { rows[fromAt] = old; cfg.rows = rows; }
    return null;
  }

  /* target rows */
  const rest = rows.filter((d) => d !== dim);
  const at = before && rest.includes(before) ? rest.indexOf(before) : rest.length;
  rest.splice(at, 0, dim);
  /* a third row pushes out the last one that is not the newcomer */
  const displaced = rest.length > 2 ? rest.splice(rest[2] !== dim ? 2 : 1, 1)[0] : null;
  if (from === "cols") {
    /* the columns cannot stay empty: the displaced row takes them, or else
       the first dimension not shown */
    cfg.cols = displaced ?? DIMS.find((d) => !rest.includes(d));
  }
  cfg.rows = rest;
  return null;
}

/* ---- the controls -------------------------------------------------------- */

/* A chip per dimension, dragged between three zones: Rows, Columns and Not
   shown. Clicking a chip picks it up and clicking a zone drops it there, which
   is the way to do it with a keyboard or on a phone, where drag and drop does
   not exist. Each chip carries its own filter: the caret opens the values to
   include.

   `onLayout` redraws everything (the axes changed); `onFilter` only the table,
   so a filter menu stays open while several boxes are ticked. */
let held = null;

export function pivotControls(cfg, values, { labelOf, nameOf, onLayout, onFilter }) {
  const labelFor = (dim, v) => (dim === "code" ? labelOf(v) : v);
  const status = h("p.bt-pv-status", { role: "status", "aria-live": "polite" });
  const say = (msg) => { status.textContent = msg ?? ""; };

  const move = (dim, target, before = null) => {
    held = null;
    const err = moveDim(cfg, dim, target, before);
    if (err) { say(err); refreshHeld(); return; }
    onLayout();
  };

  const filterMenu = (dim) => {
    const all = values[dim];
    const badge = h("span.bt-pv-count");
    const count = () => {
      const n = kept(cfg, dim, all).length;
      badge.textContent = n === all.length ? "all" : `${n}/${all.length}`;
      badge.classList.toggle("is-cut", n !== all.length);
    };
    const boxes = all.map((v) => h("input", {
      type: "checkbox", value: v,
      checked: !cfg.pick[dim] || cfg.pick[dim].has(v) ? "" : null,
      onchange: () => {
        const on = new Set(boxes.filter((b) => b.checked).map((b) => b.value));
        cfg.pick[dim] = on.size === all.length ? null : on;
        count(); onFilter();
      },
    }));
    const setAll = (flag) => {
      for (const b of boxes) b.checked = flag;
      cfg.pick[dim] = flag ? null : new Set();
      count(); onFilter();
    };
    count();
    return h("details.bt-pv-pick", null,
      h("summary", { title: `Choose which ${DIM_PLURAL[dim].toLowerCase()} to include`,
                     "aria-label": `Filter ${DIM_PLURAL[dim].toLowerCase()}` }, badge),
      h("div.bt-pv-menu", null,
        h("div.bt-pv-menu-actions", null,
          h("button", { type: "button", onclick: () => setAll(true) }, "All"),
          h("button", { type: "button", onclick: () => setAll(false) }, "None")),
        all.map((v, i) => h("label", null, boxes[i], h("span", null, labelFor(dim, v))))));
  };

  const chips = new Map();
  const chip = (dim) => {
    const el = h("div.bt-pv-chip", { draggable: "true", "data-dim": dim },
      h("button.bt-pv-grab", {
        type: "button", title: "Drag, or click and then click a zone, to move it",
        "aria-label": `Move ${DIM_LABELS[dim]}`,
        onclick: (ev) => {
          ev.stopPropagation();
          held = held === dim ? null : dim;
          say(held ? `${DIM_LABELS[dim]} picked up: click Rows, Columns or Filter or summarise to drop it.` : "");
          refreshHeld();
        },
      }, h("span.bt-pv-grip", { "aria-hidden": "true" }), DIM_LABELS[dim]),
      filterMenu(dim));
    el.addEventListener("dragstart", (ev) => {
      ev.dataTransfer.setData("text/plain", dim);
      ev.dataTransfer.effectAllowed = "move";
      el.classList.add("is-dragging");
      held = null; refreshHeld();
    });
    el.addEventListener("dragend", () => el.classList.remove("is-dragging"));
    chips.set(dim, el);
    return el;
  };

  const zone = (target, title, dims, note) => {
    const body = h("div.bt-pv-drop", null, dims.map(chip),
      dims.length ? null : h("span.bt-pv-empty", null, note));
    const el = h("div.bt-pv-zone", { "data-zone": target }, h("span.bt-pv-zone-title", null, title), body);
    /* where in the rows a dropped chip goes: before the chip under the
       pointer, or after it past its middle */
    const beforeAt = (ev) => {
      const over = ev.target.closest?.(".bt-pv-chip");
      if (!over || !el.contains(over)) return null;
      const r = over.getBoundingClientRect();
      if (ev.clientX < r.left + r.width / 2) return over.dataset.dim;
      const next = over.nextElementSibling?.closest?.(".bt-pv-chip");
      return next ? next.dataset.dim : null;
    };
    el.addEventListener("dragover", (ev) => { ev.preventDefault(); el.classList.add("is-over"); });
    el.addEventListener("dragleave", (ev) => { if (!el.contains(ev.relatedTarget)) el.classList.remove("is-over"); });
    el.addEventListener("drop", (ev) => {
      ev.preventDefault();
      el.classList.remove("is-over");
      const dim = ev.dataTransfer.getData("text/plain");
      if (!DIMS.includes(dim)) return;
      move(dim, target, target === "rows" ? beforeAt(ev) : null);
    });
    el.addEventListener("click", (ev) => {
      if (!held || ev.target.closest(".bt-pv-pick")) return;
      if (ev.target.closest(".bt-pv-grab")) return;
      move(held, target, target === "rows" ? beforeAt(ev) : null);
    });
    return el;
  };

  const out = DIMS.filter((d) => !cfg.rows.includes(d) && d !== cfg.cols);
  const zones = h("div.bt-pv-zones", null,
    zone("rows", "Rows", cfg.rows, ""),
    zone("cols", "Columns", [cfg.cols], ""),
    zone("out", "Filter or summarise", out, "Drag a dimension here to filter or summarise it"));

  function refreshHeld() {
    for (const [d, el] of chips) el.classList.toggle("is-held", d === held);
    zones.classList.toggle("is-holding", !!held);
  }

  const statPills = h("div.bt-pv-seg", { role: "group", "aria-label": "Cell value" },
    Object.entries(STATS).map(([k, label]) => h("button", {
      type: "button", class: k === cfg.stat ? "is-on" : null,
      "aria-pressed": k === cfg.stat ? "true" : "false",
      onclick: () => { cfg.stat = k; onLayout(); },
    }, label)));

  const reset = h("button.bt-pv-reset", {
    type: "button", title: "Back to the chapter's layout and every profile",
    onclick: () => { Object.assign(cfg, pivotDefaults()); held = null; onLayout(); },
  }, h("span.bt-pv-reset-icon", {
    "aria-hidden": "true",
    html: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"'
      + ' stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M2.5 8a5.5 5.5 0 1 0 1.7-3.97"/><path d="M2.5 2.5v3h3"/></svg>',
  }), "Reset table");

  held = null;
  return h("div.bt-pv-controls", null,
    countryBar(cfg, values.code, { labelOf, nameOf, onChange: onLayout }),
    zones,
    h("div.bt-pv-row", null,
      h("div.bt-pv-field.is-inline", null, h("span", null, "When a cell gathers several profiles, show the"), statPills),
      reset),
    status);
}

/* ---- the jurisdictions to compare --------------------------------------- */

/* The first row of the panel: one small toggle per jurisdiction. "All" shows
   every one; from there a click keeps only that one, and further clicks add
   or remove others. It is the same selection as the Jurisdiction chip's
   filter. */
function countryBar(cfg, codes, { labelOf, nameOf, onChange }) {
  const sel = cfg.pick.code;
  const all = !sel || codes.every((c) => sel.has(c));
  const on = (c) => !all && sel.has(c);
  const toggle = (c) => {
    let next;
    if (all) next = new Set([c]);
    else {
      next = new Set([...sel].filter((x) => codes.includes(x)));
      if (next.has(c)) next.delete(c); else next.add(c);
    }
    cfg.pick.code = next.size === 0 || codes.every((x) => next.has(x)) ? null : next;
    onChange();
  };
  const n = all ? codes.length : codes.filter((c) => sel.has(c)).length;
  const btn = (label, active, onclick, title = null) => h("button.bt-pv-country", {
    type: "button", title, class: active ? "is-on" : null,
    "aria-pressed": active ? "true" : "false", onclick,
  }, label);
  return h("div.bt-pv-countries", null,
    h("span.bt-pv-zone-title", null,
      all ? "Compare jurisdictions" : `Comparing ${n} of ${codes.length} jurisdictions`),
    h("div.bt-pv-country-list", { role: "group", "aria-label": "Jurisdictions to compare" },
      btn("All", all, () => { cfg.pick.code = null; onChange(); }),
      codes.map((c) => btn(labelOf(c), on(c), () => toggle(c), nameOf(c)))));
}

/* ---- the table ------------------------------------------------------------ */

export function pivotTable(grid, values, cfg, {
  labelOf, nameOf, sort = null, onSort = null, onPick = null,
}) {
  hideTip();
  const [r1, r2 = null] = cfg.rows;
  const c = cfg.cols;
  const vals = Object.fromEntries(DIMS.map((d) => [d, kept(cfg, d, values[d])]));
  const label = (dim, v) => (dim === "code" ? labelOf(v) : v);
  const f = agg[cfg.stat];

  const rows = grid.filter((r) => DIMS.every((d) => vals[d].includes(r[d])));

  /* FIRM AGE, WHEN IT IS ON NO AXIS AND BOTH AGES ARE KEPT, SPLITS THE CELL
     instead of being averaged away: established firms upper left, younger
     lower right, as in the chapter's table. Only 76 of the 1,408 basic pairs
     differ, so most cells stay whole. */
  const split = ![r1, r2, c].includes("age") && vals.age.length === 2;

  /* rates by cell (and by age when split), and by first-level row group for
     ranking -- established firms, when split */
  const cells = new Map();
  const groups = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const r of rows) {
    const key = `${r[r1]}|${r2 ? r[r2] : ""}|${r[c]}`;
    push(cells, split ? `${key}|${r.age}` : key, r.rate_pct);
    if (!split || r.age === "Established") push(groups, `${r[r1]}|${r[c]}`, r.rate_pct);
  }

  const cols = vals[c];
  const subs = r2 ? vals[r2] : [null];
  const valid = sort && cols.includes(sort.key);
  const order = valid
    ? rank(vals[r1], (v) => { const xs = groups.get(`${v}|${sort.key}`); return xs ? f(xs) : null; }, sort.dir)
    : vals[r1];
  const shown = valid ? sort : null;

  /* What the cells summarise: dimensions on no axis with more than one value. */
  const folded = DIMS.filter((d) => d !== r1 && d !== r2 && d !== c && vals[d].length > 1
                                    && !(split && d === "age"));
  const fixed = DIMS.filter((d) => d !== r1 && d !== r2 && d !== c && vals[d].length === 1);

  const download = [];
  const headCell = (dim, v, rowspan) => {
    const link = dim === "code" && onPick;
    return h(rowspan ? "th.bt-heat-juris.bt-heat-sticky" : "th.bt-heat-size", {
      scope: rowspan > 1 ? "rowgroup" : "row",
      rowspan: rowspan > 1 ? rowspan : null,
    }, link
      ? h("button.bt-juris-link", {
          type: "button", title: `Open ${nameOf(v)} in By country`,
          onclick: () => { hideTip(); onPick(v); },
        }, label(dim, v))
      : label(dim, v));
  };

  let anySplit = false;
  const summary = (xs) => {
    const v = f(xs);
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    return { v, lo, hi, n: xs.length, flat: xs.length === 1 || Math.abs(hi - lo) < 1e-9 };
  };
  const detail = (who, x) => (x.flat
    ? [`${who}: ${pctText(x.v)}`]
    : [`${who}: ${STATS[cfg.stat].toLowerCase()} ${pctText(x.v)}`,
       `From ${pctText(x.lo)} to ${pctText(x.hi)} across ${x.n} profiles`]);

  const cell = (v1, v2, cv, col) => {
    const key = `${v1}|${v2 ?? ""}|${cv}`;
    const axes = [r1, r2, c].filter(Boolean);
    const where = axes.map((d) => label(d, d === r1 ? v1 : d === r2 ? v2 : cv)).join(", ");
    const record = (x, age = null) => download.push({
      [DIM_LABELS[r1]]: label(r1, v1),
      ...(r2 ? { [DIM_LABELS[r2]]: label(r2, v2) } : {}),
      [DIM_LABELS[c]]: label(c, cv),
      ...(split ? { "Firm age": age } : {}),
      statistic: x.n > 1 ? STATS[cfg.stat] : "Rate", rate_pct: Number(x.v.toFixed(4)),
      lowest_pct: x.lo, highest_pct: x.hi, profiles: x.n,
    });

    if (split) {
      const xe = cells.get(`${key}|Established`);
      const xy = cells.get(`${key}|Younger`);
      if (!xe && !xy) return h("td.bt-heat-na", { "data-col": col }, "–");
      const e = xe ? summary(xe) : null;
      const y = xy ? summary(xy) : null;
      if (e) record(e, "Established");
      if (y) record(y, "Younger");
      if (!e || !y || Math.abs(e.v - y.v) < 1e-9) {
        const x = e ?? y;
        const tone = heat(x.v / RATE_MAX);
        return withTip(h("td", { "data-col": col, style: { background: tone.bg, color: tone.ink } },
                         rateText(x.v)),
                       [where, ...detail(e && y ? "Established and younger firms" : e ? "Established firms" : "Younger firms", x)]);
      }
      anySplit = true;
      const a = heat(e.v / RATE_MAX);
      const b = heat(y.v / RATE_MAX);
      return withTip(h("td.bt-heat-split", {
        "data-col": col,
        style: { background: `linear-gradient(to bottom right, ${a.bg} calc(50% - 0.5px),`
                             + ` ${b.bg} calc(50% + 0.5px))` },
      },
      h("span.bt-split-a", { style: { color: a.ink } }, rateText(e.v)),
      h("span.bt-split-b", { style: { color: b.ink } }, rateText(y.v))),
      [where, ...detail("Established firms", e), ...detail("Younger firms", y)]);
    }

    const xs = cells.get(key);
    if (!xs || !xs.length) return h("td.bt-heat-na", { "data-col": col }, "–");
    const x = summary(xs);
    record(x);
    const tone = heat(x.v / RATE_MAX);
    return withTip(h("td", { "data-col": col, style: { background: tone.bg, color: tone.ink } },
                     rateText(x.v)), [where, ...detail("Rate", x)]);
  };

  const table = h("table.bt-heat.bt-heat-profile", {
    "aria-label": `Statutory rate by ${[r1, r2, c].filter(Boolean).map((d) => DIM_LABELS[d].toLowerCase()).join(", ")}`,
  },
  h("thead", null, h("tr", null,
    orderHead(shown, onSort, DIM_LABELS[r1]),
    r2 ? h("th.bt-heat-corner", { scope: "col" }, DIM_LABELS[r2]) : null,
    cols.map((cv, i) => sortHead(label(c, cv), cv, {
      sort: shown, onSort, col: String(i),
      what: `the ${String(label(c, cv)).toLowerCase()} rate`,
    })))),
  order.map((v1) => h("tbody", null, subs.map((v2, i) => h("tr", null,
    i === 0 ? headCell(r1, v1, subs.length) : null,
    r2 ? headCell(r2, v2, 0) : null,
    cols.map((cv, k) => cell(v1, v2, cv, String(k))))))));

  const nRows = order.length * subs.length;
  const wrap = h("div.bt-heat-wrap", {
    class: [nRows <= 24 ? "is-short" : null, cols.length <= 6 ? "is-fit" : null]
      .filter(Boolean).join(" ") || null,
  }, wire(table));

  const empty = !rows.length;
  const caption = empty
    ? "Nothing to show: every profile has been filtered out. Tick at least one value of each dimension."
    : [
        split ? "Where established and younger firms pay different rates the cell is split. " : "",
        folded.length
          ? `Each cell is the ${STATS[cfg.stat].toLowerCase()} rate across ${folded
              .map((d) => `${vals[d].length} ${DIM_PLURAL[d].toLowerCase()}`).join(" and ")}`
            + "; hover it for the range."
          : split ? "" : "Each cell is one rate.",
        fixed.length
          ? ` Showing ${fixed.map((d) => `${DIM_LABELS[d].toLowerCase()}: ${label(d, vals[d][0])}`).join(", ")}.`
          : "",
      ].join("");

  return { table: empty ? null : wrap, caption, download, anySplit };
}
