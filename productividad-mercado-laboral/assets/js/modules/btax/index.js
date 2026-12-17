/* ============================================================================
   index.js - the Business Taxes module
   ============================================================================
   Ports btax_server (btax.R:831), btax_across_server (:356),
   btax_within_server (:545) and tabs/ui/btax.R.

   SIXTEEN JURISDICTIONS, AND THE FOUR US STATES STAY APART. This module does
   not use US4: interstate variation is what the chapter is about, and Texas
   does not tax profit at all. BTAX_FLAG_MAP extends COUNTRY_FLAG_MAP with
   us-ca / us-tx / us-fl / us-ny, which flagcdn serves as subdivisions.
   BTAX_WITHIN_CODES excludes US-FED: the federal layer is a component of the
   four state rates, not a place with its own regimes, and it has no row in any
   sheet but CIT. The flag row's value is the CODE, not the name -- "US -
   California" is not a country name and every btax frame is keyed by code.

   ALONE AMONG THE FOUR MODULES IT HAS ONE DRAWER: Downloads. Both views pass
   no detail label, because the rules became a By-country SECTION.

   IT IS ALSO THE ONLY MODULE WITH A SECTIONED BY-COUNTRY VIEW, and the only
   one whose canvas has to COLLAPSE: twelve of the sixteen jurisdictions have
   no bracket schedule. In Shiny that was a conditionalPanel on an output flag
   needing suspendWhenHidden = FALSE (or the flag was never computed and the
   panel never opened), deliberately NOT a uiOutput that rebuilds the plot.
   Here the canvas is simply shown or hidden; the heading renders either way
   and says what is there instead of a chart.

   THE CHAPTER SECTIONS. "Rate by firm profile" and "Why rates differ"
   (across) and "Rate by firm profile" (By country) translate the chapter draft "Business
   Income Taxes" of 20 Nov 2026. Their data, charts and prose are in
   chapter.js, heat.js and chapter-text.js; this file only mounts them.
   ========================================================================= */

import { h, fill } from "../../ui/dom.js";
import { moduleLayout, gridCell, sectionShell, foldableTop } from "../../ui/layout.js";
import { topicTitle, viewSwitch, sectionBar, filterBar, filterCell, pillGroup,
         flagRow, chartHeading, chartFooter } from "../../ui/chrome.js";
import { createStore } from "../../core/store.js";
import { constants } from "../../core/format.js";
import { wireDownloads, today } from "../../core/download.js";
import * as F from "./figures.js";
import * as T from "./tables.js";
import * as TXT from "./text.js";
import * as C from "./chapter.js";
import * as HT from "./heat.js";
import * as CT from "./chapter-text.js";
import * as PV from "./pivot.js";

const TOPIC = "btax";

/* The fields a shared link carries, after the topic and the view.
   Anything equal to its default is omitted, so the common URL stays
   `#/btax`. */
const SHARE_FIELDS = ["scope", "panel", "layer", "section", "code", "age"];

/* By country's age filter, as the URL spells it. */
const AGE_PILLS = { both: "Both", established: "Established", younger: "Younger" };

export async function mount({ el, db, selection = {}, persist = null }) {
  const K = constants();
  const [citRate, citMatrix, regimes, rateSchedule,
         profileGrid, moments, sources, r2, dist] =
    await db.load("bt_cit_rate", "bt_cit_matrix", "bt_regimes", "bt_rate_schedule",
                  "bt_profile_grid", "bt_layer_moments", "bt_layer_sources",
                  "bt_layer_r2", "bt_layer_dist");

  const schedFrames = { rateSchedule };

  /* The chapter sections are APPENDED to the lists constants.json carries, so
     the original sections keep their ids, their order and their defaults. */
  const ACROSS_SECTIONS = [...K.BTAX_SECTIONS, ...C.ACROSS_ADDED];
  const ACROSS_LABELS = { ...K.BTAX_SECTION_LABELS, ...C.ACROSS_LABELS };
  const WITHIN_SECTIONS = [...K.BTAX_WITHIN_SECTIONS, ...C.WITHIN_ADDED];
  const WITHIN_LABELS = { ...K.BTAX_WITHIN_SECTION_LABELS, ...C.WITHIN_LABELS };

  /* The short label is the one the rate chart already uses ("California");
     the full name ("US - California") goes in tooltips. */
  const shortLabel = new Map(citRate.toRows().map((r) => [r.code, r.label]));
  const labelOf = (code) => shortLabel.get(code) ?? K.BTAX_CODE_TO_NAME[code] ?? code;
  const nameOf = (code) => K.BTAX_CODE_TO_NAME[code] ?? labelOf(code);

  const masthead = topicTitle("Business taxes", null, null);

  const across = moduleLayout({
    topic: TOPIC, view: "across", subtitle: TXT.VIEW_SUBTITLE.across,
    detailLabel: null,
  });
  const within = moduleLayout({
    topic: TOPIC, view: "within", subtitle: TXT.VIEW_SUBTITLE.within,
    detailLabel: null, hasPlotControls: true,
  });
  el.append(masthead, across.el, within.el);

  const { switchHosts } = foldableTop(el, [across, within]);

  /* ---- across: the rate, then the chapter's four sections -------------- */
  /* A block is a heading, an HTML body and a footer: the chapter's tables are
     HTML, not plotly, so they do not go through gridCell. */
  const block = () => {
    const heading = h("div");
    const body = h("div");
    const footer = h("div");
    return { heading, body, footer,
             el: h("div.across-cell.across-cell-full.bt-block", null, heading, body, footer) };
  };
  const cellRate = gridCell(K.BT_CELL_H_RATE, { id: "btax-across-plot_rate" });
  const profileBlock = block();
  const cellDrivers = gridCell(400, { id: "btax-across-plot_drivers" });
  const matrixBlock = block();
  const sectionsAcross = [
    sectionShell("rate", cellRate.el),
    sectionShell("profile", profileBlock.el),
    sectionShell("drivers", cellDrivers.el, matrixBlock.el),
  ];
  fill(across.slots.main, sectionsAcross.map((s) => s.el));

  /* ---- within: two sections -------------------------------------------- */
  /* No default heading+plot branch, unlike the other modules: this canvas has
     to be able to collapse, which a fixed branch cannot express. */
  const schedHeading = h("div");
  const schedPlot = h("div", { id: "btax-within-plot",
                             style: { height: `${K.BT_WITHIN_H}px` } });
  const schedFooter = h("div");
  const schedCanvas = h("div.plot-spinner.plot-scroll", null, schedPlot);
  const scheduleCell = h("div.across-cell.across-cell-full", null,
                         schedHeading, schedCanvas, schedFooter);
  /* The text section carries a READING MEASURE (1200px). It is prose: at
     1600px its value column runs ~150 characters per line. Charts and data
     tables stay uncapped. */
  const rulesHost = h("div.across-cell.across-cell-full.btax-text-section");

  const withinProfile = block();
  const cellDist = gridCell(C.H.dist, { id: "btax-within-plot_dist" });

  const sectionsWithin = [
    sectionShell("schedule", scheduleCell),
    sectionShell("rules", rulesHost),
    sectionShell("profile", withinProfile.el, cellDist.el),
  ];
  fill(within.slots.main, sectionsWithin.map((s) => s.el));

  /* ---- state ------------------------------------------------------------ */
  const store = createStore({
    view: "across",
    scope: "all",                              /* all | lac */
    panel: ACROSS_SECTIONS[0],                 /* the across section */
    layer: C.LAYERS[0],                        /* b2 | b3 | b4, for "drivers" */
    section: WITHIN_SECTIONS[0],               /* the By-country section */
    code: K.BTAX_WITHIN_DEFAULT,
    age: "both",                               /* and its cells */
  }, {
    onRender: render,
    /* A shared link is typed by hand often enough to arrive with a value no
       pill offers; it falls back to the default instead of hiding every
       section. */
    normalize: (s) => ({
      ...s,
      scope: s.scope === "lac" ? "lac" : "all",
      panel: ACROSS_SECTIONS.includes(s.panel) ? s.panel : ACROSS_SECTIONS[0],
      layer: C.LAYERS.includes(s.layer) ? s.layer : C.LAYERS[0],
      section: WITHIN_SECTIONS.includes(s.section) ? s.section : WITHIN_SECTIONS[0],
      code: K.BTAX_WITHIN_CODES.includes(s.code) ? s.code : K.BTAX_WITHIN_DEFAULT,
      age: s.age in AGE_PILLS ? s.age : "both",
    }),
  });

  /* Seed from the URL before the first render, so a shared link opens on
     what it names rather than on the default and then jumping. */
  if (Object.keys(selection).length) store.set(selection);

  /* And keep the URL in step. replaceState, not push: a filter click is
     not a navigation. */
  if (persist) {
    store.subscribe((st) => {
      const fields = {};
      for (const f of SHARE_FIELDS) {
        if (st[f] !== undefined && st[f] !== store.defaults()[f]) fields[f] = st[f];
      }
      persist(st.view, fields);
    });
  }

  const pick = (key) => (value) => store.set({ [key]: value });
  const pills = (labels, active, onPick) => pillGroup(
    Object.entries(labels).map(([value, label]) => ({ value, label })), active, onPick);

  /* ---- what the tables remember between renders ------------------------ */
  /* The rankings are NOT in the URL: they are a way of
     reading a table, not a selection anybody would share. They survive a
     change of filter, so a reader who ranked by manufacturing can switch to
     Latin America only and keep the ranking. */
  const tableUi = { profileSort: null, matrixSort: null };

  /* A header click: a new column ranks high to low, the same one flips, and
     null (the reset button) goes back to the chapter's order. */
  const sortWith = (field) => (key) => {
    const cur = tableUi[field];
    tableUi[field] = key === null ? null
      : cur?.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" }
      : { key, dir: "desc" };
    store.render();
  };

  /* A jurisdiction's name in any table opens its own page. */
  const openProfile = (code) => {
    store.set({ view: "within", section: "profile", code });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  function renderControls(s) {
    for (const host of switchHosts) {
      fill(host, viewSwitch(s.view, "Business taxes view", (view) => store.set({ view })));
    }

    /* Five sections now: the rate, then the chapter's four. The Jurisdictions
       pill is shared by all of them -- in the chapter "all 16" against "Latin
       America only" is THE comparison, and in "drivers" it also picks the
       pooled sample. sectionBar() still returns null for a single section, in
       which case the filter bar becomes the lead row. */
    const acrossSections = sectionBar(ACROSS_SECTIONS, ACROSS_LABELS,
                                      s.panel, pick("panel"));
    fill(across.slots.topControls,
      acrossSections,
      filterBar([
        filterCell("Jurisdictions",
                   pillGroup(Object.entries(K.BTAX_RATE_SCOPES)
                               .map(([value, label]) => ({ value, label })),
                             s.scope, pick("scope"))),
        s.panel === "drivers"
          ? filterCell("Profiles counted",
                       pillGroup(C.LAYERS.map((value) => ({ value, label: C.LAYER_LABELS[value] })),
                                 s.layer, pick("layer")))
          : null,
      ], { isLead: acrossSections === null }));

    /* The within view IS sectioned, and its flag row drives both sections. */
    fill(within.slots.topControls,
      /* Its OWN label vector: the two section lists do not share one, and
         using the across labels here renders the raw section ids. */
      sectionBar(WITHIN_SECTIONS, WITHIN_LABELS, s.section, pick("section")),
      /* One jurisdiction's table always shows its four sizes, so only the
         age filter applies here. */
      s.section === "profile"
        ? filterBar([filterCell("Firm age", pills(AGE_PILLS, s.age, pick("age")))])
        : null);

    fill(within.slots.plotControls, flagRow({
      /* The label is the CODE (US-CA); the title and hover overlay carry the
         full name. */
      items: K.BTAX_WITHIN_CODES.map((code) => ({
        value: code, code, label: code,
      })),
      active: s.code, onPick: pick("code"),
      flagMap: K.BTAX_FLAG_MAP,
    }));
    /* The flag row's visible caption is the code, but the accessible name and
       the hover should be the jurisdiction. Patch them after the row is built
       rather than complicating the shared helper for one module. */
    for (const btn of within.slots.plotControls.querySelectorAll(".labor-country-button")) {
      const code = btn.querySelector(".labor-country-label")?.textContent;
      const name = K.BTAX_CODE_TO_NAME[code];
      if (!name) continue;
      btn.title = name;
      const hover = btn.querySelector(".labor-country-hover");
      if (hover) hover.textContent = name;
    }
  }

  async function render(s) {
    renderControls(s);
    const isAcross = s.view === "across";
    across.el.hidden = !isAcross;
    within.el.hidden = isAcross;

    if (isAcross) {
      for (const sec of sectionsAcross) sec.show(sec.id === s.panel);
      if (s.panel !== "rate") return renderChapter(s);

      /* THE CHAPTER'S GENERAL RATE, not the August workbook's DF1 headline:
         the Word is the source of truth, and the two disagreed for Honduras,
         Ecuador, Brazil, Argentina and the U.S. states. See generalRates()
         in chapter.js. F.rateFigure, TXT.rateHeading and TXT.FOOTER.rate are
         no longer called. */
      const fig = C.generalRateFigure({ profileGrid }, s, labelOf);
      const general = C.generalRates({ profileGrid });
      draw(cellRate, fig, CT.rateHeading(s.scope, general, labelOf),
           CT.rateFooter(s.scope !== "lac", general, labelOf));
      /* The WHOLE CIT matrix stays downloadable here even though nothing
         renders it on this page. In Shiny it had to be set in an observe()
         rather than inside a renderUI for exactly that reason -- a download
         that waits on an output nothing runs is a button that never appears. */
      return { table: fig.table, tableAlt: T.citDownload(citMatrix) };
    }

    for (const sec of sectionsWithin) sec.show(sec.id === s.section);

    if (s.section === "profile") return renderWithinProfile(s);

    if (s.section === "schedule") {
      const fig = F.scheduleFigure(schedFrames, s);
      const rows = F.scheduleData(schedFrames, s.code);
      fill(schedHeading, chartHeading(
        ...Object.values(TXT.scheduleHeading(s.code, rows))));
      /* THE CANVAS COLLAPSES when there is no schedule -- twelve of sixteen.
         Hidden, not removed: the plotly div binds once and is only shown or
         hidden, and the heading above already says what is there instead. */
      schedCanvas.hidden = !fig;
      schedFooter.hidden = !fig;
      if (fig) {
        window.Plotly.react(schedPlot, fig.data, fig.layout, fig.config);
        fill(schedFooter, chartFooter(TXT.scheduleFooter(s.code, rows, fig.flat)));
      }
      return { table: rows };
    }

    /* Section 2: the CIT row then the jurisdiction's regimes. The two are NOT
       duplicates -- checked, not assumed: they come from different sheets
       (CIT vs Simplified Regime / Other Special Regimes) and none of the 104
       regime names appears anywhere in the CIT matrix text. */
    fill(rulesHost,
      T.citVerticalUi(citMatrix, s.code),
      T.regimesBlock(regimes, s.code));
    return { table: T.citDownload(citMatrix).filter((r) => r.Country
      === (K.BTAX_CODE_TO_NAME[s.code] ?? s.code)) };
  }

  /* ---- the chapter sections --------------------------------------------- */
  function draw(cell, fig, heading, footer) {
    fill(cell.heading, chartHeading(heading.title, heading.description));
    window.Plotly.react(cell.plot, fig.data, fig.layout, fig.config);
    fill(cell.footer, chartFooter(footer));
  }

  function fillBlock(b, heading, body, footer) {
    fill(b.heading, heading ? chartHeading(heading.title, heading.description) : null);
    fill(b.body, body);
    fill(b.footer, footer ? chartFooter(footer) : null);
  }

  const rateKey = (anySplit) => HT.heatLegend({
    label: "Statutory rate", ticks: [0, 10, 20, 30, 40, 50], max: C.RATE_MAX,
    split: anySplit,
  });

  /* ---- the pivot table ---------------------------------------------------- */
  /* Its layout and filters live here, not in the URL: a pivot is a way of
     reading the table, and a reader ticks a dozen boxes on the way to one.
     A filter redraws only the table, so an open dropdown stays open. */
  const pivotCfg = PV.pivotDefaults();
  const pivotParts = { key: h("div"), caption: h("div"), table: h("div") };
  let pivotCsv = null;

  function drawPivot(s) {
    const withUs = s.scope !== "lac";
    const values = PV.dimValues(profileGrid.toRows(), C.chapterCodes(moments, s.scope));
    const relayout = () => { tableUi.profileSort = null; store.render(); };
    fillBlock(profileBlock, CT.profileHeading(s.scope),
      [       PV.pivotControls(pivotCfg, values, { labelOf, nameOf, onLayout: relayout, onFilter: refreshPivot }),
       pivotParts.key,
       HT.hint("Drag the dimensions between Rows, Columns and Filter or summarise, and use the arrow on"
               + " each to choose which values to include. Click a column header to rank the rows,"
               + " a jurisdiction to open its own page; hover a cell for the detail."),
       pivotParts.caption, pivotParts.table],
      CT.profileFooter(withUs));
    refreshPivot();
    return { table: pivotCsv };
  }

  function refreshPivot() {
    const s = store.get();
    const grid = profileGrid.toRows();
    const values = PV.dimValues(grid, C.chapterCodes(moments, s.scope));
    const { table, caption, download, anySplit } = PV.pivotTable(grid, values, pivotCfg, {
      labelOf, nameOf, sort: tableUi.profileSort, onPick: openProfile,
      onSort: (key) => {
        const cur = tableUi.profileSort;
        tableUi.profileSort = key === null ? null
          : cur?.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" }
          : { key, dir: "desc" };
        refreshPivot();
      },
    });
    fill(pivotParts.key, rateKey(anySplit));
    fill(pivotParts.caption, h("p.bt-pv-caption", null, caption));
    fill(pivotParts.table, table);
    pivotCsv = download;
  }

  function renderChapter(s) {
    const withUs = s.scope !== "lac";
    const codes = C.chapterCodes(moments, s.scope);

    if (s.panel === "profile") return drawPivot(s);

    /* drivers */
    const fig = C.driversFigure({ r2 }, s);
    /* The chart sizes itself to its bar count: 4 dimensions in the basic
       layer, 14 once everything is counted. */
    cellDrivers.plot.style.height = `${fig.height}px`;
    draw(cellDrivers, fig, CT.driversHeading(s.layer, s.scope, r2.toRows()),
         CT.DRIVERS_FOOTER);
    bindDriversClick();
    fillBlock(matrixBlock, CT.matrixHeading(s.layer),
              [HT.hint("Click a column, or a bar in the chart above, to rank the jurisdictions"
                       + " by it; click a jurisdiction to open its own page."),
               HT.driversTable(sources.toRows(), codes, {
                 layer: s.layer, labelOf, nameOf,
                 sort: tableUi.matrixSort, onSort: sortWith("matrixSort"),
                 onPick: openProfile,
               })],
              CT.matrixFooter(withUs));
    return { table: C.driversDownload({ r2, sources }, s, codes, labelOf) };
  }

  /* Plotly attaches .on() to the div at its first draw, so the chart clicks
     are bound after it, once. */
  let driversBound = false;
  function bindDriversClick() {
    if (driversBound || typeof cellDrivers.plot.on !== "function") return;
    driversBound = true;
    /* A bar ranks the table below by that dimension; the jurisdiction bar,
       which has no column, puts the table back in the chapter's order. */
    cellDrivers.plot.on("plotly_click", (ev) => {
      const factor = ev?.points?.[0]?.y;
      if (!factor) return;
      tableUi.matrixSort = C.SOURCES.includes(factor) ? { key: factor, dir: "desc" } : null;
      store.render().then(() => {
        matrixBlock.el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function renderWithinProfile(s) {
    const withUs = s.code.startsWith("US-");
    const grid = profileGrid.toRows().filter((r) => r.code === s.code);
    const { table, anySplit } = HT.profileTable(grid, [s.code], {
      labelOf, nameOf, age: s.age,
      ariaLabel: `Statutory corporate income tax rate in ${nameOf(s.code)} by firm size and sector`,
    });
    const profileNote = CT.profileFooter(withUs);
    fillBlock(withinProfile, CT.withinProfileHeading(s.code, moments.toRows(), labelOf),
              [rateKey(anySplit && s.age === "both"),
               HT.hint("Hover a cell for the detail: the rate and how far it sits from the"
                       + " jurisdiction's general rate."),
               table],
              { note: profileNote.note });
    const fig = C.distFigure({ dist }, s, labelOf);
    draw(cellDist, fig, CT.DIST_HEADING, CT.distFooter(withUs));
    return { table: HT.profileDownload(grid, [s.code], labelOf, { age: s.age }) };
  }

  /* The whole 17 x 11 CIT matrix stays downloadable from the across drawer
     even though nothing renders it on that page any more -- that is the one
     thing the By-country vertical layout cannot give: a cross-country file.
     In Shiny it had to be set in an observe() rather than inside a renderUI
     for exactly this reason: a download that waits on an output nothing runs
     is a button that never appears. */
  const refreshAcross = wireDownloads(
    { csvButton: across.slots.downloadCsv, tableSlot: across.slots.downloadTable },
    () => ({
      csv: store.get().panel === "profile" ? pivotCsv : store.table(),
      xlsx: T.citDownload(citMatrix),
      names: { csv: `Business_Taxes_Data_${today()}.csv`,
               xlsx: `Business_Taxes_CIT_${today()}.xlsx`,
               sheet: "Corporate income tax",
               xlsxLabel: "Download regulation detail" },
    }));
  const refreshWithin = wireDownloads(
    { csvButton: within.slots.downloadCsv, tableSlot: within.slots.downloadTable },
    () => {
      const code = store.get().code;
      const name = K.BTAX_CODE_TO_NAME[code] ?? code;
      return {
        csv: store.table(),
        xlsx: T.citDownload(citMatrix).filter((r) => r.Country === name),
        names: { csv: `Business_Taxes_Data_${today()}.csv`,
                 xlsx: `Business_Taxes_CIT_${today()}.xlsx`,
                 sheet: code, xlsxLabel: "Download regulation detail" },
      };
    });
  store.subscribe(() => { refreshAcross(); refreshWithin(); });

  await store.render();
  refreshAcross();
  refreshWithin();
  return { store, el };
}
