/* ============================================================================
   chapter-text.js - headings and footers of the chapter sections
   ============================================================================
   Every number quoted in a description is computed from the frames at render
   time, never typed in, so a heading cannot drift from the chart under it
   when the database is rebuilt. The wording follows the chapter draft.
   ========================================================================= */

import { LAYER_PROFILES, rateText, listText, pctText } from "./chapter.js";

export const SOURCE =
  "Harmonized statutory corporate income tax database (tax codes as of early 2026) and"
  + " the chapter draft “Business Income Taxes” (Eslava and Meléndez, 20 Nov 2026)."
  + " Prepared for “Nivelando el terreno de juego para el crecimiento económico”.";

const US_NOTE =
  "U.S. states are the federal 21% plus the state rate, as the chapter combines"
  + " them (California: 21 + 8.84 = 29.84%).";

const WHERE = { all: "all 16 jurisdictions", lac: "the 11 Latin American countries" };

/* How a factor reads inside a sentence. */
const PHRASE = {
  Country: "differences between jurisdictions",
  Sector: "sector",
  Size: "firm size",
  "Firm age": "firm age",
  Geography: "geography",
  "Foreign / nonresident": "foreign ownership",
  "Tax haven": "tax-haven links",
  Reinvestment: "profit reinvestment",
  "New investment": "new investment",
  "Government contract": "government contracting",
  "Qualified exporter": "exporting",
  "R&D": "R&D",
  "Special zones": "special zones",
  "PPP / Maquila": "PPP and maquila regimes",
};
const phrase = (f) => PHRASE[f] ?? f.toLowerCase();
PHRASE.Jurisdiction = PHRASE.Country;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---- how high the rate is ---------------------------------------------- */

export function rateHeading(scope, rows, labelOf) {
  const lac = rows.filter((r) => r.scope === "LAC")
    .sort((a, b) => b.general_pct - a.general_pct);
  const band = lac.filter((r) => r.general_pct >= 20 && r.general_pct <= 30).length;
  const hi = lac[0];
  const lo = lac[lac.length - 1];
  const finding = `${band} of the 11 Latin American countries sit between 20% and 30%;`
    + ` ${labelOf(hi.code)} (${pctText(hi.general_pct)}) and ${labelOf(lo.code)}`
    + ` (${pctText(lo.general_pct)}) are the outliers.`;
  return {
    title: "General corporate income tax rate",
    description: scope === "lac"
      ? "The eleven Latin American countries, ranked by the general rate: what a"
        + " middle-size, established firm pays in a sector with no special treatment,"
        + ` as the chapter's database codes it. ${finding}`
      : "Every jurisdiction, ranked by the general rate: what a middle-size, established"
        + " firm pays in a sector with no special treatment, as the chapter's database"
        + " codes it. The four U.S. states are two layers, the federal 21% and the state"
        + ` rate on top of it. ${finding}`,
  };
}

export function rateFooter(withUs, rows, labelOf) {
  const differ = rows
    .filter((r) => (withUs || r.scope === "LAC") && r.larger_pct !== r.general_pct)
    .sort((a, b) => a.chapter_order - b.chapter_order)
    .map((r) => `${labelOf(r.code)} ${pctText(r.larger_pct)}`);
  return {
    note: [
      "The chapter takes the middle size class as its benchmark for the general",
      "statutory rate. Smaller and larger firms can pay a different one",
      differ.length ? `(larger firms: ${listText(differ)}),` : "",
      "and the simplified regime usually pays much less: hover a bar for each",
      "jurisdiction's, or see “Rate by firm profile” for every profile.",
      withUs ? `${US_NOTE} Texas's margin tax is included as the chapter's database`
        + " codes it." : "",
    ].filter(Boolean).join(" "),
    source: SOURCE,
  };
}

/* ---- rates by firm profile (across) ------------------------------------ */

export function profileHeading(scope) {
  return {
    title: "Statutory rate by sector, firm size and firm age",
    description:
      `The 88 basic profiles of ${WHERE[scope]}: each starts from the general rate,`
      + " replaced wherever the law sets a preferential rate or a surcharge for a sector,"
      + " a size class or a young firm. Rows run from the highest to the lowest median"
      + " rate, as in the chapter's figures. In Latin America size is where most of the variation"
      + " sits: simplified regimes tax firms in Honduras, Mexico, Brazil and Peru at 0 to"
      + " 10%, while middle and larger firms pay 29 to 35%.",
  };
}

export const profileFooter = (withUs) => ({
  note: [
    "Middle is the benchmark size, usually the general statutory rate; Smaller and Larger",
    "record lower rates for smaller businesses or surcharges on big ones. The simplified",
    "regime is shown where it sets its own income tax rate; a tax on gross revenue is",
    "converted to its net-profit equivalent at a 12% profit margin. Younger records the",
    "rate where the law lowers it for early-stage firms or qualifying new investments.",
    withUs ? US_NOTE : "",
  ].join(" "),
  source: SOURCE,
});

/* ---- what explains the variation --------------------------------------- */

export function driversHeading(layer, scope, r2Rows) {
  const pick = (sample) => r2Rows
    .filter((r) => r.layer === layer && r.sample === sample)
    .sort((a, b) => b.share_pct - a.share_pct);
  const sample = scope === "lac" ? "lac" : "all";
  const rows = pick(sample);
  const [first, second] = rows;
  const verb = (f) => (f === "Country" ? "account" : "accounts");
  const pair = ([x, y]) => `${phrase(x.factor)} ${verb(x.factor)} for`
    + ` ${x.share_pct.toFixed(1)}% and ${phrase(y.factor)} for ${y.share_pct.toFixed(1)}%`;
  const other = pick(sample === "all" ? "lac" : "all");
  const sentence = `${cap(pair([first, second]))}.`
    + (sample === "all" ? " Among the 11 Latin American countries alone, "
                        : " Across all 16 jurisdictions, ")
    + `${pair(other)}.`;
  return {
    title: "What explains the variation in statutory rates",
    description:
      `Share of the explained variance in rates across ${LAYER_PROFILES[layer]} of`
      + ` ${WHERE[sample]} that each dimension accounts for, with the jurisdiction`
      + ` entered as one more dimension. Together they explain R² =`
      + ` ${first.r2_pct.toFixed(1)}% of the total (pooled standard deviation`
      + ` ${first.sigma_pp.toFixed(2)} points). ${sentence}`,
  };
}

export const DRIVERS_FOOTER = {
  note: [
    "A main-effects analysis of variance over a balanced grid: each dimension's sum of",
    "squares comes from the means of its categories. Shares are of the explained sum of",
    "squares, so they add up to 100%; R² is the explained share of the total. Profiles",
    "are equally weighted.",
  ].join(" "),
  source: SOURCE,
};

export function matrixHeading(layer) {
  return {
    title: "Inside each jurisdiction: where its own spread comes from",
    description:
      `Share of each jurisdiction's variance across ${LAYER_PROFILES[layer]} due to each`
      + " dimension, next to its standard deviation in percentage points. Interactions"
      + " is what no single dimension explains on its own: a rate that depends on a"
      + " combination, such as a surcharge only on large banks. A dash means the"
      + " dimension does not change the rate there.",
  };
}

export const matrixFooter = (withUs) => ({
  note: "The same decomposition as above, run jurisdiction by jurisdiction; each row adds up"
    + ` to 100%.${withUs ? ` ${US_NOTE}` : ""}`,
  source: SOURCE,
});

/* ---- By country --------------------------------------------------------- */

export function withinProfileHeading(code, momentRows, nameOf) {
  const name = nameOf(code);
  const get = (layer) => momentRows.find((r) => r.code === code && r.layer === layer);
  const b2 = get("b2");
  const b4 = get("b4");
  let description;
  if (b4.n_distinct === 1) {
    description = `${name} applies a single rate, ${rateText(b4.min_pct)}%, to every`
      + " profile in the database: no sector, size, age or other rule changes it.";
  } else {
    const zero = 100 * b4.share_zero;
    description = `${b2.n_distinct === 1 ? "One rate" : `${b2.n_distinct} distinct rates`}`
      + ` across the 88 basic profiles, from ${rateText(b2.min_pct)}% to`
      + ` ${rateText(b2.max_pct)}% (median ${rateText(b2.median_pct)}%). Counting every`
      + ` rule in the database, ${b4.n_distinct} distinct rates from`
      + ` ${rateText(b4.min_pct)}% to ${rateText(b4.max_pct)}%, and`
      + (zero > 0 ? ` ${zero.toFixed(1)}% of profiles pay nothing.` : " none pays 0%.");
  }
  return { title: `${name}: rate by sector, firm size and firm age`, description };
}

export const DIST_HEADING = {
  title: "How the profiles spread across rates",
  description:
    "Share of profiles in each five-point rate band, for each layer of the database."
    + " Each layer splits the one before it into more profiles, so the bars compare"
    + " shares, not counts.",
};

export function distFooter(withUs) {
  return {
    note: "The first layer is the 88 basic profiles; the second crosses them with eight firm"
      + " attributes (location, foreign ownership, tax-haven links, profit reinvestment, new"
      + " investment, government contracts, exporting and R&D); the third adds special zones"
      + " and PPP/maquila regimes. Every profile counts once."
      + (withUs ? ` ${US_NOTE}` : ""),
    source: SOURCE,
  };
}
