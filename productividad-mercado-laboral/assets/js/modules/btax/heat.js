/* ============================================================================
   heat.js - the chapter's tables, as HTML heat tables
   ============================================================================
   plotly-BASIC has no heatmap trace, and a heatmap of rates would not be
   readable anyway without the number in each cell. So these are real <table>s:
   the value is printed, the fill only helps the eye find the high and the
   low. That also makes them their own accessible table view: a screen reader
   walks them by row and column header.

   ONE SEQUENTIAL SCALE, ONE HUE, pale to ink. The chapter's Table 1 uses a
   red-yellow-blue diverging scale centred on 25%, but a rate has no natural
   midpoint, so on this page it is a magnitude: light is low, dark is high.
   0% keeps the palest step and its printed "0", so a zero is never an empty
   cell.

   THEY ARE INTERACTIVE: a column header ranks the rows, a jurisdiction's name
   opens it in By country, and hovering a cell shows its detail and marks its
   row and column headers.
   ========================================================================= */

import { h } from "../../ui/dom.js";
import { SIZES, AGES, SOURCES, RATE_MAX, rateText, shareText, pctText } from "./chapter.js";

/* The ramp's stops, t in [0, 1]. The three blues are the house data inks
   (FED_INK_PALE, FED_INK_MED, FED_INK_STEP, FED_INK). */
const STOPS = [
  [0.00, [238, 243, 255]],
  [0.30, [174, 197, 254]],
  [0.50, [82, 131, 253]],
  [0.70, [46, 91, 209]],
  [1.00, [9, 28, 80]],
];

const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

function lum([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/* Fill and text ink for a value t in [0, 1]. The ink flips to white where
   the fill is dark enough for white to clear 4.5:1. */
export function heat(t) {
  const x = Math.min(Math.max(t, 0), 1);
  let i = 0;
  while (i < STOPS.length - 2 && x > STOPS[i + 1][0]) i++;
  const [t0, c0] = STOPS[i];
  const [t1, c1] = STOPS[i + 1];
  const f = (x - t0) / (t1 - t0);
  const rgb = c0.map((v, k) => v + f * (c1[k] - v));
  return { bg: toHex(rgb), ink: lum(rgb) < 0.19 ? "#FFFFFF" : "#010D2B" };
}

const GRADIENT = `linear-gradient(to right, ${STOPS
  .map(([t, c]) => `${toHex(c)} ${Math.round(100 * t)}%`).join(", ")})`;

/* The scale key: a gradient bar with its ticks, plus the split-cell swatch
   when the table has any split cell. */
export function heatLegend({ label, ticks, max, suffix = "%", split = false }) {
  return h("div.bt-heat-legend", null,
    h("div.bt-heat-key", null,
      h("span.bt-heat-key-label", null, label),
      h("div.bt-heat-key-bar", null,
        h("div.bt-heat-key-ramp", { style: { background: GRADIENT } }),
        /* The end ticks align to the bar's ends instead of centring on
           them, so "0%" does not run into the label on its left. */
        h("div.bt-heat-key-ticks", null, ticks.map((v, i) =>
          h("span", { style: {
            left: `${(100 * v) / max}%`,
            transform: i === 0 ? "none"
              : i === ticks.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
          } }, `${v}${suffix}`))))),
    split
      ? h("div.bt-heat-key", null,
          h("span.bt-heat-split-swatch", { "aria-hidden": "true" }),
          h("span.bt-heat-key-label", null,
            "Split cell: established firms upper left, younger firms lower right"))
      : null);
}

/* A one-line instruction under the key: what the table does when used. */
export const hint = (text) => h("p.bt-heat-hint", null, text);

/* ===========================================================================
   Interaction shared by every table
   ===========================================================================
   ONE TOOLTIP FOR THE PAGE, positioned at the pointer. It replaces the native
   `title`, which waits a second before appearing and cannot be styled; the
   numbers in it are the same ones the cell prints, at full precision, plus
   the context the cell has no room for.

   A CROSSHAIR: hovering a cell marks its row header and its column header, so
   a reader 40 rows down a 64-row table still knows which sector and which
   jurisdiction they are looking at. */
const TIPS = new WeakMap();
let tipEl = null;

function tip() {
  if (!tipEl) {
    tipEl = h("div.bt-tip", { "aria-hidden": "true" });
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

function placeTip(x, y) {
  const t = tip();
  const pad = 14;
  const box = t.getBoundingClientRect();
  let left = x + pad;
  let top = y + pad;
  if (left + box.width > window.innerWidth - 8) left = x - box.width - pad;
  if (top + box.height > window.innerHeight - 8) top = y - box.height - pad;
  t.style.left = `${Math.max(8, left)}px`;
  t.style.top = `${Math.max(8, top)}px`;
}

function showTip(lines, x, y) {
  const [first, ...rest] = lines;
  const t = tip();
  t.replaceChildren(h("strong", null, first), ...rest.map((l) => h("span", null, l)));
  t.classList.add("is-on");
  placeTip(x, y);
}

/* Exported so a re-render can close a tooltip whose cell it just removed:
   a removed cell never fires mouseleave. */
export function hideTip() {
  if (tipEl) tipEl.classList.remove("is-on");
}

export const withTip = (el, lines) => {
  TIPS.set(el, lines);
  return el;
};

export function wire(table) {
  let hot = [];
  const cool = () => {
    for (const el of hot) el.classList.remove("is-hot");
    hot = [];
  };
  table.addEventListener("mouseover", (ev) => {
    const td = ev.target.closest("td");
    cool();
    if (!td || !table.contains(td)) { hideTip(); return; }
    const tr = td.parentElement;
    const col = td.dataset.col;
    hot = [...tr.querySelectorAll("th")];
    if (col !== undefined) {
      hot.push(...table.querySelectorAll(`thead th[data-col="${col.replace(/"/g, '\\"')}"]`));
    }
    /* In the profile table a jurisdiction's name spans its four size rows and
       lives in the first of them only. */
    const group = tr.parentElement.querySelector("th.bt-heat-juris");
    if (group) hot.push(group);
    for (const el of hot) el.classList.add("is-hot");
    const lines = TIPS.get(td);
    if (lines) showTip(lines, ev.clientX, ev.clientY);
    else hideTip();
  });
  table.addEventListener("mousemove", (ev) => {
    if (tipEl?.classList.contains("is-on")) placeTip(ev.clientX, ev.clientY);
  });
  table.addEventListener("mouseleave", () => { cool(); hideTip(); });
  return table;
}

/* A sortable column header. `sort` is {key, dir} or null; the first click on
   a column ranks it high to low, the next one low to high. */
export function sortHead(label, key, { sort, onSort, cls = null, col = null, what = label }) {
  const active = sort?.key === key;
  const attrs = {
    scope: "col",
    class: [cls, active ? "is-sorted" : null].filter(Boolean).join(" ") || null,
    "data-col": col,
    "aria-sort": active ? (sort.dir === "desc" ? "descending" : "ascending") : null,
  };
  if (!onSort) return h("th", attrs, label);
  return h("th", attrs,
    h("button.bt-sort", {
      type: "button",
      title: active && sort.dir === "desc" ? `Rank by ${what}, lowest first`
                                           : `Rank by ${what}, highest first`,
      onclick: () => { hideTip(); onSort(key); },
    }, label,
    h("span.bt-sort-mark", { "aria-hidden": "true" },
      active ? (sort.dir === "desc" ? " ↓" : " ↑") : "")));
}

/* The first header: a plain label in the default order, a button back to it
   once the table has been re-ranked. */
export function orderHead(sort, onSort, label = "Jurisdiction") {
  if (!onSort || !sort) {
    return h("th.bt-heat-corner.bt-heat-sticky", { scope: "col" }, label);
  }
  return h("th.bt-heat-corner.bt-heat-sticky", { scope: "col" },
    h("button.bt-sort", {
      type: "button", title: "Back to the default order",
      onclick: () => { hideTip(); onSort(null); },
    }, label, h("span.bt-sort-reset", null, "Reset order")));
}

function jurisCell(code, { labelOf, nameOf, onPick, rowspan = 1 }) {
  return h("th.bt-heat-juris.bt-heat-sticky", {
    scope: rowspan > 1 ? "rowgroup" : "row",
    rowspan: rowspan > 1 ? rowspan : null,
  }, onPick
    ? h("button.bt-juris-link", {
        type: "button", title: `Open ${nameOf(code)} in By country`,
        onclick: () => { hideTip(); onPick(code); },
      }, labelOf(code))
    : labelOf(code));
}

/* Rank `codes` by `value(code)`; null values sink to the bottom in both
   directions, ties keep the incoming order. */
export function rank(codes, value, dir) {
  const pos = new Map(codes.map((c, i) => [c, i]));
  return [...codes].sort((x, y) => {
    const a = value(x);
    const b = value(y);
    if (a === null && b === null) return pos.get(x) - pos.get(y);
    if (a === null) return 1;
    if (b === null) return -1;
    return (dir === "desc" ? b - a : a - b) || pos.get(x) - pos.get(y);
  });
}

const ppText = (v) => `${Number.parseFloat(Math.abs(v).toFixed(2))} pp`;

/* ===========================================================================
   Table 1: the rate of every basic profile
   ===========================================================================
   Rows are jurisdiction x size, columns the eleven sectors -- the chapter's
   table turned on its side, so that the sector names fit as headers and the
   rows scroll the way a page does. Established and younger firms share a cell
   and split it only where the statute treats them differently (76 of the
   1,408 pairs: Colombia, the Dominican Republic, Ecuador and Spain).

   `size` narrows the rows to one size class (one row per jurisdiction, so the
   jurisdictions can be compared down a column); `age` shows one age instead
   of the split. A sector header RANKS the jurisdictions by that sector's rate
   -- of the size shown, or of middle-size firms, the chapter's benchmark,
   when all four are shown. */
export function profileTable(gridRows, codes, {
  labelOf, nameOf, ariaLabel, size = "all", age = "both",
  sort = null, onSort = null, onPick = null,
}) {
  hideTip();
  const rate = new Map();
  const sectorOrder = new Map();
  for (const r of gridRows) {
    rate.set(`${r.code}|${r.sector}|${r.size}|${r.age}`, r.rate_pct);
    sectorOrder.set(r.sector, r.sector_order);
  }
  const sectors = [...sectorOrder.keys()].sort((a, b) => sectorOrder.get(a) - sectorOrder.get(b));
  const get = (code, sector, sz, a) => rate.get(`${code}|${sector}|${sz}|${a}`);
  const general = (code) => get(code, "Other", "Middle", "Established");

  const single = codes.length === 1;
  const sizes = size === "all" || single ? SIZES : [size];
  const showSize = sizes.length > 1;
  const sortAge = age === "younger" ? "Younger" : "Established";
  const sortSize = showSize ? "Middle" : sizes[0];
  const order = sort && sectors.includes(sort.key)
    ? rank(codes, (c) => get(c, sort.key, sortSize, sortAge) ?? null, sort.dir)
    : codes;

  let anySplit = false;
  const sizeWord = (sz) => (sz === "Simplified regime" ? "simplified regime"
                                                       : `${sz.toLowerCase()} firms`);
  const versus = (code, v) => {
    const g = general(code);
    const d = v - g;
    if (Math.abs(d) < 0.005) return `Same as its general rate (${pctText(g)})`;
    return `${d > 0 ? "+" : "−"}${ppText(d)} against its general rate (${pctText(g)})`;
  };

  const cell = (code, sector, sz, col) => {
    const est = get(code, sector, sz, "Established");
    const yng = get(code, sector, sz, "Younger");
    const where = `${sector}, ${sizeWord(sz)}`;
    if (est === undefined) return h("td.bt-heat-na", { "data-col": col }, "–");
    const split = age === "both" && Math.abs(est - yng) >= 1e-9;
    if (!split) {
      const v = age === "younger" ? yng : est;
      const who = age === "both" ? "Rate" : age === "younger" ? "Younger firms" : "Established firms";
      const c = heat(v / RATE_MAX);
      return withTip(
        h("td", { "data-col": col, style: { background: c.bg, color: c.ink } }, rateText(v)),
        [nameOf(code), where, `${who}: ${pctText(v)}`, versus(code, v)]);
    }
    anySplit = true;
    const a = heat(est / RATE_MAX);
    const b = heat(yng / RATE_MAX);
    return withTip(h("td.bt-heat-split", {
      "data-col": col,
      style: { background: `linear-gradient(to bottom right, ${a.bg} calc(50% - 0.5px),`
                           + ` ${b.bg} calc(50% + 0.5px))` },
    },
    h("span.bt-split-a", { style: { color: a.ink } }, rateText(est)),
    h("span.bt-split-b", { style: { color: b.ink } }, rateText(yng))),
    [nameOf(code), where, `Established firms: ${pctText(est)}`,
     `Younger firms: ${pctText(yng)}`, versus(code, est)]);
  };

  const table = h("table.bt-heat.bt-heat-profile", { "aria-label": ariaLabel },
    h("thead", null, h("tr", null,
      single ? null : orderHead(sort, onSort),
      showSize ? h("th.bt-heat-corner", { scope: "col" }, "Firm size") : null,
      sectors.map((s, i) => sortHead(s, s, {
        sort, onSort: single ? null : onSort, col: String(i),
        what: `the ${s.toLowerCase()} rate`,
      })))),
    order.map((code) => h("tbody", null, sizes.map((sz, i) => h("tr", null,
      !single && i === 0
        ? jurisCell(code, { labelOf, nameOf, onPick, rowspan: sizes.length })
        : null,
      showSize ? h("th.bt-heat-size", { scope: "row" }, sz) : null,
      sectors.map((s, k) => cell(code, s, sz, String(k))))))));

  return { table: h("div.bt-heat-wrap", { class: single || !showSize ? "is-short" : null },
                    wire(table)),
           anySplit };
}

/* ===========================================================================
   Each jurisdiction's own decomposition
   ===========================================================================
   Rows are jurisdictions, columns the dimensions present in the layer; a
   cell is the share of THAT jurisdiction's variance across profiles due to
   the dimension. "Interactions" is the remainder no single dimension carries
   on its own -- a rate that depends on a combination of them. Any column
   ranks the rows; the two flat jurisdictions sink to the bottom. */
export function driversTable(sourceRows, codes, {
  layer, labelOf, nameOf, sort = null, onSort = null, onPick = null,
}) {
  hideTip();
  const rows = sourceRows.filter((r) => r.layer === layer);
  const present = SOURCES.filter((s) => rows.some((r) => r.source === s));
  const get = new Map(rows.map((r) => [`${r.code}|${r.source}`, r]));
  const first = (code) => get.get(`${code}|${present[0]}`);
  const sigmaOf = (code) => first(code)?.sigma_pp ?? 0;
  const flatOf = (code) => first(code)?.flat ?? true;

  const valid = sort && (sort.key === "sigma" || present.includes(sort.key));
  const order = valid
    ? rank(codes, (c) => (sort.key === "sigma" ? sigmaOf(c)
      : flatOf(c) ? null : (get.get(`${c}|${sort.key}`)?.share_pct ?? 0)), sort.dir)
    : codes;
  const shown = valid ? sort : null;

  const table = h("table.bt-heat.bt-heat-matrix",
    { "aria-label": "Share of each jurisdiction's rate variance by dimension" },
    h("thead", null, h("tr", null,
      orderHead(shown, onSort),
      sortHead("Std. dev. (pp)", "sigma", { sort: shown, onSort, cls: "bt-heat-sigma",
                                            col: "sigma", what: "standard deviation" }),
      present.map((s) => sortHead(s, s, { sort: shown, onSort, col: s,
                                          what: `the share due to ${s.toLowerCase()}` })))),
    h("tbody", null, order.map((code) => {
      const sigma = sigmaOf(code);
      const name = nameOf(code);
      return h("tr", null,
        jurisCell(code, { labelOf, nameOf, onPick }),
        withTip(h("td.bt-heat-sigma", { "data-col": "sigma" }, sigma.toFixed(2)),
                [name, `Standard deviation across profiles: ${sigma.toFixed(2)} pp`]),
        flatOf(code)
          ? withTip(h("td.bt-heat-flat", { colspan: present.length },
                      "One rate for every profile: nothing to decompose"),
                    [name, "A single rate for every profile in this layer"])
          : present.map((s) => {
              const r = get.get(`${code}|${s}`);
              const v = r ? r.share_pct : 0;
              if (v < 0.05) {
                return withTip(h("td.bt-heat-zero", { "data-col": s }, "–"),
                               [name, `${s} does not change the rate here`]);
              }
              const c = heat(v / 100);
              return withTip(
                h("td", { "data-col": s, style: { background: c.bg, color: c.ink } },
                  shareText(v)),
                [name, `${s}: ${v.toFixed(1)}% of its variance`,
                 `${r.sigma_part_pp.toFixed(2)} of its ${sigma.toFixed(2)} pp standard deviation`,
                 ...(s === "Interactions"
                   ? ["Rates that depend on a combination of dimensions"] : [])]);
            }));
    })));
  return h("div.bt-heat-wrap.is-short.is-fit", null, wire(table));
}

/* The profile section's CSV: what the table shows, in its default order. */
export function profileDownload(gridRows, codes, labelOf, { size = "all", age = "both" } = {}) {
  const pos = new Map(codes.map((c, i) => [c, i]));
  return gridRows
    .filter((r) => pos.has(r.code)
                   && (size === "all" || r.size === size)
                   && (age === "both" || r.age.toLowerCase() === age))
    .sort((a, b) => pos.get(a.code) - pos.get(b.code)
                    || a.sector_order - b.sector_order
                    || a.size_order - b.size_order
                    || AGES.indexOf(a.age) - AGES.indexOf(b.age))
    .map((r) => ({ jurisdiction: labelOf(r.code), code: r.code, sector: r.sector,
                   size: r.size, age: r.age, rate_pct: r.rate_pct }));
}
