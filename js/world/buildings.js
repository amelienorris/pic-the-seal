// Pic's buildings. Pic designs a building as a short list of simple shapes (boxes,
// cylinders, cones, spheres, half-spheres, rings and wedges) in the cove's ink colors.
// A design is plain data, never code, so whatever the model writes can only ever become
// shapes within the limits below.
import * as THREE from "three";
import * as C from "./cove.js";

/** Risograph-friendly ink colors Pic can paint with. */
export const INKS = {
  pink: "#ef5b77",
  coral: "#e98e7f",
  mustard: "#f6c35b",
  teal: "#3fa7a3",
  green: "#7fb685",
  navy: "#2c3557",
  blue: "#5b6c8f",
  cream: "#fbf0dc",
  white: "#ffffff",
  brown: "#9a6b4f",
};

export const SHAPES = ["box", "cylinder", "cone", "sphere", "dome", "ring", "wedge"];

/** Building lots: open ground where Pic may build, away from paths and props. */
export const LOTS = {
  dune_east: { name: "East dune", x: 6, z: -15.5 },
  dune_west: { name: "West dune", x: -4, z: -15 },
  bluff_north: { name: "North bluff", x: 0, z: -24 },
  bluff_east: { name: "East bluff", x: 20, z: -12 },
  bluff_west: { name: "West bluff", x: -15, z: -20 },
  meadow: { name: "Lighthouse meadow", x: -29, z: -12 },
  point_west: { name: "West point", x: -27, z: 9 },
  point_east: { name: "East point", x: 25, z: 7 },
  far_hill: { name: "Far hill", x: 12, z: -30 },
  cliff_top: { name: "Cliff top", x: -22, z: -26 },
  raft: { name: "Raft in the cove", x: 4, z: 8, floating: true },
  sandbar: { name: "Sandbar by the kelp", x: -10, z: 18, floating: true },
};

export const LIMITS = { parts: 24, buildings: 12, size: 6, offset: 4, height: 9, nameLength: 40, noteLength: 160 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/**
 * Check a design and return a clean copy, or a refusal.
 *
 * :param design: {name, lot, note, parts: [{shape, size:[w,h,d], at:[x,y,z], turn, ink}]}
 * :return: {ok: true, design} or {ok: false, reason}
 */
export function checkDesign(design) {
  if (!design || typeof design !== "object") return { ok: false, reason: "The design is missing." };
  const name = String(design.name || "").trim().slice(0, LIMITS.nameLength);
  if (!name) return { ok: false, reason: "Give the building a name." };
  if (!LOTS[design.lot]) return { ok: false, reason: `Unknown lot "${design.lot}". Pick one of: ${Object.keys(LOTS).join(", ")}.` };
  const parts = Array.isArray(design.parts) ? design.parts : [];
  if (!parts.length) return { ok: false, reason: "A building needs at least one part." };
  if (parts.length > LIMITS.parts) return { ok: false, reason: `Use at most ${LIMITS.parts} parts.` };
  const clean = [];
  for (const [i, p] of parts.entries()) {
    if (!SHAPES.includes(p.shape)) return { ok: false, reason: `Part ${i + 1} has an unknown shape "${p.shape}". Use one of: ${SHAPES.join(", ")}.` };
    if (!INKS[p.ink]) return { ok: false, reason: `Part ${i + 1} has an unknown ink "${p.ink}". Use one of: ${Object.keys(INKS).join(", ")}.` };
    const size = (Array.isArray(p.size) ? p.size : [1, 1, 1]).slice(0, 3).map((v) => clamp(num(v, 1), 0.1, LIMITS.size));
    while (size.length < 3) size.push(size[0] || 1);
    const at = (Array.isArray(p.at) ? p.at : [0, 0, 0]).slice(0, 3).map((v) => num(v));
    while (at.length < 3) at.push(0);
    at[0] = clamp(at[0], -LIMITS.offset, LIMITS.offset);
    at[1] = clamp(at[1], 0, LIMITS.height);
    at[2] = clamp(at[2], -LIMITS.offset, LIMITS.offset);
    clean.push({ shape: p.shape, size, at, turn: clamp(num(p.turn), -180, 180), ink: p.ink });
  }
  return {
    ok: true,
    design: { name, lot: design.lot, note: String(design.note || "").slice(0, LIMITS.noteLength), parts: clean },
  };
}

function shapeGeometry(shape, [w, h, d]) {
  const s = (n) => C.seg(n);
  switch (shape) {
    case "box": return new THREE.BoxGeometry(w, h, d);
    case "cylinder": return new THREE.CylinderGeometry(w / 2, w / 2, h, s(20)).scale(1, 1, d / w);
    case "cone": return new THREE.ConeGeometry(w / 2, h, s(20)).scale(1, 1, d / w);
    case "sphere": return new THREE.SphereGeometry(0.5, s(20), s(14)).scale(w, h, d);
    case "dome": return new THREE.SphereGeometry(0.5, s(20), s(10), 0, Math.PI * 2, 0, Math.PI / 2).scale(w, h * 2, d).translate(0, -h / 2, 0);
    case "ring": return new THREE.TorusGeometry(w / 2, Math.max(0.05, Math.min(h, d) / 2), 8, s(28)).rotateX(Math.PI / 2);
    case "wedge": // A gable roof: a triangular prism, point up, running along z.
      return new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2).translate(0, -0.25, 0).scale(w / 1.732, h / 1.5, d);
    default: return new THREE.BoxGeometry(w, h, d);
  }
}

/**
 * Build the meshes of a checked design. Each part sits on y = at[1] (its base).
 *
 * :return: THREE.Group, with userData.parts for the grow-in animation.
 */
export function buildDesign(design) {
  const g = new THREE.Group();
  const parts = [];
  for (const p of design.parts) {
    const geo = shapeGeometry(p.shape, p.size);
    const baseShift = p.shape === "dome" || p.shape === "ring" ? 0 : p.size[1] / 2;
    const mesh = C.outline(C.shadow(new THREE.Mesh(geo, C.mat(INKS[p.ink]))), 1.03);
    mesh.position.set(p.at[0], p.at[1] + (p.shape === "dome" ? p.size[1] / 2 : baseShift), p.at[2]);
    mesh.rotation.y = (p.turn * Math.PI) / 180;
    g.add(mesh);
    parts.push(mesh);
  }
  g.userData.parts = parts;
  return g;
}

/** The ground height under a lot. */
export function lotY(lotId) {
  const lot = LOTS[lotId];
  if (lot.floating) return 0.05;
  let y = -9;
  for (let a = 0; a < 6; a++) y = Math.max(y, C.heightAt(lot.x + Math.cos(a) * 1.5, lot.z + Math.sin(a) * 1.5));
  return Math.min(y, C.heightAt(lot.x, lot.z) + 0.2);
}
