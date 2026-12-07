// Pic's sketchbook. Pic draws on a 100 by 100 page with a few simple marks (lines,
// circles, boxes and paths) in the cove's inks. Once he knows a subject well, he can save
// a "stamp": a little drawing tool of his own design that he reuses in later drawings,
// the way a kid makes a train stencil after drawing trains all week.
//
// Drawings and stamps are plain data, never code or markup. They are checked and clamped
// here, and the page turns them into SVG elements one attribute at a time.
import { INKS } from "./world/buildings.js";
import { plain } from "./interests.js";

export const MARKS = ["line", "circle", "rect", "path", "stamp"];
export const SKETCH = {
  size: 100, // the page is 0..100 on both axes, y down
  marks: 40,
  stampMarks: 24,
  stamps: 12,
  drawings: 24,
  points: 16,
  titleLength: 40,
  noteLength: 120,
  priceLength: 30,
  stampNameLength: 24,
};

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r1 = (v) => Math.round(v * 10) / 10;
const pt = (p) => {
  const a = Array.isArray(p) ? p : [50, 50];
  return [r1(clamp(num(a[0], 50), 0, SKETCH.size)), r1(clamp(num(a[1], 50), 0, SKETCH.size))];
};
const inkOf = (ink) => (INKS[ink] ? ink : null);

/** A stamp's name, as Pic uses it in a drawing: lowercase words. */
export function stampKey(name) {
  return plain(name, SKETCH.stampNameLength).toLowerCase();
}

function checkMark(m, i, { allowStamp, stamps }) {
  const where = `Mark ${i + 1}`;
  if (!m || typeof m !== "object") return { ok: false, reason: `${where} is empty.` };
  if (!MARKS.includes(m.kind) || (m.kind === "stamp" && !allowStamp)) {
    return { ok: false, reason: `${where} has an unknown kind "${m.kind}". Use one of: ${MARKS.filter((k) => allowStamp || k !== "stamp").join(", ")}.` };
  }
  if (m.kind === "stamp") {
    const key = stampKey(m.stamp);
    if (!stamps.has(key)) return { ok: false, reason: `${where} uses a stamp "${m.stamp}" Pic hasn't made. His stamps: ${[...stamps.keys()].join(", ") || "none yet"}.` };
    return { ok: true, mark: { kind: "stamp", stamp: key, at: pt(m.at), scale: r1(clamp(num(m.scale, 1), 0.2, 2)) } };
  }
  const ink = inkOf(m.ink);
  if (!ink) return { ok: false, reason: `${where} has an unknown ink "${m.ink}". Use one of: ${Object.keys(INKS).join(", ")}.` };
  const width = r1(clamp(num(m.width, 2), 0.5, 8));
  switch (m.kind) {
    case "line":
      return { ok: true, mark: { kind: "line", from: pt(m.from), to: pt(m.to), ink, width } };
    case "circle":
      return { ok: true, mark: { kind: "circle", at: pt(m.at), r: r1(clamp(num(m.r, 5), 0.5, 50)), ink, fill: !!m.fill, width } };
    case "rect": {
      const at = pt(m.at);
      const size = Array.isArray(m.size) ? m.size : [10, 10];
      return { ok: true, mark: { kind: "rect", at, size: [r1(clamp(num(size[0], 10), 0.5, SKETCH.size - at[0] || 0.5)), r1(clamp(num(size[1], 10), 0.5, SKETCH.size - at[1] || 0.5))], ink, fill: !!m.fill, width } };
    }
    case "path": {
      const points = (Array.isArray(m.points) ? m.points : []).slice(0, SKETCH.points).map(pt);
      if (points.length < 2) return { ok: false, reason: `${where} is a path with fewer than 2 points.` };
      return { ok: true, mark: { kind: "path", points, ink, width, closed: !!m.closed, fill: !!m.fill && !!m.closed } };
    }
  }
  return { ok: false, reason: `${where} could not be read.` };
}

/**
 * Check a drawing and return a clean copy, or a refusal.
 *
 * :param drawing: {title, note, interest, price, marks}
 * :param stamps: Pic's stamps, so drawings can use them.
 * :return: {ok: true, drawing} or {ok: false, reason}
 */
export function checkDrawing(drawing, stamps = []) {
  if (!drawing || typeof drawing !== "object") return { ok: false, reason: "The drawing is missing." };
  const title = plain(drawing.title, SKETCH.titleLength);
  if (!title) return { ok: false, reason: "Give the drawing a title." };
  const marks = Array.isArray(drawing.marks) ? drawing.marks : [];
  if (!marks.length) return { ok: false, reason: "A drawing needs at least one mark." };
  if (marks.length > SKETCH.marks) return { ok: false, reason: `Use at most ${SKETCH.marks} marks.` };
  const byName = new Map((stamps || []).map((s) => [s.name, s]));
  const clean = [];
  for (const [i, m] of marks.entries()) {
    const c = checkMark(m, i, { allowStamp: true, stamps: byName });
    if (!c.ok) return c;
    clean.push(c.mark);
  }
  const out = { title, note: plain(drawing.note, SKETCH.noteLength), marks: clean };
  if (drawing.interest) out.interest = plain(drawing.interest, 48);
  const price = plain(drawing.price, SKETCH.priceLength);
  if (price) out.price = price;
  return { ok: true, drawing: out };
}

/**
 * Check a stamp: a named little drawing on its own 100 by 100 page, which drawings
 * place at a point and a scale. Stamps can't hold other stamps.
 */
export function checkStamp(stamp) {
  if (!stamp || typeof stamp !== "object") return { ok: false, reason: "The stamp is missing." };
  const name = stampKey(stamp.name);
  if (!name || !/^[\p{L}\p{N}][\p{L}\p{N} -]*$/u.test(name)) return { ok: false, reason: "Give the stamp a short name in letters, like \"little train\"." };
  const marks = Array.isArray(stamp.marks) ? stamp.marks : [];
  if (!marks.length) return { ok: false, reason: "A stamp needs at least one mark." };
  if (marks.length > SKETCH.stampMarks) return { ok: false, reason: `A stamp can have at most ${SKETCH.stampMarks} marks.` };
  const clean = [];
  for (const [i, m] of marks.entries()) {
    const c = checkMark(m, i, { allowStamp: false, stamps: new Map() });
    if (!c.ok) return c;
    clean.push(c.mark);
  }
  const out = { name, marks: clean };
  if (stamp.interest) out.interest = plain(stamp.interest, 48);
  return { ok: true, stamp: out };
}

function markNodes(m) {
  const stroke = INKS[m.ink];
  const fill = m.fill ? stroke : "none";
  const common = { stroke, "stroke-width": m.width, "stroke-linecap": "round", "stroke-linejoin": "round" };
  switch (m.kind) {
    case "line":
      return [{ tag: "line", attrs: { x1: m.from[0], y1: m.from[1], x2: m.to[0], y2: m.to[1], ...common } }];
    case "circle":
      return [{ tag: "circle", attrs: { cx: m.at[0], cy: m.at[1], r: m.r, fill, ...common } }];
    case "rect":
      return [{ tag: "rect", attrs: { x: m.at[0], y: m.at[1], width: m.size[0], height: m.size[1], fill, ...common } }];
    case "path": {
      const d = `M ${m.points.map((p) => `${p[0]} ${p[1]}`).join(" L ")}${m.closed ? " Z" : ""}`;
      return [{ tag: "path", attrs: { d, fill, ...common } }];
    }
  }
  return [];
}

/**
 * The SVG elements for a drawing, as plain {tag, attrs, children} records. The page
 * builds them with createElementNS and setAttribute, so no text becomes markup.
 */
export function renderPlan(drawing, stamps = []) {
  const byName = new Map((stamps || []).map((s) => [s.name, s]));
  const out = [];
  for (const m of drawing?.marks || []) {
    if (m.kind !== "stamp") {
      out.push(...markNodes(m));
      continue;
    }
    const stamp = byName.get(m.stamp);
    if (!stamp) continue; // a stamp Pic no longer has leaves a gap, never an error
    const s = m.scale;
    out.push({
      tag: "g",
      attrs: { transform: `translate(${m.at[0]} ${m.at[1]}) scale(${s}) translate(-50 -50)` },
      children: stamp.marks.flatMap(markNodes),
    });
  }
  return out;
}

/** Build an <svg> for a drawing in this document. Browser only. */
export function drawingSvg(drawing, stamps, label) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${SKETCH.size} ${SKETCH.size}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label || drawing.title || "A drawing by Pic");
  const paper = document.createElementNS(NS, "rect");
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: 100, height: 100, fill: INKS.cream })) paper.setAttribute(k, String(v));
  svg.append(paper);
  const add = (parent, node) => {
    const el = document.createElementNS(NS, node.tag);
    for (const [k, v] of Object.entries(node.attrs)) el.setAttribute(k, String(v));
    for (const c of node.children || []) add(el, c);
    parent.append(el);
  };
  for (const node of renderPlan(drawing, stamps)) add(svg, node);
  return svg;
}
