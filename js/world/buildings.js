// Pic's buildings. Pic designs a building as a short list of simple shapes (boxes,
// cylinders, cones, spheres, capsules, tapers, rings, wedges...) and ready-made pieces
// (a seal, a face, doors, windows, roofs, towers...) in the cove's ink colors.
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

/** Simple shapes, each filling its [w, h, d] size box. */
export const SHAPES = ["box", "cylinder", "cone", "sphere", "dome", "ring", "wedge", "capsule", "taper", "pyramid"];

/**
 * Ready-made pieces Pic can place like a shape. Each is a small, fixed recipe of simple
 * shapes inside a unit box (x and z from -0.5 to 0.5, y from 0 to 1, front toward +z),
 * stretched to the piece's size. "main" parts use the piece's ink, "accent" parts its
 * ink2; other parts keep the ink they name. Recipes are data in this file, never from the
 * model, so a piece can only ever become these shapes.
 */
const P = (shape, size, at, ink = "main", extra = {}) => ({ shape, size, at, ink, ...extra });
export const PIECES = {
  // A harbor seal sitting up, front flippers out, tail flippers behind. Size about [2, 2, 2.4].
  seal: {
    about: "a harbor seal sitting up, facing front (+z): body, belly (ink2), head, muzzle (ink2), eyes, nose and four flippers. Good size [2, 2, 2.4].",
    size: [2, 2, 2.4],
    parts: [
      P("sphere", [0.78, 0.6, 0.86], [0, 0, -0.08]),
      P("sphere", [0.56, 0.46, 0.5], [0, 0.04, 0.12], "accent"),
      P("sphere", [0.58, 0.56, 0.5], [0, 0.4, 0.14]),
      P("sphere", [0.3, 0.17, 0.2], [0, 0.55, 0.33], "accent"),
      P("sphere", [0.1, 0.06, 0.07], [0, 0.66, 0.42], "navy"),
      P("sphere", [0.1, 0.11, 0.07], [-0.13, 0.71, 0.34], "navy"),
      P("sphere", [0.1, 0.11, 0.07], [0.13, 0.71, 0.34], "navy"),
      P("sphere", [0.035, 0.04, 0.03], [-0.11, 0.77, 0.37], "white"),
      P("sphere", [0.035, 0.04, 0.03], [0.15, 0.77, 0.37], "white"),
      P("sphere", [0.36, 0.08, 0.16], [-0.38, 0.08, 0.16], "main", { turn: 35, tilt: [0, 20] }),
      P("sphere", [0.36, 0.08, 0.16], [0.38, 0.08, 0.16], "main", { turn: -35, tilt: [0, -20] }),
      P("sphere", [0.12, 0.05, 0.3], [-0.12, 0, -0.5], "main", { turn: -25 }),
      P("sphere", [0.12, 0.05, 0.3], [0.12, 0, -0.5], "main", { turn: 25 }),
    ],
  },
  // A friendly face to stick on anything: two eyes with shine and a small smile.
  face: {
    about: "two big eyes with shine, rosy cheeks (ink2) and a little mouth, flat on the front of a head or body. Put its back on the front surface. Good size [1, 0.6, 0.2].",
    size: [1, 0.6, 0.2],
    parts: [
      P("sphere", [0.3, 0.46, 0.5], [-0.22, 0.3, 0], "white"),
      P("sphere", [0.3, 0.46, 0.5], [0.22, 0.3, 0], "white"),
      P("sphere", [0.2, 0.32, 0.5], [-0.2, 0.36, 0.25], "navy"),
      P("sphere", [0.2, 0.32, 0.5], [0.24, 0.36, 0.25], "navy"),
      P("sphere", [0.07, 0.11, 0.3], [-0.17, 0.56, 0.5], "white"),
      P("sphere", [0.07, 0.11, 0.3], [0.27, 0.56, 0.5], "white"),
      P("sphere", [0.18, 0.12, 0.3], [-0.42, 0.12, 0], "accent"),
      P("sphere", [0.18, 0.12, 0.3], [0.42, 0.12, 0], "accent"),
      P("ring", [0.14, 0.06, 0.06], [0, 0.06, 0.1], "navy", { tilt: [90, 0] }),
    ],
  },
  // A front door with a round top and a knob.
  door: {
    about: "a door with a round top (ink) in a frame (ink2) and a knob. Put its back on a wall's front. Good size [0.9, 1.4, 0.15].",
    size: [0.9, 1.4, 0.15],
    parts: [
      P("box", [1, 0.65, 0.5], [0, 0, 0], "accent"),
      P("cylinder", [1, 0.5, 0.64], [0, 0.65, -0.25], "accent", { tilt: [90, 0] }),
      P("box", [0.8, 0.62, 1], [0, 0, 0]),
      P("cylinder", [0.8, 1, 0.51], [0, 0.62, -0.5], "main", { tilt: [90, 0] }),
      P("sphere", [0.12, 0.07, 0.6], [0.25, 0.33, 0.5], "mustard"),
    ],
  },
  // A square window: frame, glass and a cross bar.
  window: {
    about: "a square window: frame (ink), glass (ink2, try blue) and a cross bar. Put its back on a wall. Good size [0.8, 0.8, 0.15].",
    size: [0.8, 0.8, 0.15],
    parts: [
      P("box", [1, 1, 0.6], [0, 0, 0]),
      P("box", [0.78, 0.78, 0.6], [0, 0.11, 0.3], "accent"),
      P("box", [0.1, 0.78, 0.6], [0, 0.11, 0.55]),
      P("box", [0.78, 0.1, 0.6], [0, 0.45, 0.55]),
    ],
  },
  // A gable roof with eaves and a ridge cap.
  roof: {
    about: "a gable roof with a ridge cap (ink2), ridge running front to back. Make it 0.4 wider and deeper than the walls under it. Good size [3.4, 1.4, 3.4].",
    size: [3.4, 1.4, 3.4],
    parts: [
      P("wedge", [1, 0.95, 1], [0, 0, 0]),
      P("cylinder", [0.06, 1.04, 0.06], [0, 0.94, -0.52], "accent", { tilt: [90, 0] }),
    ],
  },
  // A striped tower that narrows toward the top: lighthouses, silos, chimneys.
  tower: {
    about: "a round tower that narrows to the top, with stripes (ink2) and a little door. Lighthouses, silos, towers. Good size [2, 5, 2].",
    size: [2, 5, 2],
    parts: [
      P("taper", [1, 0.25, 1], [0, 0, 0], "main", { top: 0.9 }),
      P("taper", [0.9, 0.25, 0.9], [0, 0.25, 0], "accent", { top: 0.89 }),
      P("taper", [0.8, 0.25, 0.8], [0, 0.5, 0], "main", { top: 0.875 }),
      P("taper", [0.7, 0.25, 0.7], [0, 0.75, 0], "accent", { top: 0.86 }),
      P("box", [0.32, 0.14, 0.2], [0, 0, 0.42], "navy"),
    ],
  },
  // A lighthouse lamp room: a deck, a glowing lamp with posts, and a domed cap.
  lantern: {
    about: "a lighthouse lamp room: deck with a railing, glowing lamp (ink2, try mustard), posts and a domed cap. Put it on top of a tower piece (the tower's top is 0.6 of its width, so a lantern about 0.8 of the tower's width fits). Good size [1.6, 1.8, 1.6].",
    size: [1.6, 1.8, 1.6],
    parts: [
      P("cylinder", [1, 0.1, 1], [0, 0, 0]),
      P("ring", [0.98, 0.04, 0.04], [0, 0.28, 0], "navy"),
      P("cylinder", [0.62, 0.42, 0.62], [0, 0.1, 0], "accent"),
      P("cylinder", [0.06, 0.42, 0.06], [-0.32, 0.1, 0], "navy"),
      P("cylinder", [0.06, 0.42, 0.06], [0.32, 0.1, 0], "navy"),
      P("cylinder", [0.06, 0.42, 0.06], [0, 0.1, -0.32], "navy"),
      P("cylinder", [0.06, 0.42, 0.06], [0, 0.1, 0.32], "navy"),
      P("cylinder", [0.78, 0.06, 0.78], [0, 0.52, 0]),
      P("dome", [0.7, 0.3, 0.7], [0, 0.58, 0]),
      P("sphere", [0.12, 0.12, 0.12], [0, 0.88, 0], "navy"),
    ],
  },
  // A round tree: trunk and leafy crown.
  tree: {
    about: "a tree: brown trunk and a leafy crown (ink, try teal) with a sunny side (ink2, try green). Good size [1.8, 3, 1.8].",
    size: [1.8, 3, 1.8],
    parts: [
      P("taper", [0.24, 0.45, 0.24], [0, 0, 0], "brown", { top: 0.7 }),
      P("sphere", [1, 0.55, 1], [0, 0.38, 0]),
      P("sphere", [0.6, 0.34, 0.6], [0.12, 0.66, 0.1], "accent"),
    ],
  },
  // A flag on a pole.
  flag: {
    about: "a flag (ink) on a pole with a ball on top. Good size [1, 2.5, 0.1].",
    size: [1, 2.5, 0.1],
    parts: [
      P("cylinder", [0.08, 0.96, 0.8], [-0.46, 0, 0], "white"),
      P("sphere", [0.14, 0.05, 1.2], [-0.46, 0.95, 0], "mustard"),
      P("box", [0.9, 0.28, 0.6], [0.02, 0.64, 0]),
    ],
  },
  // A wide flat base, like a plinth, rock or snow mound.
  base: {
    about: "a low rounded mound (ink) with a rim (ink2) to stand things on: plinth, rock, snow drift. Good size [3, 0.5, 3].",
    size: [3, 0.5, 3],
    parts: [
      P("dome", [1, 0.8, 1], [0, 0, 0]),
      P("ring", [1, 0.2, 0.2], [0, 0, 0], "accent"),
    ],
  },
};

/** Default accent inks, when a piece has no ink2. */
const ACCENT = { cream: "white", white: "cream", mustard: "cream", pink: "cream", coral: "cream", teal: "cream", green: "mustard", navy: "cream", blue: "cream", brown: "cream" };

export const LIMITS = { parts: 24, shapes: 120, buildings: 12, size: 6, offset: 4, height: 9, tilt: 90, nameLength: 40, noteLength: 160 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const vec = (v, fill, n = 3) => {
  const out = (Array.isArray(v) ? v : []).slice(0, n).map((x) => num(x, fill));
  while (out.length < n) out.push(out[0] ?? fill);
  return out;
};

/** How many simple shapes one checked part draws. */
const shapeCount = (p) => (p.piece ? PIECES[p.piece].parts.length : 1) * (p.mirror ? 2 : 1);

/**
 * Check a design and return a clean copy, or a refusal.
 *
 * :param design: {name, lot, note, parts: [{shape or piece, size:[w,h,d], at:[x,y,z], turn, tilt:[x,z], ink, ink2, mirror}]}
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
    if (!p || typeof p !== "object") return { ok: false, reason: `Part ${i + 1} is not an object.` };
    const piece = p.piece ?? (PIECES[p.shape] && Object.hasOwn(PIECES, p.shape) ? p.shape : undefined);
    if (piece !== undefined) {
      if (typeof piece !== "string" || !Object.hasOwn(PIECES, piece)) return { ok: false, reason: `Part ${i + 1} has an unknown piece "${piece}". Use one of: ${Object.keys(PIECES).join(", ")}.` };
    } else if (!SHAPES.includes(p.shape)) {
      return { ok: false, reason: `Part ${i + 1} has an unknown shape "${p.shape}". Use a shape (${SHAPES.join(", ")}) or a piece (${Object.keys(PIECES).join(", ")}).` };
    }
    if (!Object.hasOwn(INKS, p.ink)) return { ok: false, reason: `Part ${i + 1} has an unknown ink "${p.ink}". Use one of: ${Object.keys(INKS).join(", ")}.` };
    if (p.ink2 !== undefined && p.ink2 !== null && !Object.hasOwn(INKS, p.ink2)) return { ok: false, reason: `Part ${i + 1} has an unknown ink2 "${p.ink2}". Use one of: ${Object.keys(INKS).join(", ")}.` };
    const fallback = piece ? PIECES[piece].size : [1, 1, 1];
    const size = vec(p.size, NaN).map((v, k) => clamp(Number.isFinite(v) ? v : fallback[k], 0.1, LIMITS.size));
    const at = vec(p.at, 0);
    at[0] = clamp(at[0], -LIMITS.offset, LIMITS.offset);
    at[1] = clamp(at[1], 0, LIMITS.height);
    at[2] = clamp(at[2], -LIMITS.offset, LIMITS.offset);
    const part = piece ? { piece } : { shape: p.shape };
    Object.assign(part, { size, at, turn: clamp(num(p.turn), -180, 180), ink: p.ink });
    const tilt = vec(p.tilt, 0, 2).map((v) => clamp(v, -LIMITS.tilt, LIMITS.tilt));
    if (tilt[0] || tilt[1]) part.tilt = tilt;
    if (p.ink2 && piece) part.ink2 = p.ink2;
    if (p.mirror === true && at[0] !== 0) part.mirror = true;
    clean.push(part);
  }
  const shapes = clean.reduce((n, p) => n + shapeCount(p), 0);
  if (shapes > LIMITS.shapes) return { ok: false, reason: `That design draws ${shapes} shapes; keep it under ${LIMITS.shapes} (use fewer pieces or mirrors).` };
  return {
    ok: true,
    design: { name, lot: design.lot, note: String(design.note || "").slice(0, LIMITS.noteLength), parts: clean },
  };
}

function shapeGeometry(shape, [w, h, d], top = 0.6) {
  const s = (n) => C.seg(n);
  switch (shape) {
    case "box": return new THREE.BoxGeometry(w, h, d);
    case "cylinder": return new THREE.CylinderGeometry(w / 2, w / 2, h, s(20)).scale(1, 1, d / w);
    case "cone": return new THREE.ConeGeometry(w / 2, h, s(20)).scale(1, 1, d / w);
    case "taper": return new THREE.CylinderGeometry((w / 2) * top, w / 2, h, s(20)).scale(1, 1, d / w);
    case "pyramid": return new THREE.ConeGeometry(Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).scale(w, 1, d);
    case "sphere": return new THREE.SphereGeometry(0.5, s(20), s(14)).scale(w, h, d);
    case "capsule": { // A pill standing up; lay it down with tilt.
      const r = Math.min(w, d) / 2;
      return new THREE.CapsuleGeometry(r, Math.max(0.01, h - 2 * r), s(6), s(16)).scale(w / (2 * r), 1, d / (2 * r));
    }
    case "dome": return new THREE.SphereGeometry(0.5, s(20), s(10), 0, Math.PI * 2, 0, Math.PI / 2).scale(w, h * 2, d).translate(0, -h / 2, 0);
    case "ring": return new THREE.TorusGeometry(w / 2, Math.max(0.05, Math.min(h, d) / 2), 8, s(28)).rotateX(Math.PI / 2);
    case "wedge": // A gable roof: a triangular prism, point up, running along z.
      return new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2).translate(0, -0.25, 0).scale(w / 1.732, h / 1.5, d);
    default: return new THREE.BoxGeometry(w, h, d);
  }
}

const RAD = Math.PI / 180;

/**
 * One simple shape as a mesh whose origin is the center of its base, so turn and tilt
 * pivot there and a tilted part stays standing on its spot.
 */
function shapeMesh(shape, size, ink, top) {
  const geo = shapeGeometry(shape, size, top);
  // The geometries above are centered (a ring lies flat); lift them so y 0 is the base.
  if (shape !== "ring") geo.translate(0, size[1] / 2, 0);
  return C.outline(C.shadow(new THREE.Mesh(geo, C.mat(INKS[ink]))), 1.03);
}

function place(obj, at, turn, tilt) {
  obj.position.set(at[0], at[1], at[2]);
  obj.rotation.set((tilt?.[0] || 0) * RAD, (turn || 0) * RAD, (tilt?.[1] || 0) * RAD, "YXZ");
  return obj;
}

/**
 * A piece's recipe stretched to its size, as a group with its base center at the origin.
 * A turned or tilted recipe part is stretched along the piece's axes, not its own, so a
 * disc tipped up to face front still fits the piece's width and height.
 */
function pieceGroup(p) {
  const recipe = PIECES[p.piece];
  const stretch = new THREE.Vector3(...p.size);
  const g = new THREE.Group();
  for (const s of recipe.parts) {
    const ink = s.ink === "main" ? p.ink : s.ink === "accent" ? (p.ink2 || ACCENT[p.ink] || "cream") : s.ink;
    const turn = new THREE.Euler((s.tilt?.[0] || 0) * RAD, (s.turn || 0) * RAD, (s.tilt?.[1] || 0) * RAD, "YXZ");
    const size = s.size.map((v, k) => {
      const axis = new THREE.Vector3(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyEuler(turn);
      return v * axis.multiply(stretch).length();
    });
    g.add(place(shapeMesh(s.shape, size, ink, s.top), [s.at[0] * stretch.x, s.at[1] * stretch.y, s.at[2] * stretch.z], s.turn, s.tilt));
  }
  return g;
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
    const copies = p.mirror ? [1, -1] : [1];
    for (const sx of copies) {
      const obj = p.piece ? pieceGroup(p) : shapeMesh(p.shape, p.size, p.ink);
      const at = [p.at[0] * sx, p.at[1], p.at[2]];
      place(obj, at, p.turn * sx, p.tilt ? [p.tilt[0], p.tilt[1] * sx] : null);
      g.add(obj);
      parts.push(obj);
    }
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
