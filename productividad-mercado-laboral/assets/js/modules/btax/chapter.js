/* ============================================================================
   chapter.js - the "Business Income Taxes" chapter: constants, data, charts
   ============================================================================
   The two across sections (profile, drivers) and the By-country "profile"
   section, translated from the chapter draft of 20 Nov 2026 (Eslava and
   Meléndez). They read five frames that aggregate the
   harmonized statutory-rate database:

     bt_profile_grid    base 2: one rate per sector x size x age, 16 x 88 rows
     bt_layer_moments   the chapter's order and each jurisdiction's moments
     bt_layer_sources   each jurisdiction's variance split by dimension
     bt_layer_r2        the pooled decomposition (all 16, or LAC only)
     bt_layer_dist      share of profiles at each distinct rate

   They are computed by build_btax_profiles.R, which stops unless every sigma,
   R2 and share it computes matches the number printed in the chapter.

   THREE LAYERS, ONE PER BASE. b2 is the 88 basic profiles (11 sectors x
   4 sizes x 2 ages); b3 adds eight firm attributes (location, foreign
   ownership, tax-haven links, reinvestment, new investment, government
   contracts, exporting, R&D); b4 adds special zones and PPP/maquila regimes.
   Every profile weighs the same: these are LEGAL POSSIBILITIES, not firms.

   THE CONSTANTS LIVE HERE, NOT IN constants.json. That file is generated from
   global_aux/constants.R, so a key added to it by hand disappears on the next
   build.
   ========================================================================= */

import { constants } from "../../core/format.js";
import { blankAxis, categoryAxis, btaxTheme, PLOT_CONFIG, font }
  from "../../charts/theme.js";
import { btaxRefLine } from "../../charts/refline.js";

/* ---- sections ----------------------------------------------------------- */

export const ACROSS_ADDED = ["profile", "drivers"];
export const ACROSS_LABELS = {
  profile: "Rate by firm profile",
  drivers: "Why rates differ",
};
export const WITHIN_ADDED = ["profile"];
export const WITHIN_LABELS = { profile: "Rate by firm profile" };

/* ---- layers, sizes, ages ------------------------------------------------ */

export const LAYERS = ["b2", "b3", "b4"];
export const LAYER_LABELS = {
  b2: "Sector, size and age",
  b3: "+ eight firm attributes",
  b4: "+ special zones and regimes",
};
export const LAYER_PROFILES = {
  b2: "the 88 basic profiles",
  b3: "the basic profiles plus eight firm attributes",
  b4: "every profile in the database",
};

/* Size "M" in the source is the simplified regime: a firm small enough to opt
   into it, shown as its own size class as the chapter does. */
export const SIZES = ["Simplified regime", "Smaller", "Middle", "Larger"];
export const AGES = ["Established", "Younger"];

/* The order of the per-jurisdiction decomposition's columns: the chapter's
   dimensions first, the non-additive remainder last. */
export const SOURCES = [
  "Sector", "Size", "Firm age", "Geography", "Foreign / nonresident",
  "Tax haven", "Reinvestment", "New investment", "Government contract",
  "Qualified exporter", "R&D", "Special zones", "PPP / Maquila", "Interactions",
];

/* Canvas heights, px. The drivers chart sizes itself to its bar count. */
export const H = { dist: 440 };
export const RATE_MAX = 50;

export function layerColors() {
  const K = constants();
  /* An ORDINAL ramp in one hue, pale to ink: each layer contains the one
     before it. Validated as ordinal (MED -> STEP -> INK). */
  return { b2: K.FED_INK_MED, b3: K.FED_INK_STEP, b4: K.FED_INK };
}

/* ---- helpers ------------------------------------------------------------ */

export const inScope = (row, scope) => scope !== "lac" || row.scope === "LAC";

/* Jurisdictions in the chapter's order: highest to lowest median rate across
   the 88 basic profiles. */
export function chapterCodes(moments, scope) {
  return moments.toRows()
    .filter((r) => r.layer === "b2" && inScope(r, scope))
    .sort((a, b) => a.chapter_order - b.chapter_order)
    .map((r) => r.code);
}

/* "35", "29.5", "13.3": one decimal at most, none when it would be ".0". */
export function rateText(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function shareText(v) {
  if (v >= 9.95) return v.toFixed(0);
  if (v >= 0.05) return v.toFixed(1);
  return v > 0 ? "<0.1" : "0";
}

/* "A, B and C" */
export function listText(xs) {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/* ===========================================================================
   How high the rate is: the general rate, as the chapter codes it
   ===========================================================================
   THE WORD IS THE SOURCE OF TRUTH. This section used to plot the August
   workbook's headline (sheet DF1), which picked a different rate in several
   countries -- Honduras 25% without its 5% solidarity contribution, Ecuador
   15% (the betting rate), Brazil 24%, Argentina 25% -- and netted the U.S.
   state rate of federal deductibility. The chapter does neither.

   The chapter's benchmark for the general statutory rate is the MIDDLE size
   class ("typically reflecting the general statutory rate"), so the general
   rate here is the base-2 profile of a middle-size, established firm in the
   "Other" sector, the one sector no statute singles out. U.S. states are the
   federal 21% plus the state rate, as the chapter combines them (California
   21 + 8.84 = 29.84%), and Texas's margin tax is included as the chapter's
   database codes it. */
export function generalRates({ profileGrid }) {
  const by = new Map();
  for (const r of profileGrid.toRows()) {
    if (r.sector !== "Other" || r.age !== "Established") continue;
    const o = by.get(r.code) ?? { code: r.code, scope: r.scope,
                                  chapter_order: r.chapter_order };
    o[r.size] = r.rate_pct;
    by.set(r.code, o);
  }
  return [...by.values()].map((o) => ({
    code: o.code, scope: o.scope, chapter_order: o.chapter_order,
    us: o.code.startsWith("US-"),
    general_pct: o.Middle, smaller_pct: o.Smaller, larger_pct: o.Larger,
    simplified_pct: o["Simplified regime"],
  }));
}

export const US_FEDERAL = 21;

/* 35 -> "35%", 29.84 -> "29.84%", 27.5 -> "27.5%". */
export const pctText = (v) => `${Number.parseFloat(v.toFixed(2))}%`;

export function generalRateFigure(frames, { scope }, labelOf) {
  const K = constants();
  const all = generalRates(frames);
  const rows = all.filter((r) => inScope(r, scope))
    /* Ranked by the rate; ties keep the chapter's order. */
    .sort((a, b) => a.general_pct - b.general_pct || b.chapter_order - a.chapter_order);
  const lev = rows.map((r) => labelOf(r.code));    // ascending: highest on top

  const hover = (r) => [
    `<b>${labelOf(r.code)}</b>`,
    `General rate: ${pctText(r.general_pct)}`
      + (r.us ? ` (federal 21% + state ${pctText(r.general_pct - US_FEDERAL)})` : ""),
    `Smaller firms: ${pctText(r.smaller_pct)}`,
    `Larger firms: ${pctText(r.larger_pct)}`,
    `Simplified regime: ${pctText(r.simplified_pct)}`,
  ].join("<br>");

  const us = rows.filter((r) => r.us);
  /* TRACE ORDER IS THE STACK ORDER: the federal layer first, so a state's own
     rate sits on top of it and carries the bar's one label -- the total. */
  const data = [
    us.length ? {
      type: "bar", orientation: "h", name: "U.S. federal layer (21%)",
      x: us.map(() => US_FEDERAL), y: us.map((r) => labelOf(r.code)),
      marker: { color: K.BTAX_LAYER },
      customdata: us.map(hover), hovertemplate: "%{customdata}<extra></extra>",
    } : null,
    {
      type: "bar", orientation: "h", name: "National or state rate",
      x: rows.map((r) => (r.us ? r.general_pct - US_FEDERAL : r.general_pct)),
      y: lev,
      marker: { color: K.BTAX_BASE },
      text: rows.map((r) => pctText(r.general_pct)),
      texttemplate: "%{text}", textposition: "outside",
      cliponaxis: false, constraintext: "none",
      textfont: font(10, { color: K.BTAX_LABEL }),
      customdata: rows.map(hover), hovertemplate: "%{customdata}<extra></extra>",
    },
  ].filter(Boolean);

  /* The LA11 mean is computed over the FULL frame, so the line does not move
     when the pill narrows the set. */
  const lac = all.filter((r) => r.scope === "LAC");
  const lacMean = lac.reduce((a, r) => a + r.general_pct, 0) / lac.length;
  const ref = btaxRefLine(lacMean, `LA11 average ${lacMean.toFixed(1)}%`,
                          { orientation: "h" });

  const layout = btaxTheme({
    barmode: "stack", bargap: 0.35,
    xaxis: blankAxis({ title: { text: "% of taxable profit" },
                       range: [0, Math.max(...rows.map((r) => r.general_pct)) * 1.12],
                       ticksuffix: "%" }),
    yaxis: categoryAxis({ categoryorder: "array", categoryarray: lev }),
    shapes: ref.shapes,
    annotations: ref.annotations,
  }, data, { hasLegend: true, canvasH: K.BT_CELL_H_RATE,
       marginL: 8, marginR: 60, marginT: 34 });

  const table = [...rows].reverse().map((r) => ({
    jurisdiction: labelOf(r.code), code: r.code, scope: r.scope,
    general_rate_pct: r.general_pct,
    federal_pct: r.us ? US_FEDERAL : null,
    state_pct: r.us ? r.general_pct - US_FEDERAL : null,
    smaller_firms_pct: r.smaller_pct, larger_firms_pct: r.larger_pct,
    simplified_regime_pct: r.simplified_pct,
  }));

  return { data, layout, config: PLOT_CONFIG, table, lacMean };
}

/* ===========================================================================
   What explains the variation: the pooled decomposition
   ===========================================================================
   Shares of the EXPLAINED sum of squares of a main-effects model with the
   jurisdiction as one more factor; R2 is explained over total. The
   jurisdiction is drawn in ink and the within-jurisdiction dimensions in the
   medium blue: the chapter's question is how much of the dispersion is
   between countries and how much is inside them. */
export function driversFigure({ r2 }, { layer, scope }) {
  const K = constants();
  const sample = scope === "lac" ? "lac" : "all";
  const rows = r2.toRows()
    .filter((r) => r.layer === layer && r.sample === sample)
    .sort((a, b) => a.share_pct - b.share_pct)    // ascending: largest on top
    .map((r) => ({ ...r, factor: factorLabel(r.factor) }));
  const height = 190 + 40 * rows.length;
  const where = sample === "lac" ? "the 11 Latin American countries"
                                 : "all 16 jurisdictions";

  const bar = (sub, name, color) => ({
    type: "bar", orientation: "h", name,
    x: sub.map((r) => r.share_pct),
    y: sub.map((r) => r.factor),
    marker: { color },
    text: sub.map((r) => (r.share_pct >= 0.05 ? `${r.share_pct.toFixed(1)}%` : "<0.1%")),
    texttemplate: "%{text}", textposition: "outside",
    cliponaxis: false, constraintext: "none",
    textfont: font(10, { color: K.BTAX_LABEL }),
    customdata: sub.map((r) =>
      `<b>${r.factor}</b><br>${r.share_pct.toFixed(2)}% of the explained variance`
      + `<br>Model R²: ${r.r2_pct.toFixed(1)}%; pooled σ ${r.sigma_pp.toFixed(2)} pp`
      + `<br>${LAYER_LABELS[layer]}, ${where}`),
    hovertemplate: "%{customdata}<extra></extra>",
  });

  const data = [
    bar(rows.filter((r) => r.factor === JURISDICTION),
        "Differences between jurisdictions", K.FED_INK),
    bar(rows.filter((r) => r.factor !== JURISDICTION),
        "Differences within jurisdictions", K.FED_INK_MED),
  ];

  const xMax = Math.max(...rows.map((r) => r.share_pct)) * 1.14;
  const layout = btaxTheme({
    barmode: "overlay", bargap: 0.35, height,
    xaxis: blankAxis({ title: { text: "% of the explained variance" },
                       range: [0, xMax], ticksuffix: "%" }),
    yaxis: categoryAxis({ categoryorder: "array",
                          categoryarray: rows.map((r) => r.factor) }),
  }, data, { hasLegend: true, canvasH: height,
       marginL: 8, marginR: 60, marginT: 16, marginB: 120 });

  return { data, layout, config: PLOT_CONFIG, height };
}

/* The chapter calls the between-country factor "Country"; this page says
   jurisdiction throughout, because four of the sixteen are U.S. states. */
const JURISDICTION = "Jurisdiction";
export const factorLabel = (f) => (f === "Country" ? JURISDICTION : f);

/* The drivers CSV: the pooled shares, then every jurisdiction's own, in one
   schema so the file opens as a single table. */
export function driversDownload({ r2, sources }, { layer, scope }, codes, labelOf) {
  const sample = scope === "lac" ? "lac" : "all";
  const pooled = r2.toRows()
    .filter((r) => r.layer === layer && r.sample === sample)
    .sort((a, b) => b.share_pct - a.share_pct)
    .map((r) => ({
      level: "Pooled",
      jurisdiction: sample === "lac" ? "Latin America (11)" : "All 16 jurisdictions",
      code: "", layer, profiles_counted: LAYER_LABELS[layer], dimension: factorLabel(r.factor),
      share_pct: r.share_pct, sd_pp: r.sigma_pp, r2_pct: r.r2_pct,
    }));
  const pos = new Map(codes.map((c, i) => [c, i]));
  const own = sources.toRows()
    .filter((r) => r.layer === layer && pos.has(r.code))
    .sort((a, b) => pos.get(a.code) - pos.get(b.code)
                    || SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source))
    .map((r) => ({
      level: "Jurisdiction", jurisdiction: labelOf(r.code), code: r.code, layer,
      profiles_counted: LAYER_LABELS[layer], dimension: r.source,
      share_pct: r.share_pct, sd_pp: r.sigma_pp, r2_pct: null,
    }));
  return [...pooled, ...own];
}

/* ===========================================================================
   By country: how the profiles spread across rates
   ===========================================================================
   Five-point bins, with 0% on its own: a profile that pays nothing is a
   different fact from one that pays 3%, and binning them together would hide
   exactly what the special regimes do. */
const BIN_EDGES = Array.from({ length: 11 }, (_, i) => i * 5);
export const BIN_LABELS = ["0%",
  ...BIN_EDGES.slice(1).map((e) => `${e - 5}–${e}%`)];

function binOf(rate) {
  if (rate <= 1e-9) return 0;
  return Math.min(Math.max(Math.ceil(rate / 5 - 1e-9), 1), BIN_EDGES.length - 1);
}

export function distRows({ dist }, code) {
  const rows = dist.toRows().filter((r) => r.code === code);
  const out = [];
  for (const layer of LAYERS) {
    const shares = new Array(BIN_LABELS.length).fill(0);
    for (const r of rows.filter((x) => x.layer === layer)) {
      shares[binOf(r.rate_pct)] += r.share;
    }
    shares.forEach((s, i) => out.push({ layer, bin: BIN_LABELS[i], share_pct: 100 * s }));
  }
  return out;
}

export function distFigure(frames, { code }, labelOf) {
  const rows = distRows(frames, code);
  const colors = layerColors();
  const binText = (b) => (b === "0%" ? "taxed at 0%"
    : `taxed above ${b.split("–")[0]}% and up to ${b.split("–")[1]}`);

  const data = LAYERS.map((layer) => {
    const sub = rows.filter((r) => r.layer === layer);
    return {
      type: "bar", name: LAYER_LABELS[layer],
      x: sub.map((r) => r.bin), y: sub.map((r) => r.share_pct),
      marker: { color: colors[layer] },
      customdata: sub.map((r) =>
        `<b>${labelOf(code)}</b><br>${LAYER_LABELS[layer]}`
        + `<br>${r.share_pct.toFixed(1)}% of profiles ${binText(r.bin)}`),
      hovertemplate: "%{customdata}<extra></extra>",
    };
  });

  const yMax = Math.max(...rows.map((r) => r.share_pct));
  const layout = btaxTheme({
    barmode: "group", bargap: 0.28, bargroupgap: 0.08, hovermode: "closest",
    xaxis: blankAxis({ type: "category", title: { text: "Statutory rate" },
                       categoryorder: "array", categoryarray: BIN_LABELS }),
    yaxis: blankAxis({ title: { text: "% of profiles" }, ticksuffix: "%",
                       range: [0, Math.min(100, yMax * 1.12)],
                       showgrid: true, gridcolor: "#E8EDF9" }),
  }, data, { hasLegend: true, canvasH: H.dist,
       marginL: 70, marginR: 24, marginT: 16, legendClearPx: 96 });

  const table = rows.map((r) => ({
    jurisdiction: labelOf(code), code, layer: r.layer,
    profiles_counted: LAYER_LABELS[r.layer], rate_bin: r.bin,
    share_of_profiles_pct: r.share_pct,
  }));
  return { data, layout, config: PLOT_CONFIG, table };
}
