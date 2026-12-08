// Five Word Fortune: the page logic. Plain ES module, no dependencies (docs/REVISIONS.md).
// One state attribute (main.fwf-app[data-state]), one reduced-motion reader, one way to end a run
// (finishRun), one function that makes the page behind a dialog inert (setModal).
import * as gen from "../generator/fwf-generator.js";
import { K, DURATION } from "./motion.js";
import { COPY, SITE } from "./copy.js";

const doc = document;
const root = doc.documentElement;
const $ = (sel, from = doc) => from.querySelector(sel);
const $$ = (sel, from = doc) => Array.from(from.querySelectorAll(sel));

const el = {
  page: $(".fwf-page"), header: $(".fwf-header"), title: $(".fwf-title"), row: $(".fwf-row"),
  menuButton: $(".fwf-menu-button"), menuLink: $(".fwf-menu-link"), app: $(".fwf-app"), status: $("#fwf-status"), grid: $(".fwf-grid"),
  paste: $("#fwf-paste"), skip: $(".fwf-skip"), message: $("#fwf-message"), manual: $(".fwf-manual"),
  manualField: $("#fwf-manual-field"), manualRead: $("#fwf-manual-read"), words: $(".fwf-five-words"),
  reading: $(".fwf-reading"), eyebrow: $('[data-field="eyebrow"]'), share: $(".fwf-share"),
  shareButton: $("#fwf-share"), shareCard: $(".fwf-share-card"), shareLabel: $(".fwf-share-card__label"), shareDraw: $(".fwf-share-card__draw"),
  shareField: $(".fwf-share__fallback"), paragraph: $('[data-field="paragraph"]'),
  items: $(".fwf-items"), extras: $('.fwf-band[data-band="extras"]'), pick: $('.fwf-band[data-band="pick"]'),
  signature: $('[data-field="signature"]'), archiveLink: $('[data-field="archive"]'), archive: $(".fwf-archive"), tip: $(".fwf-tip-link"), readout: $(".fwf-readout"), beat: $(".fwf-beat"),
  pageFooter: $(".fwf-page-footer"), toggles: $$(".fwf-motion-toggle"), menu: $(".fwf-menu"),
  menuClose: $(".fwf-menu-close"), modeInputs: $$(".fwf-mode__input"), intro: $(".fwf-intro"), introOk: $("#fwf-intro-ok")
};

// ---------------------------------------------------------------- storage (R-52: five keys, nothing else)
const KEY = { introCount: "fwf-intro-dismissals", introDay: "fwf-intro-last-day", motion: "fwf-reduce-motion", mode: "fwf-mode", readings: "fwf-readings" };
const memory = new Map();          // holds a choice for the visit when the browser refuses storage
const store = {
  get(key) {
    if (memory.has(key)) return memory.get(key);
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  },
  set(key, value) {
    try { window.localStorage.setItem(key, value); memory.delete(key); } catch (e) { memory.set(key, value); }
  },
  remove(key) {
    memory.delete(key);
    try { window.localStorage.removeItem(key); } catch (e) { memory.set(key, null); }
  }
};

// ---------------------------------------------------------------- small helpers
const pad2 = (n) => String(n).padStart(2, "0");
const localISO = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
const sleep = (ms) => new Promise((done) => window.setTimeout(done, ms));
function setStatus(text) { el.status.textContent = text || ""; }
function make(tag, className, attrs) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (attrs) for (const name of Object.keys(attrs)) node.setAttribute(name, attrs[name]);
  return node;
}

// Fonts are lazy: ask for every face the run uses, so nothing swaps mid-run and the five words are measured in their own face.
const FACES = ['300 24px "Chakra Petch"', '400 11px "Chakra Petch"', '600 11px "Chakra Petch"', '300 18px "Cormorant Garamond"', '600 24px "Cormorant Garamond"',
  '160 16px "Readex Pro"', '400 10px "JetBrains Mono"', "400 28px Saira"];
const fontsLoaded = (doc.fonts && doc.fonts.load)
  ? Promise.race([Promise.all(FACES.map((face) => doc.fonts.load(face).catch(() => null))), sleep(3000)])
  : Promise.resolve();

// Below 402px the column scales as a whole.
function syncScale() {
  const width = root.clientWidth;
  if (width > 0 && width < 402) el.page.style.setProperty("--_scale", String(width / 402));
  else el.page.style.removeProperty("--_scale");
}
window.addEventListener("resize", syncScale);
syncScale();

// ---------------------------------------------------------------- focus rings follow the last input
// Focus is moved by script at several points (intro, paste button, reading heading). Browsers treat focus set on
// load as keyboard focus and carry that along the chain, so pointer and touch users saw rings. The page records the
// last kind of input; fwf.css draws rings only for "keyboard". Until the first input there is no ring.
function setInput(kind) { if (root.dataset.input !== kind) root.dataset.input = kind; }
setInput("pointer");
doc.addEventListener("keydown", (event) => { if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) setInput("keyboard"); }, true);
for (const type of ["pointerdown", "mousedown", "touchstart"]) doc.addEventListener(type, () => setInput("pointer"), { capture: true, passive: true });

// ---------------------------------------------------------------- reduced motion (R-13): the one reader
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
function reducedMotion() {
  const saved = store.get(KEY.motion);
  if (saved === "on") return true;
  if (saved === "off") return false;
  return motionQuery.matches;
}
function syncMotion() {
  const on = reducedMotion();
  root.dataset.motion = on ? "reduced" : "full";
  for (const toggle of el.toggles) {
    toggle.setAttribute("aria-checked", on ? "true" : "false");   // a switch (B-62): the label stays, the thumb shows the state
  }
}
function motionChanged() {
  syncMotion();
  if (isRunning()) skipToEnd();
}
motionQuery.addEventListener("change", () => { const saved = store.get(KEY.motion); if (saved !== "on" && saved !== "off") motionChanged(); });
for (const toggle of el.toggles) {
  toggle.addEventListener("click", () => { store.set(KEY.motion, reducedMotion() ? "off" : "on"); motionChanged(); });
}

// ---------------------------------------------------------------- color mode (R-40, B-48)
// Dark until the visitor chooses. "os" is saved like the other two choices, and only then does the page follow the OS.
const modeQuery = window.matchMedia("(prefers-color-scheme: light)");
function savedMode() {
  const saved = store.get(KEY.mode);
  if (saved === "light" || saved === "dark" || saved === "os") return saved;
  if (saved !== null && saved !== undefined) store.remove(KEY.mode);      // anything else is dropped, and the page is dark
  return "dark";
}
function syncMode() {
  const saved = savedMode();
  root.dataset.mode = saved === "os" ? (modeQuery.matches ? "light" : "dark") : saved;
  for (const input of el.modeInputs) input.checked = input.value === saved;
}
modeQuery.addEventListener("change", () => { if (savedMode() === "os") syncMode(); });
for (const input of el.modeInputs) {
  input.addEventListener("change", () => {
    if (!input.checked) return;
    store.set(KEY.mode, input.value);
    syncMode();
  });
}

// ---------------------------------------------------------------- dialogs: the one writer of `inert`
let modal = null;
function setModal(name) { modal = name; syncBehind(); }
// Header, main and the pinned footer are inert (and aria-hidden, for readers that predate inert) while a dialog is
// open. The pinned footer is also out of reach once it has faded away under the menu button.
function syncBehind() {
  const gone = el.pageFooter.dataset.gone === "true";
  for (const part of [el.header, el.app, el.pageFooter]) {
    const off = !!modal || (part === el.pageFooter && gone);
    part.inert = off;
    if (off) part.setAttribute("aria-hidden", "true"); else part.removeAttribute("aria-hidden");
  }
}
function trapTab(event, container) {
  const stops = $$('button, a[href], input, summary, textarea', container).filter((node) =>
    !node.disabled && !node.closest("[hidden]") && node.getClientRects().length && (node.type !== "radio" || node.checked));
  if (!stops.length) return;
  const first = stops[0], last = stops[stops.length - 1];
  if (!container.contains(doc.activeElement)) { event.preventDefault(); first.focus(); return; }
  if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus(); }
}

// Intro: shown until it has been dismissed on two different days (the preview's keys and logic).
const introCount = () => Number(store.get(KEY.introCount)) || 0;
const introDay = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
function showIntro() { el.intro.hidden = false; setModal("intro"); el.introOk.focus(); }
function dismissIntro() {
  el.intro.hidden = true; setModal(null); el.paste.focus();
  if (store.get(KEY.introDay) === introDay()) return;
  store.set(KEY.introDay, introDay()); store.set(KEY.introCount, String(introCount() + 1));
}
el.introOk.addEventListener("click", dismissIntro);


// Menu
let menuTimer = 0;
let menuOpener = el.menuButton;                                   // the Menu button, or the footer's menu link before a reading
function setMenu(state) {
  el.menu.dataset.state = state; el.menu.inert = state === "closed"; el.page.dataset.menu = state;
  syncFlow();
  for (const opener of [el.menuButton, el.menuLink]) opener.setAttribute("aria-expanded", state === "open" ? "true" : "false");
}
function openMenu(event) {
  if (isRunning() || busy) return;                                // busy: a paste is waiting for the bank, so a run is about to start (audit m1)
  menuOpener = event && event.currentTarget === el.menuLink ? el.menuLink : el.menuButton;
  window.clearTimeout(menuTimer);
  setMenu("open"); setModal("menu"); el.menuClose.focus();
}
function closeMenu() {
  if (el.menu.dataset.state !== "open") return;
  window.clearTimeout(menuTimer);
  const ms = reducedMotion() ? 0 : K.MENU_CLOSE;
  setMenu(ms ? "closing" : "closed"); setModal(null);
  (menuOpener === el.menuLink && el.pageFooter.dataset.gone !== "true" ? el.menuLink : el.menuButton).focus();
  if (ms) menuTimer = window.setTimeout(() => setMenu("closed"), ms);
}
el.menuButton.addEventListener("click", openMenu);
el.menuLink.addEventListener("click", openMenu);
el.menuClose.addEventListener("click", closeMenu);
// Keys for whichever dialog is open, heard on the document so they work even if focus has slipped out.
doc.addEventListener("keydown", (event) => {
  const dialog = !el.intro.hidden ? el.intro : el.menu.dataset.state === "open" ? el.menu : el.archive.dataset.state === "open" ? el.archive : null;
  if (!dialog) return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (dialog === el.intro) dismissIntro(); else if (dialog === el.menu) closeMenu(); else if (el.archive.dataset.view === "day") archiveList(); else closeArchive();
  }
  else if (event.key === "Tab") trapTab(event, dialog);
});
// ---------------------------------------------------------------- the archive (Dec 8 rulings, B-66)
// Every saved fortune, newest first. Today leads under its own label; the rest sit under one "previous" label. The
// headline counts the earlier days; the streak counts back from today through consecutive saved dates. A row opens that
// day's saved reading in the same panel, drawn once with no typing; "archive" goes back to the list.
const arc = {
  title: $(".fwf-archive__title", el.archive), streak: $(".fwf-archive__streak", el.archive), days: $(".fwf-archive__days", el.archive),
  day: $(".fwf-archive__day", el.archive), back: $(".fwf-archive__back", el.archive), close: $(".fwf-archive__close", el.archive),
  scroll: $(".fwf-archive__scroll", el.archive), timer: 0, opened: null, listTop: 0
};
const dayName = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
function isoDate(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function savedFortunes() {
  const value = readStore();
  if (!value) return [];
  return Object.keys(value.days).map((key) => value.days[key].byRows[value.days[key].first])
    .sort((x, y) => (x.dateISO < y.dateISO ? 1 : x.dateISO > y.dateISO ? -1 : 0));
}
function streakOf(list, today) {
  const dates = new Set(list.map((r) => r.dateISO));
  let n = 0; const d = isoDate(today);
  while (dates.has(d.toISOString().slice(0, 10))) { n++; d.setUTCDate(d.getUTCDate() - 1); }
  return n;
}
function solvedOn(r) { return (r.kind === "failed" ? "X" : String(r.rows.length)) + "/6"; }
function archiveRow(r) {
  const date = dayName.format(isoDate(r.dateISO)), score = solvedOn(r);
  const row = make("button", "fwf-archive__row", { type: "button", "aria-label": COPY.archive.open.replace("{date}", date + ", " + score) });
  row.append(date + ": ");
  const s = make("span", "fwf-archive__score"); s.textContent = score; row.append(s);
  row.addEventListener("click", () => openArchivedDay(r, row));
  return row;
}
function renderArchive() {
  const list = savedFortunes(), today = localISO(new Date());
  const now = list.find((r) => r.dateISO === today), before = list.filter((r) => r.dateISO !== today);
  arc.title.textContent = before.length === 1 ? COPY.archive.titleOne : COPY.archive.titleMany.replace("{n}", String(before.length));
  arc.streak.textContent = COPY.archive.streak.replace("{n}", String(streakOf(list, today)));
  const nodes = [];
  const label = (text) => { const h = make("h3", "fwf-eyebrow"); h.textContent = text; return h; };
  if (now) nodes.push(label(COPY.archive.today), archiveRow(now));
  nodes.push(label(COPY.archive.previous));
  if (before.length) for (const r of before) nodes.push(archiveRow(r));
  else { const p = make("p", "fwf-archive__empty"); p.textContent = COPY.archive.empty; nodes.push(p); }
  arc.days.replaceChildren(...nodes);
}
// A saved reading drawn once, the way the reading looks when its typing is done.
function renderArchivedDay(r) {
  const box = arc.day;
  const add = (parent, tag, cls, text) => { const n = parent.appendChild(make(tag, cls || undefined)); if (text !== undefined) n.textContent = text; return n; };
  box.replaceChildren();
  add(box, "span", "fwf-archive__stamp", r.eyebrow);
  if (r.kind === "failed") { add(box, "p", "", r.text); return; }
  add(box, "h2", "fwf-archive__words", r.words.join(SEP));
  add(box, "p", "", r.paragraph);
  const ul = add(box, "ul", "fwf-items");
  r.items.forEach((it, i) => {
    const li = add(ul, "li", "fwf-item");
    add(li, "h3", "fwf-eyebrow", it.label);
    add(li, "strong", "", it.handle + ":");
    li.append(" " + it.text);
    if (i === r.items.length - 1 && r.reflection) { li.append(" "); add(li, "span", "fwf-item__time", "(" + r.reflection.display + " · " + r.reflection.minutes + " min)"); }
  });
  const band = add(box, "div", "fwf-band");
  band.dataset.band = "extras"; band.dataset.typed = "true"; band.dataset.last = "true";
  add(band, "h3", "fwf-eyebrow", COPY.reading.lucky).dataset.size = "xl";
  const lucky = add(band, "p", "", r.lucky.join(", "));
  if (r.lucky_bonus !== null && r.lucky_bonus !== undefined) {
    lucky.append(" "); add(lucky, "span", "fwf-sr-only", COPY.reading.luckyBonus + " ");
    add(lucky, "span", "fwf-band__bonus", String(r.lucky_bonus));
  }
  if (r.born) {
    add(band, "h3", "fwf-eyebrow", COPY.reading.born).dataset.size = "xl";
    add(band, "p", "", r.born.line.startsWith(r.born.name) ? r.born.line : r.born.name + ". " + r.born.line);
  }
}
function openArchivedDay(r, row) {
  if (r.dateISO === localISO(new Date())) { closeArchive(); window.scrollTo(0, 0); return; }   // today is the page itself
  arc.listTop = arc.scroll.scrollTop; arc.opened = row;
  renderArchivedDay(r);
  el.archive.dataset.view = "day"; arc.scroll.scrollTop = 0; arc.back.focus();
}
function archiveList() {
  el.archive.dataset.view = "list"; arc.day.replaceChildren(); arc.scroll.scrollTop = arc.listTop;
  (arc.opened && arc.opened.isConnected ? arc.opened : arc.close).focus();
}
function setArchive(state) {
  el.archive.dataset.state = state; el.archive.inert = state !== "open";
  el.archiveLink.setAttribute("aria-expanded", state === "open" ? "true" : "false");
  syncFlow();
}
function openArchive() {
  if (isRunning() || el.archive.dataset.state === "open") return;
  window.clearTimeout(arc.timer);
  renderArchive(); el.archive.dataset.view = "list"; arc.scroll.scrollTop = 0; arc.opened = null;
  setArchive("open"); setModal("archive"); arc.close.focus();
}
function closeArchive() {
  if (el.archive.dataset.state !== "open") return;
  window.clearTimeout(arc.timer);
  const ms = reducedMotion() ? 0 : DURATION.archive;
  const done = () => { setArchive("closed"); el.archive.dataset.view = "list"; arc.day.replaceChildren(); };
  setArchive(ms ? "closing" : "closed"); setModal(null);
  el.archiveLink.focus({ preventScroll: true });
  if (ms) arc.timer = window.setTimeout(done, ms); else done();
}
el.archiveLink.addEventListener("click", openArchive);
arc.close.addEventListener("click", closeArchive);
arc.back.addEventListener("click", archiveList);

// Accordions: one open per level.
for (const header of $$(".fwf-accordion__header", el.menu)) {
  header.addEventListener("click", () => {
    const section = header.closest(".fwf-accordion");
    const open = header.getAttribute("aria-expanded") !== "true";
    for (const other of $$('.fwf-accordion[data-level="' + section.dataset.level + '"]', el.menu)) setAccordion(other, other === section && open);
  });
}
function setAccordion(section, open) {
  const header = $(".fwf-accordion__header", section);
  section.dataset.open = open ? "true" : "false";
  header.setAttribute("aria-expanded", open ? "true" : "false");
  doc.getElementById(header.getAttribute("aria-controls")).hidden = !open;
}

// ---------------------------------------------------------------- the grid, the row of 30, the title
const GEO = { S: 45, G: 15, P: 33.75, ROW_S: 354 * 3 / 119 };
const KIND = { X: "absent", Y: "present", G: "correct" };
function frame(className) {
  const node = make("div", className + " fwf-frame", { "data-kind": "none" });
  node.append(make("div", "fwf-frame__line"), make("div", "fwf-frame__fill"));
  return node;
}
const squares = [];
for (let r = 0; r < 6; r++) for (let col = 0; col < 5; col++) {
  const node = frame("fwf-grid-square");
  node.dataset.locked = "false";
  node.style.left = (GEO.P + col * (GEO.S + GEO.G)) + "px";
  node.style.top = (GEO.P + r * (GEO.S + GEO.G)) + "px";
  el.grid.appendChild(node);
  squares.push({ r, col, node, color: "absent", final: "empty", period: 0, next: 0 });
}
const rowNodes = [];
for (let i = 0; i < 30; i++) {
  const node = frame("fwf-row-square");
  node.style.left = (i * GEO.ROW_S * 4 / 3) + "px";
  el.row.appendChild(node);
  rowNodes.push(node);
}
let titleWidth = 223.6;
fontsLoaded.then(() => {
  const box = el.page.getBoundingClientRect().width / 402 || 1;
  let width = 0;
  for (const letter of $$(".fwf-title__letter", el.title)) width += letter.getBoundingClientRect().width;
  if (width > 0) { titleWidth = width / box; syncPage(); }
});

// ---------------------------------------------------------------- run state
const START_STATES = ["idle", "refused", "manual"];
const END_STATES = ["reading", "failed"];
const run = {
  reading: null, endStatus: "", finished: false, menu: false, cells: null, row: new Array(30).fill(null), queue: [], locked: 0,
  code: 0, shown: null, lines: 1, offsets: [0, 0], fields: [], total: 0, typed: 0, extrasAt: -1, pickAt: -1,
  timers: { tick: 0, exit: 0, step: 0, read: 0, type: 0, menu: 0, skip: 0 }, beat: false, beatTimers: []
};
const state = () => el.app.dataset.state;
const isRunning = () => !!run.reading && !run.finished;
const isTyping = () => isRunning() && END_STATES.includes(state());
function clearTimers() {
  const t = run.timers;
  window.clearInterval(t.tick); window.clearInterval(t.step); window.clearInterval(t.type);
  window.clearTimeout(t.exit); window.clearTimeout(t.read); window.clearTimeout(t.menu); window.clearTimeout(t.skip);
  for (const name of Object.keys(t)) t[name] = 0;
  endBeatLook();
}
function setState(next) { el.app.dataset.state = next; syncPage(); }

// Which box scrolls. With a reading on screen and the menu closed, the page is as tall as the reading and the window
// scrolls (fwf.css, "Document flow"), so a full-page capture holds the whole reading. Otherwise the page is one screen
// tall and the reading scrolls inside it, which is what the run and the menu are laid out on. The scroll offset is
// carried across, so opening or closing the menu does not move the text.
function syncFlow() {
  const want = END_STATES.includes(state()) && el.menu.dataset.state !== "open" && el.menu.dataset.state !== "closing"
    && el.archive.dataset.state === "closed";
  if (want === (el.page.dataset.flow === "document")) return;
  const scale = Number(getComputedStyle(el.page).getPropertyValue("--_scale")) || 1;
  if (want) {
    const y = el.reading.scrollTop;
    el.page.dataset.flow = "document"; el.reading.scrollTop = 0; window.scrollTo(0, y * scale);
  } else {
    const y = window.scrollY;
    delete el.page.dataset.flow; window.scrollTo(0, 0); el.reading.scrollTop = y / scale;
  }
}

// Everything outside <main> that follows the run state is written here and nowhere else.
function syncPage() {
  const now = state();
  el.page.dataset.run = START_STATES.includes(now) ? "false" : "true";
  el.header.dataset.bar = run.menu ? "formed" : END_STATES.includes(now) ? "slid" : "rest";
  el.pageFooter.dataset.gone = run.menu ? "true" : "false";
  syncBehind(); syncFlow();
  el.readout.dataset.on = (now === "analyzing" || now === "filled") && !run.beat ? "true" : "false";
  el.beat.dataset.on = run.beat && now === "filled" ? "true" : "false";
  // With the menu button formed, the letters tighten so the gap to the button equals the word gap.
  if (run.menu) el.title.style.setProperty("--_title-pad", ((337 - titleWidth) / 15 + 7).toFixed(2) + "px");
  else el.title.style.removeProperty("--_title-pad");
}
function instant() {
  el.page.dataset.instant = "true";
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => { delete el.page.dataset.instant; }));
}

function roll() {
  const r = Math.random() * 10;
  return r < 5 ? "absent" : r < 8 ? "correct" : "present";
}
function setKind(node, kind, locked) {
  if (node.dataset.kind !== kind) node.dataset.kind = kind;
  if (locked !== undefined) { const v = locked ? "true" : "false"; if (node.dataset.locked !== v) node.dataset.locked = v; }
}
function renderSquares() {
  const settled = run.cells !== null;
  squares.forEach((q, i) => {
    const lockedRow = !settled && q.r < run.locked;
    const kind = settled ? (run.cells[i] || "none") : lockedRow ? q.final : q.color;
    setKind(q.node, kind, (settled || lockedRow) && kind !== "empty" && kind !== "none");
  });
  rowNodes.forEach((node, i) => setKind(node, run.row[i] || "none"));
}
function renderReadout() {
  const lines = run.reading.analysis.slice(Math.max(0, run.code - K.READOUT_LINES), run.code);
  const nodes = lines.map((text) => { const line = make("div", "fwf-readout__line"); line.textContent = text; return line; });
  el.readout.replaceChildren(...nodes);
}

// ---------------------------------------------------------------- the five words (R-21)
const cursor = make("span", "fwf-cursor", { "aria-hidden": "true" });
cursor.textContent = "M";
const SEP = " · ";
// run.offsets: each line's left edge in its final, centered place, so the deciphering words grow from there without the
// line re-centering as letters arrive (one line too since B-57 centers it, as the share card does).
function measureWords(words) {
  run.lines = 1; run.offsets = [0, 0];
  el.words.style.removeProperty("font-size");
  if (!words || !words.length) return;
  const probe = make("span", "fwf-five-words__line fwf-five-words__measure");
  el.words.appendChild(probe);
  const box = el.words.getBoundingClientRect().width;
  const unit = box / 354 || 1;                                   // 1 unless the column is scaled
  const width = (text) => { probe.textContent = text; return probe.getBoundingClientRect().width; };
  const whole = width(words.join(SEP));
  run.offsets = [Math.max(0, (box - whole) / 2 / unit), 0];
  if (whole > box + 0.01) {
    run.lines = 2;
    const lines = [words.slice(0, 3), words.slice(3)].map((line) => line.join(SEP));
    // Only when the reader has enlarged the text can a split line still be wider than the column. Then the heading
    // takes the largest size at which both lines fit, so nothing is clipped. At the default size this never runs.
    const widest = Math.max(...lines.map(width));
    if (widest > box + 0.01) el.words.style.fontSize = (parseFloat(window.getComputedStyle(el.words).fontSize) * box / widest * 0.99).toFixed(2) + "px";
    run.offsets = lines.map((line) => Math.max(0, (box - width(line)) / 2 / unit));
  }
  probe.remove();
  el.words.dataset.lines = String(run.lines);
}
// parts: the words that have started showing (the last may be half deciphered). settled: final layout, no cursor.
function renderWords(parts, settled) {
  const groups = run.lines === 2 ? [parts.slice(0, 3), parts.slice(3)] : [parts];
  const nodes = [];
  groups.forEach((group, i) => {
    if (i > 0 && !group.length) return;
    const line = make("span", "fwf-five-words__line");
    line.textContent = group.join(SEP);
    if (!settled) line.style.marginLeft = run.offsets[i] + "px";
    nodes.push(line);
  });
  if (!settled && run.shown !== null) nodes[nodes.length - 1].appendChild(cursor);
  el.words.replaceChildren(...nodes);
}
// The words as they read at time e into the analysis: each deciphers left to right, its unsolved letters flickering,
// then a beat before the next. null before the first word starts.
function wordsAt(e) {
  const words = run.reading.words || [];
  if (!words.length) return null;
  const total = K.GROW + K.AFTER, start = total / 3;
  const letters = words.join("").length;
  const u = (total - start - K.WORD_BEAT * (words.length - 1)) / letters;
  let t = e - start;
  if (t < 0) return null;
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], d = w.length * u;
    if (t < d) {
      const n = Math.floor(t / u);
      let tail = "";
      for (let j = n; j < w.length; j++) tail += String.fromCharCode(97 + Math.floor(Math.random() * 26));
      out.push(w.slice(0, n) + tail);
      return out;
    }
    out.push(w); t -= d;
    if (i < words.length - 1) { if (t < K.WORD_BEAT) return out; t -= K.WORD_BEAT; }
  }
  return out;
}

// ---------------------------------------------------------------- the reading (R-20 to R-27)
function typedText(parent, text) {
  const node = doc.createTextNode("");
  parent.appendChild(node);
  run.fields.push({ node, text });
  return node;
}
function buildReading(reading) {
  run.fields = []; run.extrasAt = -1; run.pickAt = -1;
  const count = () => run.fields.reduce((n, f) => n + f.text.length, 0);
  el.eyebrow.textContent = reading.eyebrow;
  el.paragraph.textContent = ""; el.items.textContent = ""; el.extras.textContent = ""; el.signature.textContent = ""; el.archiveLink.textContent = "";
  if (reading.kind === "failed") {
    // Failed game (D-29): the puzzle line, the generator's message, the signature. Nothing else is in the DOM.
    el.share.remove(); el.items.remove(); el.extras.remove(); el.pick.remove(); if (el.tip) el.tip.remove();
    el.words.remove();
    typedText(el.paragraph, reading.text);
    typedText(el.archiveLink, COPY.reading.archive); typedText(el.signature, COPY.reading.signature);
    run.total = count();
    return;
  }
  typedText(el.paragraph, reading.paragraph);
  reading.items.forEach((item, i) => {
    const last = i === reading.items.length - 1;
    const li = make("li", "fwf-item");
    typedText(li.appendChild(make("h3", "fwf-eyebrow")), item.label);
    typedText(li.appendChild(make("strong")), item.handle + ":");
    typedText(li, " " + item.text + (last ? " " : ""));
    if (last && reading.reflection) {
      typedText(li.appendChild(make("span", "fwf-item__time")), "(" + reading.reflection.display + " · " + reading.reflection.minutes + " min)");
      const button = make("button", "fwf-link", { type: "button" });
      button.addEventListener("click", downloadReminder);
      li.appendChild(make("span", "fwf-item__actions")).appendChild(button);
      typedText(button, COPY.reading.remind);
    }
    el.items.appendChild(li);
  });
  run.extrasAt = count();
  typedText(el.extras.appendChild(make("h3", "fwf-eyebrow", { "data-size": "xl" })), COPY.reading.lucky);
  // The five, then the bonus set apart by a gap (Dec 7 ruling 4, B-53). A screen reader hears "... 33 and the bonus
  // number 19" from the visually hidden words; the real space after the five keeps the two apart in copied text, and
  // the visible gap is that space plus the bonus's margin.
  const lucky = el.extras.appendChild(make("p"));
  typedText(lucky, reading.lucky.join(", "));
  if (reading.lucky_bonus !== null) {
    lucky.appendChild(doc.createTextNode(" "));
    lucky.appendChild(make("span", "fwf-sr-only")).textContent = COPY.reading.luckyBonus + " ";
    typedText(lucky.appendChild(make("span", "fwf-band__bonus")), String(reading.lucky_bonus));
  }
  if (reading.born) {
    typedText(el.extras.appendChild(make("h3", "fwf-eyebrow", { "data-size": "xl" })), COPY.reading.born);
    // A line that already opens with the name is shown alone (ruling A-03).
    typedText(el.extras.appendChild(make("p")), reading.born.line.startsWith(reading.born.name) ? reading.born.line : reading.born.name + ". " + reading.born.line);
  }
  if (reading.pick) {
    const summary = $("summary", el.pick);
    summary.textContent = "";
    run.pickAt = count();
    typedText(summary, COPY.reading.pick);
    $("details p", el.pick).textContent = reading.pick.title + ", " + reading.pick.creator + ". " + reading.pick.line;
  } else {
    el.pick.remove();
    el.extras.dataset.last = "true";
  }
  typedText(el.archiveLink, COPY.reading.archive); typedText(el.signature, COPY.reading.signature);
  if (el.tip) {
    const label = el.tip.firstChild;                              // the text node before the visually hidden note
    run.fields.push({ node: label, text: label.data });
    label.data = "";
  }
  run.total = count();
}
function renderTyped(n) {
  run.typed = n;
  let left = n, current = null;
  for (const field of run.fields) {
    const k = Math.max(0, Math.min(field.text.length, left));
    if (field.node.data.length !== k) field.node.data = field.text.slice(0, k);
    if (current === null && left < field.text.length) current = field;
    left -= field.text.length;
  }
  if (current && !run.finished) { if (cursor.previousSibling !== current.node || cursor.parentNode !== current.node.parentNode) current.node.after(cursor); }
  else if (cursor.parentNode && cursor.parentNode !== el.words && !el.words.contains(cursor)) cursor.remove();
  if (run.extrasAt >= 0) el.extras.dataset.typed = n > run.extrasAt ? "true" : "false";
  if (run.pickAt >= 0) el.pick.dataset.typed = n > run.pickAt ? "true" : "false";
}

// ---------------------------------------------------------------- the analysis beats (Dec 8 rulings, B-65)
// After the grid locks to the paste, each measurement lights the squares it reads and dims the rest, with a count and
// one line in the panel where the readout was: the solve row, yellows then greens, incorrect letters against unused
// spaces, stalled rows, then up to two patterns the grid shows. The five words are already on screen and the beats
// end on them as they move into the share card. Reduced motion and a restored reading never show the beats; a skip
// ends them with everything else (clearTimers clears their look).
const beatNodes = { label: $(".fwf-beat__label", el.beat), count: $(".fwf-beat__count", el.beat), caption: $(".fwf-beat__caption", el.beat) };
function beatAt(ms, fn) { run.beatTimers.push(window.setTimeout(fn, ms)); }
function cellNode(r, c) { return squares[r * 5 + c].node; }
function beatLight(list) { for (const [r, c] of list) cellNode(r, c).dataset.lit = "true"; }
function beatPulse(list) {
  for (const [r, c] of list) { const n = cellNode(r, c); delete n.dataset.pulse; void n.offsetWidth; n.dataset.pulse = "true"; }
}
function beatClear() {
  for (const q of squares) { delete q.node.dataset.lit; delete q.node.dataset.pulse; delete q.node.dataset.ring; }
}
function endBeatLook() {
  for (const id of run.beatTimers) window.clearTimeout(id);
  run.beatTimers = [];
  if (!run.beat && !el.grid.dataset.beat) return;
  run.beat = false; beatClear(); delete el.grid.dataset.beat; el.beat.dataset.on = "false";
}
function beatSay(label, caption, counts) {
  beatNodes.label.textContent = label;
  beatNodes.caption.textContent = caption;
  beatNodes.count.replaceChildren(...(counts || []).map((c, i) => {
    const n = make("span", "fwf-beat__n", { "data-tone": c.tone || "max", "data-k": String(i) });
    n.textContent = String(c.n);
    const unit = make("span", "fwf-beat__unit"); unit.textContent = c.unit;
    const box = make("span"); box.append(n, unit); return box;
  }));
}
function beatBump(k, n) { const node = beatNodes.count.querySelector('[data-k="' + k + '"]'); if (node) node.textContent = String(n); }
// What the beats read from the grid. rows are the pasted rows, "X" gray, "Y" yellow, "G" green.
function gridMeasure(rows) {
  const solved = rows[rows.length - 1] === "GGGGG";
  const before = solved ? rows.slice(0, -1) : rows;
  const greens = rows.map((r) => r.split("").filter((k) => k === "G").length);
  const ylw = [], grn = [], misses = [], unused = [], stalled = [];
  before.forEach((r, i) => r.split("").forEach((k, c) => { if (k === "Y") ylw.push([i, c]); if (k === "G") grn.push([i, c]); }));
  rows.forEach((r, i) => r.split("").forEach((k, c) => { if (k === "X") misses.push([i, c]); }));
  for (let i = rows.length; i < 6; i++) for (let c = 0; c < 5; c++) unused.push([i, c]);
  const last = solved ? rows.length - 1 : rows.length;
  for (let j = 1; j < last; j++) if (greens[j] === greens[j - 1]) stalled.push(j);
  const blank = rows.filter((r) => r === "XXXXX").length;
  return { solved, solve: rows.length, greens, yellow: ylw, green: grn, misses, unused, stalled, blank };
}
function solveLine(m) {
  if (!m.solved) return "Not solved in six. The long game.";
  return ["First try. Rare air.", "Solved in 2. Sharp.", "Solved in 3. Steady hands.", "Solved in 4. Right on par.",
    "Solved in 5. You worked for it.", "Solved in 6. A close finish."][m.solve - 1];
}
function balanceLine(y, g) {
  if (!y && !g) return "No colors before the solve. Straight in.";
  const share = g / (y + g);
  return share > 0.6 ? "Mostly green. You lean on what you know." : share < 0.4 ? "Mostly yellow. You follow fresh leads." : "An even mix of hunches and sure things.";
}
function missLine(m) {
  const a = m.misses.length, u = m.unused.length;
  if (!u) return "Every space used.";
  if (m.blank >= 2) return "Nothing, nothing, then all at once.";
  return u > a ? "More room left than letters missed." : a > u ? "You spent your guesses to find it." : "An even trade.";
}
// Patterns: each found from the colors alone, each lighting its own squares in its own way. At most two, in this order.
function gridPatterns(rows, m) {
  const out = [], g = m.greens, kinds = rows.map((r) => r.split(""));
  const pre = m.solved ? rows.length - 1 : rows.length;
  const yel = kinds.map((r) => r.filter((k) => k === "Y").length);
  const open = []; for (let i = 0; i < pre; i++) if (g[i] === 4) open.push(i);
  if (open.length >= 2) out.push({ id: "open", label: "One open", n: open.length, unit: "rows one off",
    caption: "Four green and one open, " + open.length + " rows running. Every option sounded right.",
    greens: open.flatMap((i) => kinds[i].map((k, c) => (k === "G" ? [i, c] : null)).filter(Boolean)),
    rings: open.map((i) => [i, kinds[i].findIndex((k) => k !== "G")]) });
  const ana = kinds.findIndex((r, i) => yel[i] >= 4 && g[i] === 0);
  if (ana >= 0) out.push({ id: "anagram", label: "All letters, wrong spots", n: yel[ana], unit: "yellows in one row",
    caption: "Every letter found, every one in the wrong spot. Then you set them right.",
    squares: kinds[ana].map((k, c) => (k === "Y" ? [ana, c] : null)).filter(Boolean) });
  const pairs = []; for (let i = 0; i < pre - 1; i++) for (let c = 0; c < 5; c++) if (kinds[i][c] === "Y" && kinds[i + 1][c] === "Y") pairs.push([[i, c], [i + 1, c]]);
  if (pairs.length) out.push({ id: "same", label: "Same spot", n: pairs.length, unit: pairs.length === 1 ? "repeat" : "repeats", pairs,
    caption: pairs.length === 1 ? "Yellow in the same spot, two rows running. A detail missed twice." : "Yellow in the same spot, two rows running, " + pairs.length + " times. Details missed twice." });
  let k = 0; while (k < rows.length && g[k] === 0) k++;
  if (m.solved && k >= 2 && m.solve - k <= 2) out.push({ id: "comeback", label: "Nothing, then all at once", n: k, unit: "rows of nothing",
    caption: k + " rows with no green" + ", then solved in " + (m.solve - k) + ". A strong finish.", slow: k, fast: m.solve - k });
  if (g[0] >= 3 && (m.solve >= 5 || !m.solved)) out.push({ id: "faded", label: "Good start, slow finish", n: g[0], unit: "green on guess one",
    caption: g[0] + " green on the first guess, then " + (m.solved ? m.solve - 1 : "six") + " rows to close it out." });
  if (m.solved && rows.length >= 4 && g.every((x, i) => i === 0 || x > g[i - 1])) out.push({ id: "ladder", label: "Steady climb", n: rows.length, unit: "rows, all climbing",
    caption: "More green every row. A steady climb to the top." });
  return out.slice(0, 2);
}
// Squares counted one at a time, never longer than BEAT_COUNT_MAX for the group.
function countStep(n, step) { return n ? Math.min(step, K.BEAT_COUNT_MAX / n) : 0; }
function startBeats() {
  const rows = run.reading.rows, m = gridMeasure(rows), pats = gridPatterns(rows, m);
  const rowOf = (i) => [0, 1, 2, 3, 4].map((c) => [i, c]);
  run.beat = true; el.grid.dataset.beat = "on"; syncPage();
  let t = 0;
  const scene = (fn) => beatAt(t, () => { beatClear(); fn(); });
  // 1. the solve row (every row when it was not solved)
  scene(() => { beatLight(m.solved ? rowOf(m.solve - 1) : rows.flatMap((_, i) => rowOf(i))); beatSay("Solve row", solveLine(m)); });
  t += K.BEAT_SOLVE;
  // 2. yellows, then greens, before the solve
  scene(() => beatSay("Yellow to green", balanceLine(m.yellow.length, m.green.length), [{ n: 0, unit: "yellow", tone: "present" }, { n: 0, unit: "green", tone: "correct" }]));
  const ys = countStep(m.yellow.length, K.BEAT_STEP_COLOR), gs = countStep(m.green.length, K.BEAT_STEP_COLOR);
  m.yellow.forEach((q, i) => beatAt(t + K.BEAT_COUNT_IN + i * ys, () => { beatLight([q]); beatBump(0, i + 1); }));
  const g0 = t + K.BEAT_COUNT_IN + m.yellow.length * ys + K.BEAT_GAP;
  m.green.forEach((q, i) => beatAt(g0 + i * gs, () => { beatLight([q]); beatBump(1, i + 1); }));
  t = g0 + m.green.length * gs + K.BEAT_HOLD;
  // 3. incorrect letters against unused spaces, square by square
  scene(() => beatSay("Incorrect to unused", missLine(m), [{ n: 0, unit: "incorrect", tone: "absent" }, { n: 0, unit: "unused" }]));
  const as = countStep(m.misses.length, K.BEAT_STEP_MISS), us = countStep(m.unused.length, K.BEAT_STEP_UNUSED);
  m.misses.forEach((q, i) => beatAt(t + K.BEAT_COUNT_IN + i * as, () => { beatLight([q]); beatBump(0, i + 1); }));
  const u0 = t + K.BEAT_COUNT_IN + m.misses.length * as + K.BEAT_GAP;
  m.unused.forEach((q, i) => beatAt(u0 + i * us, () => { beatLight([q]); beatBump(1, i + 1); }));
  t = u0 + m.unused.length * us + K.BEAT_HOLD;
  // 4. focus: rows that added no green
  scene(() => {
    for (const i of m.stalled) beatLight(rowOf(i));
    beatSay("Focus", m.stalled.length ? "Stalled progress: no new green. Measuring focus." : "A new green every row. Measuring focus.",
      [{ n: m.stalled.length, unit: m.stalled.length === 1 ? "stalled row" : "stalled rows" }]);
  });
  t += K.BEAT_FOCUS;
  // 5. patterns, each with its own animation
  for (const x of pats) {
    scene(() => beatSay("Pattern · " + x.label, x.caption, [{ n: 0, unit: x.unit }]));
    let e = t + K.BEAT_COUNT_IN;
    if (x.id === "open") {
      beatAt(e, () => beatLight(x.greens));
      x.rings.forEach((q, i) => beatAt(e + 500 + i * 450, () => { cellNode(q[0], q[1]).dataset.ring = "true"; beatBump(0, i + 1); }));
      e += 500 + x.rings.length * 450;
    } else if (x.id === "anagram") {
      beatAt(e, () => { beatLight(x.squares); beatPulse(x.squares); beatBump(0, x.n); }); e += 800;
    } else if (x.id === "same") {
      x.pairs.forEach((pr, i) => { beatAt(e + i * 900, () => beatLight([pr[0]])); beatAt(e + i * 900 + 350, () => { beatLight([pr[1]]); beatPulse(pr); beatBump(0, i + 1); }); });
      e += x.pairs.length * 900;
    } else if (x.id === "comeback") {
      for (let i = 0; i < x.slow; i++) beatAt(e + i * 600, () => { beatLight(rowOf(i)); beatBump(0, i + 1); });
      const f = e + x.slow * 600 + 500;
      for (let j = 0; j < x.fast; j++) beatAt(f + j * 180, () => { beatLight(rowOf(x.slow + j)); beatPulse(rowOf(x.slow + j)); });
      e = f + x.fast * 180;
    } else if (x.id === "faded") {
      beatAt(e, () => { beatLight(rowOf(0)); beatPulse(rowOf(0).filter(([i, c]) => rows[i][c] === "G")); beatBump(0, x.n); });
      for (let i = 1; i < rows.length; i++) beatAt(e + 1300 + (i - 1) * 380, () => beatLight(rowOf(i)));
      e += 1300 + (rows.length - 1) * 380;
    } else if (x.id === "ladder") {
      rows.forEach((r, i) => beatAt(e + i * 420, () => { beatLight(rowOf(i).filter(([, c]) => r[c] === "G")); beatBump(0, i + 1); }));
      e += rows.length * 420;
    }
    t = e + K.BEAT_HOLD + 500;
  }
  // The beats close and the grid empties into the row, as before.
  beatAt(t, () => { endBeatLook(); syncPage(); run.timers.exit = window.setTimeout(startExit, K.BEATS_END); });
}

// ---------------------------------------------------------------- the run (R-11), value for value from the ruled preview
// endStatus: what the hidden status line says when the run ends (a saved reading says it was already read; B-50).
function startRun(reading, endStatus) {
  const t0 = window.performance.now();
  const reduce = reducedMotion();
  run.reading = reading; run.endStatus = endStatus || ""; run.finished = false; run.menu = false; run.cells = null; run.queue = [];
  run.row = new Array(30).fill(null); run.shown = null;
  squares.forEach((q) => {
    const row = reading.rows[q.r];
    q.final = row ? KIND[row[q.col]] : "empty";
    q.color = roll();
    q.period = 1000 / ((Math.random() < K.ROLL_FAST_SHARE ? 3 : 4) * K.ROLL_SPEED);
    q.next = t0 + Math.random() * q.period;
  });
  run.locked = 0; run.code = 1;
  clearMessage(); el.manual.hidden = true;
  buildReading(reading);
  measureWords(reading.words);
  renderWords([], false);
  setStatus(COPY.status.reading);
  // Focus goes to skip before the paste button is disabled, so it never falls to <body> (R-12).
  el.skip.hidden = false;
  el.skip.focus({ preventScroll: true });
  el.paste.disabled = true;
  run.timers.skip = window.setTimeout(() => { el.skip.dataset.shown = "true"; }, reduce ? 0 : K.SKIP_SHOW);
  if (reduce) el.skip.dataset.shown = "true";
  setState("analyzing");
  renderSquares(); renderReadout();
  if (reduce) { finishAnalysis(); return; }
  const lines = reading.analysis.length || 1;
  const end = t0 + K.GROW + K.AFTER, rowStep = K.AFTER / 6, codeStep = (K.GROW + K.AFTER) / lines;
  run.timers.tick = window.setInterval(() => {
    const now = window.performance.now();
    if (now >= end) { window.clearInterval(run.timers.tick); run.timers.tick = 0; finishAnalysis(); return; }
    run.locked = Math.max(0, Math.min(6, Math.floor((now - t0 - K.GROW) / rowStep)));
    const code = Math.min(lines, Math.floor((now - t0) / codeStep) + 1);
    const parts = wordsAt(now - t0);
    if (parts) { run.shown = parts; renderWords(parts, false); }
    squares.forEach((q) => {
      if (q.r < run.locked) return;                               // this row is set to the paste and stops rolling
      while (now >= q.next) { q.color = roll(); q.next += q.period; }
    });
    if (code !== run.code) { run.code = code; renderReadout(); }
    renderSquares();
  }, K.TICK);
}
function finishAnalysis() {
  run.locked = 6; run.code = run.reading.analysis.length;
  run.cells = squares.map((q) => q.final);
  if (run.reading.words) { run.shown = run.reading.words.slice(); renderWords(run.shown, false); }
  setState("filled");
  renderSquares(); renderReadout();
  if (reducedMotion()) { run.timers.exit = window.setTimeout(startExit, K.FILL + K.HOLD); return; }
  beatAt(K.BEATS_START, startBeats);
}
// One move. Squares still traveling in the row step one place left until they reach the ones already parked. The
// square that left the grid last move enters the row at the far right. Then the top-left square leaves the grid and
// every other one steps back toward the top left.
function stepOnce() {
  let moved = false;
  for (let i = 1; i < 30; i++) {
    if (run.row[i] && !run.row[i - 1]) { run.row[i - 1] = run.row[i]; run.row[i] = null; moved = true; }
  }
  let inserted = false;
  if (run.queue.length && !run.row[29]) { run.row[29] = run.queue.shift(); inserted = true; }
  const out = run.cells[0];
  run.cells = run.cells.slice(1).concat([null]);
  if (out) run.queue.push(out);
  return !run.queue.length && !moved && !inserted && run.cells.every((c) => !c);
}
function startExit() {
  run.timers.exit = 0;
  run.cells = run.cells.map((c) => (c === "empty" ? null : c));
  setState("exiting");
  if (reducedMotion()) { while (!stepOnce()) { /* all at once */ } renderSquares(); rowDone(); return; }
  renderSquares();
  run.timers.step = window.setInterval(() => {
    const done = stepOnce();
    renderSquares();
    if (done) { window.clearInterval(run.timers.step); run.timers.step = 0; rowDone(); }
  }, K.STEP);
}
function rowDone() {
  setState("done");
  run.timers.read = window.setTimeout(startReading, K.DONE_HOLD);
}
// The window starts closing and the reading types in, and the share card makes its entrance (B-57). A beat after the
// window closes, the menu button forms.
function startReading() {
  run.timers.read = 0;
  el.skip.dataset.shown = "false";                                // out of sight; it keeps focus until the end
  const from = el.words.isConnected && !reducedMotion() ? el.words.getBoundingClientRect() : null;
  if (el.words.isConnected) moveWordsIntoReading();
  setState(run.reading.kind === "failed" ? "failed" : "reading");
  if (run.reading.kind !== "failed") { el.share.dataset.shown = "true"; drawFrame(); if (from) slideWords(from); }
  if (reducedMotion()) { finishRun(); return; }
  const t0 = window.performance.now();
  renderTyped(0);
  run.timers.type = window.setInterval(() => {
    const n = Math.min(run.total, Math.floor((window.performance.now() - t0) * K.TYPE_RATE));
    if (n !== run.typed) renderTyped(n);
    if (n >= run.total) finishRun();
  }, K.TYPE_TICK);
  run.timers.menu = window.setTimeout(() => { run.timers.menu = 0; run.menu = true; syncPage(); }, K.COLLAPSE + K.BEAT);
}
// The five words are one element. It sits over the stage during the analysis and moves into the share card when the
// reading starts (B-57). It keeps the card's white throughout; data-settle still records the phase.
function moveWordsIntoReading() {
  if (el.words.dataset.layer !== "reading") {
    el.shareCard.insertBefore(el.words, el.shareButton);
    el.words.dataset.layer = "reading";
    renderWords(run.reading.words, true);
  }
  if (el.words.dataset.settle === "pending") el.words.dataset.settle = "settling";
}
// The slide: the words start where the analysis showed them and move into the card (a transform from the measured
// offset to none; fwf.css times it). The page may have just changed flow (B-46), so both places are read on screen.
function slideWords(from) {
  const to = el.words.getBoundingClientRect();
  const scale = to.width / (el.words.offsetWidth || to.width) || 1;
  const dx = (from.left - to.left) / scale, dy = (from.top - to.top) / scale;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
  el.words.style.transition = "none";
  el.words.style.transform = "translate(" + dx.toFixed(2) + "px, " + dy.toFixed(2) + "px)";
  void el.words.offsetWidth;
  el.words.style.removeProperty("transition");
  el.words.style.removeProperty("transform");
}
// The frame is drawn on the card's measured size, so it follows a second line of words and enlarged text. Two paths
// start at the bottom center and meet at the top center; pathLength="1" lets fwf.css draw them with one dash.
function drawFrame() {
  const button = el.shareButton, w = button.offsetWidth, h = button.offsetHeight;
  if (!w || !h || !el.shareDraw) return;
  const style = window.getComputedStyle(button);
  const half = (parseFloat(style.getPropertyValue("--_frame-w")) || 2) / 2;
  const k = (parseFloat(style.getPropertyValue("--_frame-cut")) || 18) + half * (Math.SQRT2 - 1);   // the cut, measured on the stroke's center line
  const r = (n) => String(Math.round(n * 100) / 100);
  const mid = r(w / 2), bottom = r(h - half), right = r(w - half), top = r(half), left = r(half);
  el.shareDraw.setAttribute("width", String(w)); el.shareDraw.setAttribute("height", String(h));
  el.shareDraw.setAttribute("viewBox", "0 0 " + w + " " + h);
  const [one, two] = el.shareDraw.querySelectorAll("path");
  one.setAttribute("d", "M" + mid + " " + bottom + "L" + r(w - k) + " " + bottom + "L" + right + " " + r(h - k) + "L" + right + " " + top + "L" + mid + " " + top);
  two.setAttribute("d", "M" + mid + " " + bottom + "L" + left + " " + bottom + "L" + left + " " + r(k) + "L" + r(k) + " " + top + "L" + mid + " " + top);
}
if (window.ResizeObserver) new window.ResizeObserver(() => drawFrame()).observe(el.shareButton);
// The one end of a run, natural or skipped (R-12, R-26).
function finishRun(statusText) {
  clearTimers();
  const reading = run.reading;
  run.finished = true; run.menu = true;
  renderTyped(run.total);
  cursor.remove();
  let target = el.eyebrow;
  if (reading.kind !== "failed") {
    moveWordsIntoReading();
    el.words.dataset.settle = "settled";
    el.words.removeAttribute("aria-hidden");
    el.words.setAttribute("aria-label", reading.words.join(", "));
    el.shareButton.setAttribute("aria-label", COPY.cta.share + ": " + reading.words.join(", "));
    el.share.dataset.shown = "true"; el.share.dataset.live = "true";
    drawFrame();
    target = el.words;
  }
  target.setAttribute("tabindex", "-1");
  el.reading.removeAttribute("aria-hidden");
  if (!END_STATES.includes(state())) setState(reading.kind === "failed" ? "failed" : "reading"); else syncPage();
  el.paste.hidden = true;
  setStatus(statusText || run.endStatus || "");
  target.focus({ preventScroll: true });
  el.skip.hidden = true;
}
// Back to the start screen after a render that failed part way (audit M1, m8). Best effort: every step is one the
// start state already had, and nothing here can throw past the caller.
const wordsHome = { parent: el.words.parentNode, next: el.words.nextSibling };
function resetRun() {
  clearTimers();
  run.reading = null; run.endStatus = ""; run.finished = false; run.menu = false; run.cells = null; run.queue = []; run.locked = 0;
  run.row = new Array(30).fill(null); run.code = 0; run.shown = null; run.fields = []; run.total = 0; run.typed = 0;
  try {
    cursor.remove();
    squares.forEach((q) => setKind(q.node, "none", false));
    rowNodes.forEach((node) => setKind(node, "none"));
    el.readout.replaceChildren();
    if (el.words.dataset.layer !== "analysis" && wordsHome.parent) wordsHome.parent.insertBefore(el.words, wordsHome.next);
    el.words.replaceChildren(); el.words.style.removeProperty("font-size");
    el.words.dataset.layer = "analysis"; el.words.dataset.settle = "pending"; el.words.dataset.lines = "1";
    el.words.setAttribute("aria-hidden", "true"); el.words.removeAttribute("aria-label"); el.words.removeAttribute("tabindex");
    el.eyebrow.textContent = ""; el.paragraph.textContent = ""; el.items.textContent = ""; el.extras.textContent = ""; el.signature.textContent = ""; el.archiveLink.textContent = "";
    el.share.dataset.shown = "false"; el.share.dataset.live = "false"; el.shareButton.setAttribute("aria-label", COPY.cta.share);
    el.words.style.removeProperty("transform"); el.words.style.removeProperty("transition");
    el.reading.setAttribute("aria-hidden", "true");
    el.skip.dataset.shown = "false"; el.skip.hidden = true;
    el.paste.hidden = false; el.paste.disabled = false;
    instant();
    setStatus(""); setState("idle");
  } catch (e) { /* the message that follows still shows */ }
}
// Skip: clear every timer, lock the grid, fill the row, complete the typing, form the menu button, focus the reading.
function skipToEnd() {
  if (!isRunning()) return;
  clearTimers();
  instant();
  showFinal();
  finishRun();
}
function showFinal() {
  const reading = run.reading;
  const kinds = [];
  for (const row of reading.rows) for (const ch of row) kinds.push(KIND[ch]);
  run.cells = new Array(30).fill(null); run.queue = []; run.locked = 6;
  run.row = kinds.concat(new Array(30).fill(null)).slice(0, 30);
  run.code = reading.analysis ? reading.analysis.length : 0;
  run.shown = reading.words ? reading.words.slice() : null;
  renderSquares(); renderReadout();
}
// A saved reading, shown with no run (R-50, R-51).
function showStored(reading, statusText) {
  run.reading = reading; run.endStatus = ""; run.finished = false; run.menu = false;
  clearMessage(); el.manual.hidden = true;
  buildReading(reading);
  measureWords(reading.words);
  el.paste.disabled = true;
  instant();
  showFinal();
  finishRun(statusText);
}
// A stored reading is checked when it is read (readStore). If one still fails to draw, its day is removed and the page
// goes back to the start screen, so a bad entry can cost one tap and never the day (audit M1). Other days are kept.
function tryStored(reading, statusText) {
  try { showStored(reading, statusText); return true; }
  catch (e) { dropDay(reading && reading.puzzle); resetRun(); return false; }
}
// A saved reading pasted again plays the whole run, then settles on the same saved reading (Dec 7 ruling 2, B-50).
function tryRun(reading, endStatus) {
  try { startRun(reading, endStatus); return true; }
  catch (e) { dropDay(reading && reading.puzzle); resetRun(); return false; }
}

// ---------------------------------------------------------------- skip and typing shortcuts
el.skip.addEventListener("click", skipToEnd);
doc.addEventListener("keydown", (event) => {
  if (!isRunning()) return;
  if (event.key === "Escape") { event.preventDefault(); skipToEnd(); return; }
  if (isTyping() && !["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) skipToEnd();
});
el.reading.addEventListener("pointerdown", () => { if (isTyping()) skipToEnd(); });

// ---------------------------------------------------------------- paste and validation (R-01, R-02)
const SHAPE_REASONS = ["no-rows", "too-many-rows", "bad-row", "score-mismatch", "not-solved-last-row", "solved-early", "failed-shape"];
let busy = false;
let pressUntil = 0;
function clearMessage() { el.message.textContent = ""; }
function showMessage(key, values, onRetry) {
  const copy = COPY.messages[key];
  const fill = (text) => text.replace(/\{(\w+)\}/g, (all, name) => (values && values[name] !== undefined ? values[name] : all));
  const title = make("p", "fwf-message__title"); title.textContent = fill(copy.title);
  const body = make("p"); body.textContent = fill(copy.body);
  const nodes = [title, body];
  if (copy.link) {
    const link = make("a", "fwf-message__link", { href: COPY.links.wordle, target: "_blank", rel: "noopener" });
    link.textContent = copy.link;
    nodes.push(link);
  }
  if (copy.retry && onRetry) {
    const again = make("button", "fwf-message__link", { type: "button" });
    again.textContent = copy.retry;
    again.addEventListener("click", onRetry);
    nodes.push(again);
  }
  el.message.replaceChildren(...nodes);
}
function refuse(key, values, onRetry) {
  setStatus("");
  showMessage(key, values, onRetry);
  setState(el.manual.hidden ? "refused" : "manual");
}
function showManual() {
  setStatus("");
  showMessage("manual");
  el.manual.hidden = false;
  setState("manual");
  el.manualField.focus();
}
// The stored value names its schema, and every reading in it is checked field by field before anything uses it. A value
// from another schema, from another page on the same origin, or one that is damaged is removed, never repaired and
// never shown (audit M1). Raise STORE_SCHEMA when the Reading's shape changes.
//
// Schema 2 (Dec 7 ruling 3, B-51): every puzzle keeps its own readings, newest KEEP_DAYS puzzles only.
//   { schema: 2, days: { "<puzzle>": { first: rowsKey, byRows: { [rowsKey]: Reading } } } }
// The envelope is checked as a whole; each day is checked on its own, and a day that fails is removed with every
// reading in it while the other days stay. A schema-1 value ({ schema: 1, puzzle, first, byRows }) is checked by the
// schema-1 rules and moved into schema 2: its readings were drawn with five numbers and no bonus, so they gain
// lucky_rule "std" and lucky_bonus null, which is what they showed.
const STORE_SCHEMA = 2;
const KEEP_DAYS = 60;
const LUCKY = { pb: [69, 26], mm: [70, 24], std: [35, 0] };      // the generator's rules: [largest of the five, largest bonus]
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isText = (x) => typeof x === "string";
const isTextList = (x) => Array.isArray(x) && x.every(isText);
const isRecord = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const isPuzzleKey = (k) => /^(0|[1-9][0-9]{0,8})$/.test(k);
function validLucky(r) {
  if (!isText(r.lucky_rule) || !own(LUCKY, r.lucky_rule)) return false;
  const [top, btop] = LUCKY[r.lucky_rule];
  const inRange = (n, hi) => Number.isInteger(n) && n >= 1 && n <= hi;
  return Array.isArray(r.lucky) && r.lucky.length === 5 && r.lucky.every((n, i) => inRange(n, top) && (i === 0 || n > r.lucky[i - 1]))
    && (btop ? inRange(r.lucky_bonus, btop) : r.lucky_bonus === null);
}
function validReadingBase(r, rowsKey, puzzle) {
  return isRecord(r) && r.kind === "reading" && r.puzzle === puzzle
    && isTextList(r.rows) && r.rows.length >= 1 && r.rows.length <= 6 && r.rows.every((row) => /^[XYG]{5}$/.test(row)) && r.rows.join("/") === rowsKey
    && isText(r.dateISO) && isText(r.eyebrow) && isText(r.share) && isText(r.paragraph)
    && isTextList(r.words) && r.words.length === 5 && isTextList(r.analysis)
    && Array.isArray(r.items) && r.items.length === 5 && r.items.every((item) => isRecord(item) && isText(item.label) && isText(item.handle) && isText(item.text))
    && Array.isArray(r.lucky) && r.lucky.length > 0 && r.lucky.every(Number.isFinite)
    && (r.reflection == null || (isRecord(r.reflection) && isText(r.reflection.display) && Number.isFinite(r.reflection.minutes) && isText(r.reflection.ics)))
    && (r.born == null || (isRecord(r.born) && isText(r.born.name) && isText(r.born.line)))
    && (r.pick == null || (isRecord(r.pick) && isText(r.pick.title) && isText(r.pick.creator) && isText(r.pick.line)));
}
const validReading = (r, rowsKey, puzzle) => validReadingBase(r, rowsKey, puzzle) && validLucky(r);
function validDay(day, key) {
  return isPuzzleKey(key) && isRecord(day) && isText(day.first) && isRecord(day.byRows) && own(day.byRows, day.first)
    && Object.keys(day.byRows).every((rowsKey) => validReading(day.byRows[rowsKey], rowsKey, Number(key)));
}
// A schema-1 value, checked exactly as schema 1 checked it, as one schema-2 day (or null).
function fromSchema1(value) {
  if (!(value.schema === 1 && Number.isInteger(value.puzzle) && isText(value.first) && isRecord(value.byRows) && own(value.byRows, value.first)
    && Object.keys(value.byRows).every((rowsKey) => validReadingBase(value.byRows[rowsKey], rowsKey, value.puzzle)))) return null;
  const byRows = {};
  for (const rowsKey of Object.keys(value.byRows)) byRows[rowsKey] = Object.assign({}, value.byRows[rowsKey], { lucky_rule: "std", lucky_bonus: null });
  return { [String(value.puzzle)]: { first: value.first, byRows } };
}
function writeStore(value) {
  try {
    if (Object.keys(value.days).length) store.set(KEY.readings, JSON.stringify(value)); else store.remove(KEY.readings);
  } catch (e) { /* the site works without storage */ }
}
function readStore() {
  const raw = store.get(KEY.readings);
  if (raw === null || raw === undefined) return null;
  let value = null;
  try { value = JSON.parse(raw); } catch (e) { /* not JSON: removed below */ }
  let days = null, changed = false;
  if (isRecord(value) && value.schema === STORE_SCHEMA && isRecord(value.days)) days = value.days;
  else if (isRecord(value) && value.schema === 1) { days = fromSchema1(value); changed = true; }
  if (!days) { store.remove(KEY.readings); return null; }
  const kept = {};
  for (const key of Object.keys(days)) { if (validDay(days[key], key)) kept[key] = days[key]; else changed = true; }
  const clean = { schema: STORE_SCHEMA, days: kept };
  if (changed) writeStore(clean);
  return Object.keys(kept).length ? clean : null;
}
const dayOf = (value, puzzle) => (value && own(value.days, String(puzzle)) ? value.days[String(puzzle)] : null);
function dropDay(puzzle) {
  const value = readStore();
  if (!value || !own(value.days, String(puzzle))) return;
  delete value.days[String(puzzle)];
  writeStore(value);
}
// Today's first reading, found by its date (B-12: the page holds no puzzle-number arithmetic), or null.
function todaysFirst(now) {
  const value = readStore();
  if (!value) return null;
  const today = localISO(now);
  const keys = Object.keys(value.days).sort((x, y) => Number(y) - Number(x));
  for (const key of keys) {
    const day = value.days[key];
    if (day.byRows[day.first].dateISO === today) return day.byRows[day.first];
  }
  return null;
}
// Stores the reading if its grid has not been read on its puzzle in this browser. Returns true only when it stored
// something new: the anonymous log (B-54) is sent then and at no other time.
function saveReading(reading) {
  const rowsKey = reading.rows.join("/"), key = String(reading.puzzle);
  const value = readStore() || { schema: STORE_SCHEMA, days: {} };
  if (!own(value.days, key)) value.days[key] = { first: rowsKey, byRows: {} };
  const day = value.days[key];
  if (own(day.byRows, rowsKey)) return false;                     // the first reading of a grid is never overwritten
  day.byRows[rowsKey] = reading;
  const keys = Object.keys(value.days).sort((x, y) => Number(y) - Number(x));
  for (const old of keys.slice(KEEP_DAYS)) delete value.days[old];   // the newest KEEP_DAYS puzzles stay
  writeStore(value);
  return true;
}
// ---------------------------------------------------------------- the anonymous lucky-number log (Dec 7 ruling 5, B-54)
// One POST per new reading, only when config "logEndpoint" is set (the build writes it into copy.js and the CSP). A
// JSON string sent as text/plain is a CORS simple request: no preflight. Fire and forget: nothing here can throw, the
// answer is never read, and a failure is silent. It carries the lucky numbers, the puzzle and the time, nothing else.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function localStamp(d) {                                           // 2026-11-25T13:15:07-06:00
  const off = -d.getTimezoneOffset(), a = Math.abs(off);
  return localISO(d) + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds())
    + (off < 0 ? "-" : "+") + pad2(Math.floor(a / 60)) + ":" + pad2(a % 60);
}
function sendLog(reading, now) {
  try {
    const url = SITE.logEndpoint;
    if (!url || !window.fetch) return;
    const date = reading.dateISO;
    const body = JSON.stringify({
      v: 1, puzzle: reading.puzzle, date, servedAt: localStamp(now),
      weekday: WEEKDAYS[new Date(date + "T00:00:00Z").getUTCDay()],
      rule: reading.lucky_rule, numbers: reading.lucky.slice(), bonus: reading.lucky_bonus
    });
    const sent = window.fetch(url, { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } });
    if (sent && typeof sent.catch === "function") sent.catch(() => {});
  } catch (e) { /* the page never depends on the log */ }
}
// The word bank starts loading with the page. A tap that arrives first is never dead: the message block says what
// the page is waiting for, the button is marked busy, and after LOAD_TIMEOUT the wait ends in the load-failed message.
//
// The generator and its data must be one release (audit M2). The generator reads assets/data/manifest.json itself; the
// page reads the same file once more and compares its "generator" with the VERSION of the code that is running. A
// browser that paired a cached generator with a newer bank (or the other way round) ends in the load-failed message,
// whose "Try again" reloads the page. Nothing is built, so nothing is saved.
const MANIFEST = new URL("../data/manifest.json", import.meta.url);
async function sameRelease() {
  const answer = await window.fetch(MANIFEST, { cache: "no-cache" });
  if (!answer.ok) throw new Error("manifest answered " + answer.status);
  const manifest = await answer.json();
  if (!manifest || manifest.generator !== gen.VERSION) {
    const error = new Error("the generator is " + gen.VERSION + " and its data is for " + (manifest && manifest.generator));
    error.name = "ReleaseMismatch";
    throw error;
  }
}
// The bank holds the days of this month and of tomorrow's. A page left open into a new month asks again (audit m6).
const monthsOf = (now) => [now, new Date(now.getTime() + 86400000)].map((d) => d.getMonth() + 1).join(",");
let bankFor = "";                                                 // the months the loaded bank is known to cover
function loadBank(now) {                                          // the bank, its release check, and the faces the run measures with
  const months = monthsOf(now);
  return Promise.all([gen.ready(now), sameRelease(), fontsLoaded]).then(() => { bankFor = months; });
}
async function bankReady(now) {
  if (bankFor === monthsOf(now)) return;
  showMessage("loading"); setStatus(COPY.status.loading);
  el.paste.setAttribute("aria-busy", "true");
  let timer = 0;
  try {
    await Promise.race([loadBank(now), new Promise((done, fail) => { timer = window.setTimeout(() => fail(new Error("timeout")), K.LOAD_TIMEOUT); })]);
    clearMessage();
  } finally { window.clearTimeout(timer); el.paste.removeAttribute("aria-busy"); }
}
async function handleText(text) {
  const now = new Date();
  const v = gen.validate(text, now);
  if (v.outcome === "EMPTY") return refuse("empty");
  if (v.outcome === "OLD") return refuse("old", { n: Number(v.puzzle).toLocaleString("en-US") });
  if (v.outcome === "NOT_A_GRID" && v.reason === "future") return refuse("future", { n: Number(v.puzzle).toLocaleString("en-US") });
  if (v.outcome === "NOT_A_GRID") return refuse(v.reason === "two-headers" ? "twoGrids" : SHAPE_REASONS.includes(v.reason) ? "badGrid" : "notGrid");
  if (v.outcome !== "READ" && v.outcome !== "FAILED") return refuse("notGrid");
  if (v.outcome === "READ") {
    // A grid already read on this puzzle plays the run again and settles on its saved reading (Dec 7 ruling 2).
    const day = dayOf(readStore(), v.puzzle);
    const rowsKey = v.rows.join("/");
    const hit = day && own(day.byRows, rowsKey) && day.byRows[rowsKey];
    if (hit) {
      await fontsLoaded;
      const wait = pressUntil - window.performance.now();
      if (wait > 0) await sleep(wait);
      if (tryRun(hit, COPY.status.already)) return;               // if it cannot be drawn, read the grid afresh
    }
  }
  let reading;
  try { await bankReady(now); reading = gen.build(text, now); }
  catch (e) {
    // A failed or stalled download: say so, and offer the same grid again without another trip to the clipboard.
    // Code and data from two releases: the same message; only a reload can fetch the matching code.
    const stale = !!e && e.name === "ReleaseMismatch";
    return refuse("loadFailed", null, async () => {
      if (stale) { window.location.reload(); return; }
      if (busy) return;
      busy = true;
      el.paste.focus(); clearMessage(); setState(el.manual.hidden ? "idle" : "manual");
      try { await handleText(text); } finally { busy = false; }
    });
  }
  if (reading.kind === "reading" && saveReading(reading)) sendLog(reading, now);
  const wait = pressUntil - window.performance.now();
  if (wait > 0) await sleep(wait);
  startRun(reading);
}
async function onPaste(event) {
  if (busy || !START_STATES.includes(state())) return;
  busy = true;
  pressUntil = event && event.detail > 0 ? window.performance.now() + K.PRESS : 0;   // touch and mouse: the pressed look shows first (D-25)
  clearMessage(); el.manual.hidden = true; setState("idle");
  setStatus(COPY.status.clipboard);
  try {
    let text;
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error("no clipboard");
      text = await navigator.clipboard.readText();
    } catch (e) { showManual(); return; }
    await handleText(text);
  } catch (e) { lastResort(); }
  finally { busy = false; }
}
el.paste.addEventListener("click", onPaste);
el.manualRead.addEventListener("click", async (event) => {
  if (busy) return;
  busy = true;
  pressUntil = event.detail > 0 ? window.performance.now() + K.PRESS : 0;
  try { await handleText(el.manualField.value); } catch (e) { lastResort(); } finally { busy = false; }
});
// Last resort (audit m8): an exception nobody caught must not leave a half-drawn run and a silent page. The page goes
// back to the start screen under the load-failed message; its "Try again" reloads. A finished reading is left alone.
let recovering = false;
function lastResort() {
  if (recovering || (run.reading && run.finished)) return;
  recovering = true;
  try { resetRun(); refuse("loadFailed", null, () => window.location.reload()); el.paste.focus(); }
  catch (e) { /* nothing more can be done from here */ }
  recovering = false;
}
for (const type of ["error", "unhandledrejection"]) window.addEventListener(type, () => { if (isRunning()) lastResort(); });
// Pressed look for touch (D-25): on pointerdown, held for 90ms after the pointer lifts.
for (const button of $$('.fwf-cta[data-size="lg"], .fwf-cta[data-size="sm"], .fwf-share-card__button')) {
  let timer = 0;
  const release = (ms) => { window.clearTimeout(timer); timer = window.setTimeout(() => { delete button.dataset.pressed; }, ms); };
  button.addEventListener("pointerdown", () => { window.clearTimeout(timer); button.dataset.pressed = "true"; });
  button.addEventListener("pointerup", () => release(K.PRESS));
  button.addEventListener("pointercancel", () => release(0));
  button.addEventListener("pointerleave", () => release(0));
}

// ---------------------------------------------------------------- share (R-22) and the reminder (R-23)
let copiedTimer = 0;
let sharing = false;
async function shareWords() {
  const text = run.reading && run.reading.share;                  // the generator's string, never rebuilt here
  if (!text || sharing) return;                                   // a second tap while the share sheet is open does nothing (audit m7)
  sharing = true;
  try { await shareOrCopy(text); } finally { sharing = false; }
}
async function shareOrCopy(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; }
    catch (e) { if (e && e.name === "AbortError") return; }       // a cancel is not a failure: no copy, no toast
  }
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(text);
    const label = el.shareLabel;
    label.textContent = COPY.cta.copied;
    setStatus(COPY.status.copied);
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => { label.textContent = COPY.cta.share; setStatus(""); }, K.COPIED);
  } catch (e) {
    el.shareField.value = text;
    el.shareField.hidden = false;
    el.shareField.focus();
    el.shareField.select();
  }
}
el.shareButton.addEventListener("click", shareWords);
function downloadReminder() {
  const ics = run.reading && run.reading.reflection && run.reading.reflection.ics;
  if (!ics) return;
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = make("a", "", { href: url, download: COPY.reading.icsFile });
  doc.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(COPY.status.calendar);
}

// ---------------------------------------------------------------- start
syncMotion();
syncMode();
syncPage();
loadBank(new Date()).catch(() => { /* reported when a paste needs it */ });
// A visit on a day that already has a reading opens the day's first reading, settled, with no run and no intro
// (Dec 7 ruling 1, B-49; the same restore ?back=1, the link on /thanks, has always made: R-51, D-04, B-13).
const params = new URLSearchParams(window.location.search);
let restored = false;
const todays = todaysFirst(new Date());
if (todays) {
  restored = true;
  busy = true;                                                    // a tap on Paste waits for the restore instead of racing it (audit m4)
  fontsLoaded.then(() => {
    const shown = tryStored(todays, "");
    busy = false;
    if (!shown && introCount() < 2) showIntro();
  });
}
if (params.get("back") === "1") {
  params.delete("back");
  const query = params.toString();
  window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
}
if (!restored && introCount() < 2) showIntro();
