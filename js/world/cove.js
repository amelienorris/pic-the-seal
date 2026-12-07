// Pic's Cove: styles, terrain, props and Pic's model. Everything is built from code
// (no model or texture files), so all of the art is original to this project.
import * as THREE from "three";

// ---------- Styles ----------
export const STYLES = {
  picturebook: {
    label: "Picture book",
    title: "Picture book: soft toon shading with ink outlines",
    body: "Pastel colors, three-step cel shading and a thin dark outline on every object, like a kids' book illustration. Friendly, readable on phones, and clearly not pixel art.",
    sky: ["#9fd4ec", "#fde9cf"], fog: "#f4e6d2",
    water: "#5fb3c9", deep: "#3c8fae", sand: "#f2dcae", grass: "#a9cf8a", cliff: "#c9b79a", rock: "#9aa3a8",
    cypress: "#5f8f6a", trunk: "#7b5a43", wood: "#b88a5f", lh: "#fbf6ec", lhBand: "#e2675d", roof: "#d65a4f",
    sun: "#fff4d6", sunI: 2.2, hemi: ["#ffffff", "#c8b8a0", 1.4], ink: "#26323c",
    mat: "toon3", outline: true, flat: false, shadows: false, sunDisc: false, glow: 0.6,
  },
  clay: {
    label: "Clay diorama",
    title: "Clay diorama: a little handmade island",
    body: "Rounded, matte shapes that look sculpted from clay, with soft shadows and warm light. Feels cozy and toy-like, like a stop-motion set.",
    sky: ["#bfe0ee", "#f8eadb"], fog: "#efe2d4",
    water: "#79c3cf", deep: "#4e9fb5", sand: "#f0d3a6", grass: "#9cc98a", cliff: "#d6b48f", rock: "#b3aaa3",
    cypress: "#6fa074", trunk: "#8a6248", wood: "#c99a6b", lh: "#fff8ee", lhBand: "#ef8a73", roof: "#e07a63",
    sun: "#fff1dc", sunI: 2.6, hemi: ["#fff6ea", "#a99886", 1.1], ink: "#2a2a2a",
    mat: "clay", outline: false, flat: false, shadows: true, sunDisc: false, glow: 0.5,
  },
  paper: {
    label: "Risograph paper",
    title: "Risograph paper: flat print colors and grain",
    body: "A limited ink palette (pink, teal, mustard, navy), two-tone shading and a paper grain on top, like a screen-printed zine. Very graphic and distinctive.",
    sky: ["#f7d9c9", "#fbf0dc"], fog: "#f6e7d4",
    water: "#3fa7a3", deep: "#2b7f86", sand: "#f6c35b", grass: "#7fb685", cliff: "#e98e7f", rock: "#5b6c8f",
    cypress: "#2f6f6a", trunk: "#3a3f63", wood: "#e98e7f", lh: "#fbf0dc", lhBand: "#ef5b77", roof: "#ef5b77",
    sun: "#ffffff", sunI: 2.0, hemi: ["#ffffff", "#e7c9a9", 1.5], ink: "#2c3557",
    mat: "toon2", outline: false, flat: true, shadows: false, sunDisc: "#ff8a7a", glow: 0.4,
  },
  sunset: {
    label: "Low-poly sunset",
    title: "Low-poly sunset: faceted shapes at golden hour",
    body: "Chunky faceted geometry, a warm orange-to-violet sky, and glowing buoys and lighthouse. Moody and atmospheric, and it would change with the real time of day.",
    sky: ["#4b3f78", "#ffb07a"], fog: "#d98f78",
    water: "#5d8cc0", deep: "#3b5f93", sand: "#f2bf92", grass: "#a3ae66", cliff: "#c98a72", rock: "#8a7f9e",
    cypress: "#3f5e4c", trunk: "#5a3e3a", wood: "#a0684e", lh: "#f6e3d3", lhBand: "#c9505b", roof: "#b2434f",
    sun: "#ffb27a", sunI: 3.2, hemi: ["#ffd2b0", "#6a5a9a", 1.5], ink: "#1d1b2e",
    mat: "flat", outline: false, flat: true, shadows: false, sunDisc: "#ffd29a", glow: 1.6,
  },
};

export const PICS = {
  harbor: {
    label: "Spotted harbor seal",
    body: "A classic Pacific harbor seal: speckled gray, chunky, big dark eyes. The most realistic of the three.",
  },
  pup: {
    label: "Fluffy pup",
    body: "A cream-colored pup with oversized eyes and pink cheeks. The cutest and most 'mascot' of the three.",
  },
  bean: {
    label: "Bean with bandana",
    body: "A simple slate-blue bean shape with dot eyes and a red bandana as his signature. The most iconic and easiest to recognize as a logo.",
  },
};



// ---------- Helpers ----------
let styleId = "picturebook";
/** Pick the world style used by every builder below. */
export function setStyle(id) { styleId = STYLES[id] ? id : "picturebook"; }
export const S = () => STYLES[styleId];

function gradientMap(steps) {
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const v = Math.round(90 + (165 * i) / (steps - 1));
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}
const GRAD3 = gradientMap(3);
const GRAD2 = gradientMap(2);

export function mat(color, extra = {}) {
  const s = S();
  const base = { color: new THREE.Color(color), ...extra };
  if (s.mat === "toon3") return new THREE.MeshToonMaterial({ ...base, gradientMap: GRAD3 });
  if (s.mat === "toon2") return new THREE.MeshToonMaterial({ ...base, gradientMap: GRAD2 });
  if (s.mat === "clay") return new THREE.MeshStandardMaterial({ ...base, roughness: 0.92, metalness: 0 });
  return new THREE.MeshStandardMaterial({ ...base, roughness: 1, metalness: 0, flatShading: true });
}

export function seg(n) { return S().flat ? Math.max(5, Math.round(n * 0.45)) : n; }

// Inverted-hull outline for the picture-book style.
export function outline(mesh, k = 1.05) {
  if (!S().outline) return mesh;
  const hull = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: S().ink, side: THREE.BackSide }));
  hull.scale.setScalar(k);
  hull.userData.isOutline = true;
  mesh.add(hull);
  return mesh;
}

export function shadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

export function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- Terrain ----------
export const COVE = new THREE.Vector2(0, 10);
function noise(x, z) {
  return Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17 - 0.4) * 0.6 + Math.sin(x * 0.53 + z * 0.41) * 0.25;
}
export function heightAt(x, z) {
  const d = Math.hypot(x - COVE.x, z - COVE.y);
  let h = Math.min((d - 20) * 0.42, (19 + Math.sin(x * 0.13) * 3 - z) * 0.45);
  if (h > 0) h = Math.min(h, 3.6 + noise(x, z) * 0.9) + noise(x * 1.7, z * 1.7) * 0.18;
  if (h > 0 && z < -32) h += Math.min(1, (-32 - z) / 45) ** 1.5 * (5 + Math.sin(x * 0.06) * 3 + Math.sin(x * 0.17 + 2) * 1.2);
  return Math.max(h, -3.2);
}

export function buildTerrain() {
  const s = S();
  const n = s.flat ? 110 : 190;
  const geo = new THREE.PlaneGeometry(240, 240, n, n);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const c = new THREE.Color();
  const sand = new THREE.Color(s.sand), grass = new THREE.Color(s.grass), cliff = new THREE.Color(s.cliff), deep = new THREE.Color(s.deep);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    if (h < -0.3) c.copy(sand).lerp(deep, Math.min(1, (-h - 0.3) / 2));
    else if (h < 0.9) c.copy(sand);
    else if (h < 1.7) c.copy(sand).lerp(cliff, (h - 0.9) / 0.8);
    else if (h < 2.6) c.copy(cliff).lerp(grass, (h - 1.7) / 0.9);
    else c.copy(grass);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = mat("#ffffff", { vertexColors: true });
  return shadow(new THREE.Mesh(geo, m), false, true);
}

export function buildWater() {
  const s = S();
  const geo = new THREE.PlaneGeometry(220, 220, s.flat ? 40 : 64, s.flat ? 40 : 64);
  geo.rotateX(-Math.PI / 2);
  const extra = { transparent: true, opacity: s.mat === "toon2" ? 0.92 : 0.8 };
  if (s.mat === "flat" || s.mat === "clay") extra.emissive = new THREE.Color(s.water).multiplyScalar(s.mat === "flat" ? 0.45 : 0.15);
  const m = mat(s.water, extra);
  const mesh = shadow(new THREE.Mesh(geo, m), false, true);
  mesh.userData.base = geo.attributes.position.array.slice();
  return mesh;
}

export function updateWater(mesh, t) {
  const pos = mesh.geometry.attributes.position;
  const base = mesh.userData.base;
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3], z = base[i * 3 + 2];
    pos.array[i * 3 + 1] = Math.sin(x * 0.18 + t * 0.9) * 0.12 + Math.cos(z * 0.22 + t * 0.7) * 0.1;
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

// ---------- Props ----------
export function rock(r, seed, color) {
  const geo = S().flat ? new THREE.IcosahedronGeometry(r, 1) : new THREE.SphereGeometry(r, 14, 10);
  geo.deleteAttribute('uv');
  const rnd = rand(seed);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.9 + 0.12 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 - seed);
    p.setXYZ(i, x * k, y * k * 0.7, z * k);
  }
  geo.computeVertexNormals();
  return outline(shadow(new THREE.Mesh(geo, mat(color || S().rock))), 1.035);
}

export function cypress(seed) {
  const s = S();
  const g = new THREE.Group();
  const trunk = outline(shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 3.2, seg(8)), mat(s.trunk))), 1.08);
  trunk.position.y = 1.5;
  trunk.rotation.z = 0.25;
  g.add(trunk);
  const rnd = rand(seed);
  for (let i = 0; i < 4; i++) {
    const blob = outline(shadow(new THREE.Mesh(new THREE.SphereGeometry(1, seg(14), seg(10)), mat(s.cypress))), 1.05);
    blob.scale.set(2.2 + rnd() * 0.8, 0.75 + rnd() * 0.3, 1.6 + rnd() * 0.6);
    blob.position.set(-0.9 - i * 0.6 + rnd() * 0.5, 3.0 + i * 0.25 + rnd() * 0.3, (rnd() - 0.5) * 1.2);
    g.add(blob);
  }
  return g;
}

export function lighthouse() {
  const s = S();
  const g = new THREE.Group();
  const tower = outline(shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.6, 7, seg(20)), mat(s.lh))), 1.04);
  tower.position.y = 3.5;
  g.add(tower);
  // Red bands sit just outside the tapered tower at both their edges, so the two colors
  // never share a surface (that flickered and clipped). The tower's radius at height y
  // runs from 1.6 at the base to 1.05 at the top.
  const towerRadius = (y) => 1.6 - (y / 7) * 0.55;
  for (const y of [1.6, 4.0]) {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(towerRadius(y + 0.45) + 0.07, towerRadius(y - 0.45) + 0.07, 0.9, seg(20)),
      mat(s.lhBand, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    band.position.y = y;
    g.add(band);
  }
  const gallery = outline(new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.25, seg(20)), mat(s.ink === "#1d1b2e" ? "#3a3550" : s.ink)), 1.03);
  gallery.position.y = 7.1;
  g.add(gallery);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.1, seg(16)),
    new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe9a8").multiplyScalar(0.7 + s.glow * 0.3) }));
  lamp.position.y = 7.8;
  g.add(lamp);
  const roof = outline(shadow(new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.1, seg(16)), mat(s.roof))), 1.05);
  roof.position.y = 8.9;
  g.add(roof);
  if (s.glow > 1) {
    const light = new THREE.PointLight("#ffd99a", 30, 40, 1.6);
    light.position.y = 7.8;
    g.add(light);
  }
  // Keeper's cottage
  const house = outline(shadow(new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 2.2), mat(s.lh))), 1.04);
  house.position.set(3.3, 0.9, 0.6); // clear of the tower's base (radius 1.6)
  g.add(house);
  const roofGeo = new THREE.CylinderGeometry(0.01, 1.7, 1.2, 4, 1);
  roofGeo.rotateY(Math.PI / 4);
  const hroof = outline(shadow(new THREE.Mesh(roofGeo, mat(s.roof))), 1.05);
  hroof.scale.set(1.1, 1, 0.95);
  hroof.position.set(3.3, 2.4, 0.6);
  g.add(hroof);
  return g;
}

export function pier() {
  const s = S();
  const g = new THREE.Group();
  const deck = outline(shadow(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 12), mat(s.wood))), 1.02);
  deck.position.set(0, 1.0, 6);
  g.add(deck);
  for (let z = 0.5; z <= 12; z += 2.2) {
    for (const x of [-1.0, 1.0]) {
      const post = outline(shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.6, seg(8)), mat(s.trunk))), 1.12);
      post.position.set(x, -0.6, z);
      g.add(post);
    }
  }
  // Fish bucket at the end
  const bucket = outline(shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.36, 0.7, seg(14), 1, true),
    mat(s.lhBand, { side: THREE.DoubleSide }))), 1.06);
  bucket.position.set(0.5, 1.48, 11.2);
  g.add(bucket);
  for (let i = 0; i < 3; i++) {
    const fish = outline(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, seg(8)), mat("#c7d3dc")), 1.12);
    fish.position.set(0.5 + (i - 1) * 0.15, 1.85, 11.2 + (i - 1) * 0.08);
    fish.rotation.z = (i - 1) * 0.35;
    g.add(fish);
  }
  return g;
}

export function kelpStrand(seed) {
  const s = S();
  const g = new THREE.Group();
  const rnd = rand(seed);
  const segs = [];
  let parent = g;
  const color = s.mat === "flat" ? "#6b7a3a" : s.mat === "toon2" ? "#2f6f6a" : "#7a9a4a";
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, seg(8), seg(6)), mat(color));
    leaf.scale.set(0.12, 0.42, 0.22);
    leaf.position.y = 0.4;
    const joint = new THREE.Group();
    joint.position.y = i === 0 ? 0 : 0.72;
    joint.add(leaf);
    parent.add(joint);
    segs.push(joint);
    parent = joint;
  }
  g.userData.segs = segs;
  g.userData.phase = rnd() * 6;
  return g;
}

export function buoy(color, i) {
  const s = S();
  const g = new THREE.Group();
  const body = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 1.4, seg(14)), mat("#f4f1ea")), 1.05);
  body.position.y = 0.4;
  g.add(body);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.4, seg(14)), mat(color));
  stripe.position.y = 0.45;
  g.add(stripe);
  const top = outline(new THREE.Mesh(new THREE.SphereGeometry(0.35, seg(12), seg(8)), mat(color)), 1.08);
  top.position.y = 1.35;
  g.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.09, 8, seg(40)),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.8 + s.glow * 0.4), transparent: true, opacity: 0.85 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  g.add(ring);
  g.userData.ring = ring;
  g.userData.phase = i * 1.7;
  return g;
}

export function starfish(color) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const arm = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 5), mat(color));
    arm.rotation.z = Math.PI / 2;
    arm.position.x = 0.18;
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 5) * Math.PI * 2;
    pivot.add(arm);
    g.add(pivot);
  }
  return g;
}

// ---------- Pic ----------
function ellipsoid(sx, sy, sz, color, segs = 24) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg(segs), seg(Math.round(segs * 0.7))), mat(color));
  m.scale.set(sx, sy, sz);
  return shadow(m);
}

function eye(r) {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: "#15161a" }));
  g.add(ball);
  const shine = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  shine.position.set(r * 0.35, r * 0.4, r * 0.75);
  g.add(shine);
  return g;
}

function whiskers(g, y, z, spread) {
  const m = new THREE.MeshBasicMaterial({ color: "#3b3b3b" });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 4), m);
      w.rotation.z = side * (Math.PI / 2 - 0.15 + i * 0.15);
      w.position.set(side * (spread + 0.16), y - 0.02 + i * 0.03, z);
      g.add(w);
    }
  }
}

export function buildPic(kind) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // bobs and pitches
  root.add(body);
  const parts = { body, flippers: [], tail: [], eyes: [] };

  if (kind === "bean") {
    const c = "#5e7896";
    const egg = outline(ellipsoid(0.72, 0.85, 0.95, c, 44), 1.04);
    egg.position.set(0, 0.85, 0);
    body.add(egg);
    const belly = ellipsoid(0.52, 0.52, 0.42, "#c9d6e3", 40);
    belly.position.set(0, 0.62, 0.56);
    body.add(belly);
    const snout = outline(ellipsoid(0.2, 0.14, 0.14, "#c9d6e3", 16), 1.08);
    snout.position.set(0, 1.12, 0.9);
    body.add(snout);
    const nose = ellipsoid(0.06, 0.045, 0.04, "#1c1c22", 10);
    nose.position.set(0, 1.18, 1.02);
    body.add(nose);
    for (const sx of [-1, 1]) {
      const e = eye(0.07);
      e.position.set(sx * 0.24, 1.33, 0.83);
      body.add(e);
      parts.eyes.push(e);
    }
    whiskers(body, 1.1, 0.96, 0.12);
    const scarf = outline(new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 8, seg(40)), mat("#e04848")), 1.08);
    scarf.rotation.x = Math.PI / 2 + 0.12;
    scarf.scale.set(1, 1.38, 1);
    scarf.position.set(0, 1.0, 0.0);
    body.add(scarf);
    const bib = outline(new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.5, 3), mat("#e04848")), 1.06);
    bib.scale.set(1, 1, 0.35);
    bib.rotation.set(-0.35, Math.PI, Math.PI);
    bib.position.set(0, 0.84, 0.95);
    body.add(bib);
    for (let i = 0; i < 3; i++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: "#fff4e6" }));
      dot.position.set((i - 1) * 0.08, 0.92 - Math.abs(i - 1) * 0.03, 1.02);
      body.add(dot);
    }
    for (const sx of [-1, 1]) {
      const f = outline(ellipsoid(0.1, 0.06, 0.3, c, 14), 1.1);
      f.position.set(sx * 0.62, 0.25, 0.35);
      f.rotation.y = sx * 0.5;
      body.add(f);
      parts.flippers.push(f);
      const t = outline(ellipsoid(0.1, 0.05, 0.26, c, 12), 1.1);
      t.position.set(sx * 0.16, 0.12, -0.95);
      t.rotation.y = sx * 0.4;
      body.add(t);
      parts.tail.push(t);
    }
    return { root, parts, height: 1.8 };
  }

  const pup = kind === "pup";
  const c = pup ? "#f3ece1" : "#8f979d";
  const belly = pup ? "#fffaf2" : "#c4c8c8";
  const torso = outline(ellipsoid(pup ? 0.72 : 0.68, pup ? 0.6 : 0.55, pup ? 0.98 : 1.15, c, 28), 1.04);
  torso.position.set(0, 0.6, 0);
  body.add(torso);
  const under = ellipsoid(0.5, 0.3, 0.8, belly, 20);
  under.position.set(0, 0.32, 0.1);
  body.add(under);
  const hr = pup ? 0.58 : 0.5;
  const head = outline(ellipsoid(hr, hr * 0.95, hr * 0.95, c, 26), 1.05);
  head.position.set(0, 1.05 + (pup ? 0.05 : 0), 0.82);
  body.add(head);
  const snout = outline(ellipsoid(0.3, 0.2, 0.24, belly, 18), 1.07);
  snout.position.set(0, 0.92 + (pup ? 0.04 : 0), 1.2 + (pup ? 0.06 : 0));
  body.add(snout);
  const nose = ellipsoid(0.08, 0.055, 0.05, "#1c1c22", 10);
  nose.position.set(0, 1.03 + (pup ? 0.04 : 0), 1.42 + (pup ? 0.06 : 0));
  body.add(nose);
  const er = pup ? 0.13 : 0.1;
  for (const sx of [-1, 1]) {
    const e = eye(er);
    e.position.set(sx * (pup ? 0.24 : 0.21), 1.2 + (pup ? 0.06 : 0), 1.18 + (pup ? 0.04 : 0));
    body.add(e);
    parts.eyes.push(e);
    if (pup) {
      const blush = ellipsoid(0.09, 0.05, 0.03, "#f6a9a9", 10);
      blush.position.set(sx * 0.34, 1.0, 1.24);
      blush.rotation.y = sx * 0.6;
      body.add(blush);
    }
  }
  whiskers(body, 0.95 + (pup ? 0.04 : 0), 1.32 + (pup ? 0.06 : 0), 0.2);
  if (!pup) {
    const rnd = rand(7);
    for (let i = 0; i < 26; i++) {
      const u = rnd() * Math.PI * 2, v = rnd() * 0.9 + 0.15;
      const sp = ellipsoid(0.06 + rnd() * 0.04, 0.012, 0.05 + rnd() * 0.04, "#5d646a", 8);
      const nx = Math.cos(u) * Math.sin(v), ny = Math.cos(v), nz = Math.sin(u) * Math.sin(v);
      sp.position.set(nx * 0.665, 0.6 + ny * 0.54, nz * 1.13);
      sp.lookAt(sp.position.clone().add(new THREE.Vector3(nx, ny, nz)));
      sp.rotateX(Math.PI / 2);
      body.add(sp);
    }
    for (let i = 0; i < 8; i++) {
      const u = rnd() * Math.PI * 2, v = rnd() * 1.1 + 0.2;
      const sp = ellipsoid(0.04, 0.015, 0.04, "#5d646a", 8);
      const nx = Math.cos(u) * Math.sin(v) * 0.5, ny = Math.cos(v) * 0.48, nz = Math.sin(u) * Math.sin(v) * 0.5;
      if (nz > 0.25) continue;
      sp.position.set(nx, 1.05 + ny, 0.82 + nz);
      sp.lookAt(sp.position.clone().add(new THREE.Vector3(nx, ny, nz)));
      sp.rotateX(Math.PI / 2);
      body.add(sp);
    }
  }
  for (const sx of [-1, 1]) {
    const f = outline(ellipsoid(0.12, 0.06, 0.32, c, 14), 1.1);
    f.position.set(sx * 0.58, 0.22, 0.5);
    f.rotation.y = sx * 0.6;
    body.add(f);
    parts.flippers.push(f);
    const t = outline(ellipsoid(0.13, 0.05, 0.32, c, 12), 1.1);
    t.position.set(sx * 0.17, 0.35, -1.2);
    t.rotation.y = sx * 0.45;
    body.add(t);
    parts.tail.push(t);
  }
  return { root, parts, height: 1.6 };
}

export function skyTexture(top, bottom) {
  const cv = document.createElement("canvas");
  cv.width = 2; cv.height = 256;
  const ctx = cv.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

