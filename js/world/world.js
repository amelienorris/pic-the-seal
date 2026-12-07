// The 3D cove and Pic's body: scene, places, movement, animations, camera and labels.
// Pic's "mind" (where to go and why) lives in js/app.js and in the agent network. This
// file only moves the body where it is told and reports what happened.
import * as THREE from "three";
import { OrbitControls } from "../../vendor/three/OrbitControls.js";
import * as C from "./cove.js";
import { LOTS, buildDesign, lotY } from "./buildings.js";
import { ISLANDS } from "./islands.js";

/** Places Pic can go. Ids are what the agent's website_go_to_place tool takes. */
export const PLACES = {
  beach: { name: "Back beach", x: 2, z: -12.4, about: "Soft sand at the back of the cove. Good for galumphing and people-watching." },
  sunning_rock: { name: "Sunning rock", x: -7, z: 5, about: "A big flat rock out in the cove. Pic's favorite nap spot." },
  tide_pools: { name: "Tide pools", x: -20.4, z: 1.8, about: "Little rock pools with starfish in them." },
  kelp_forest: { name: "Kelp forest", x: -2, z: 16.5, about: "Swaying kelp near the mouth of the cove. Fun to swim through." },
  pier: { name: "Pier and fish bucket", x: 9.9, z: 2.4, about: "The old wooden pier. Visitors leave fish in the bucket at the end." },
  lighthouse: { name: "Lighthouse", x: -19.6, z: -8.8, about: "The striped lighthouse on the bluff, where Pic keeps his journal." },
  cypress_grove: { name: "Cypress grove", x: 11, z: -12.6, about: "Windswept cypress trees on the bluff. Shady and quiet." },
  buoy_lookout: { name: "Buoy lookout", x: 0, z: 24, about: "Open water at the mouth of the cove, where the glowing portal buoys float. Trips to other agentic websites will start here." },
};

export const TRICKS = ["spin", "clap", "wiggle", "splash", "nap"];

const PIER_ORIGIN = new THREE.Vector2(18.5, -4.2);
const PIER_DIR = new THREE.Vector2(-0.79, 0.61).normalize();
const SUN_ROCK = new THREE.Vector2(-7, 5);
const PIC_SCALE = 2.0;

/**
 * Height of the walkable or swimmable surface at a point, and whether Pic swims there.
 *
 * :param x: World x.
 * :param z: World z.
 * :return: {y, swim}
 */
export function surfaceAt(x, z) {
  const px = x - PIER_ORIGIN.x, pz = z - PIER_ORIGIN.y;
  const along = px * PIER_DIR.x + pz * PIER_DIR.y;
  const across = px * -PIER_DIR.y + pz * PIER_DIR.x;
  if (along > -0.5 && along < 12 && Math.abs(across) < 1.1) return { y: 1.13, swim: false };
  const rx = (x - SUN_ROCK.x) / 2.7, rz = (z - SUN_ROCK.y) / 2.1;
  if (rx * rx + rz * rz < 1) return { y: 1.2, swim: false };
  const h = C.heightAt(x, z);
  if (h < -0.15) return { y: -0.42, swim: true };
  return { y: Math.max(h, -0.15), swim: false };
}

/** The cove scene and everything in it. */
export class CoveWorld {
  /**
   * :param container: Element the canvas goes in.
   * :param opts: {style, pic, hour, onArrive(placeId), onIdle(), onPlaceClick(placeId), onFrame()}
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.style = opts.style || "picturebook";
    this.picKind = opts.pic || "harbor";
    this.follow = false;
    this.labels = new Map();
    this.clock = new THREE.Timer();
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute("aria-label", "3D view of Pic's Cove. Pic the seal wanders here.");
    this.renderer.domElement.setAttribute("role", "img");
    container.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 200;
    // Map-style moving: drag (one finger) slides over the ground, scroll or pinch zooms,
    // right-drag (two fingers) turns. Arrow keys pan once the cove has focus.
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.keyPanSpeed = 25;
    this.controls.panSpeed = 0.8;
    this.renderer.domElement.tabIndex = 0;
    this.controls.listenToKeyEvents(this.renderer.domElement);
    /** How far from the middle of the cove the view may wander. Grows if the world does. */
    this.bounds = { radius: 150 };
    this.controls.addEventListener("start", () => {
      this.camGlide = null;
      if (this.follow) {
        this.follow = false;
        this.opts.onFollowChange?.(false);
      }
      this.opts.onCameraMove?.();
    });

    this.labelLayer = document.createElement("div");
    this.labelLayer.className = "place-labels";
    container.append(this.labelLayer);

    this.pic = {
      pos: new THREE.Vector3(PLACES.beach.x, 0, PLACES.beach.z),
      heading: 0,
      mode: "idle", // idle | move | trick | nap | eat
      target: null,
      placeId: "beach",
      idleFor: 0,
      idleLimit: 6,
      trick: null,
      trickT: 0,
      blinkT: 2,
    };

    this.build();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- Building ----------

  build() {
    C.setStyle(this.style);
    const s = C.S();
    const scene = new THREE.Scene();
    this.scene = scene;
    this.skyTop = new THREE.Color(s.sky[0]);
    this.skyBottom = new THREE.Color(s.sky[1]);
    scene.background = C.skyTexture(s.sky[0], s.sky[1]);
    scene.fog = new THREE.Fog(s.fog, 60, 165);
    this.renderer.shadowMap.enabled = s.shadows;

    this.hemi = new THREE.HemisphereLight(s.hemi[0], s.hemi[1], s.hemi[2]);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(s.sun, s.sunI);
    this.sun.position.set(30, 50, 25);
    this.sun.castShadow = s.shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
    scene.add(this.sun);

    scene.add(C.buildTerrain());
    this.water = C.buildWater();
    scene.add(this.water);

    const place = (obj, x, z, yOff = 0, ry = 0) => {
      obj.position.set(x, C.heightAt(x, z) + yOff, z);
      obj.rotation.y = ry;
      scene.add(obj);
      return obj;
    };

    const sunRock = C.rock(2.4, 3);
    sunRock.scale.set(1.3, 0.55, 1.0);
    sunRock.position.set(SUN_ROCK.x, 0.15, SUN_ROCK.y);
    scene.add(sunRock);
    const rnd = C.rand(11);
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI + rnd() * Math.PI * 1.05 - 0.1;
      const r = 20.5 + rnd() * 3;
      const x = C.COVE.x + Math.cos(a) * r, z = C.COVE.y + Math.sin(a) * r;
      if (x > 12 && z < 6 && z > -8) continue;
      if (Math.hypot(x - PLACES.beach.x, z - PLACES.beach.z) < 3) continue;
      place(C.rock(0.5 + rnd() * 0.9, 20 + i), x, z, 0.1, rnd() * 6);
    }
    for (let i = 0; i < 6; i++) place(C.rock(1.2 + rnd(), 50 + i), -30 + i * 12 + rnd() * 3, 22 + rnd() * 3, -0.2);

    this.lighthouseObj = place(C.lighthouse(), -23, -12, -0.1, 0.6);
    place(C.cypress(1), -8, -17, -0.1, 0.3);
    place(C.cypress(2), 13, -16, -0.1, -0.2);
    place(C.cypress(3), 27, -4, -0.1, -0.6);
    place(C.cypress(4), -32, 4, -0.1, 0.9);

    const p = C.pier();
    p.position.set(PIER_ORIGIN.x, 0, PIER_ORIGIN.y);
    p.rotation.y = Math.atan2(PIER_DIR.x, PIER_DIR.y);
    scene.add(p);

    for (const [x, z, r] of [[-21, 0.5, 1.2], [-20.5, 5.2, 0.85], [-23.2, -3.0, 0.75]]) {
      let top = -9;
      for (let a = 0; a < 8; a++) top = Math.max(top, C.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r));
      const shelf = C.rock(r * 1.45, Math.round(x * 7));
      shelf.scale.set(1, 0.5, 1);
      shelf.position.set(x, top - 0.15, z);
      scene.add(shelf);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(r, C.seg(24)), C.mat(s.water, { emissive: new THREE.Color(s.water).multiplyScalar(0.25) }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, top + 0.28, z);
      scene.add(pool);
      const sf = C.starfish(["#f08a5d", "#e5566f", "#f6c35b"][Math.floor(Math.abs(x + z)) % 3]);
      sf.position.set(x + r * 0.95, top + 0.35, z + 0.3);
      scene.add(sf);
    }

    this.kelp = [];
    const kr = C.rand(5);
    for (let i = 0; i < 14; i++) {
      const k = C.kelpStrand(100 + i);
      k.position.set(-8 + kr() * 12, -3, 13 + kr() * 7);
      k.scale.setScalar(0.9 + kr() * 0.5);
      scene.add(k);
      this.kelp.push(k);
    }

    this.buoys = [];
    [["#3fb6a8", -17, 29], ["#ef6f8e", 1, 33], ["#f2b84b", 18, 29]].forEach(([c, x, z], i) => {
      const b = C.buoy(c, i);
      b.position.set(x, 0, z);
      scene.add(b);
      this.buoys.push(b);
    });

    this.buildIslands();

    // Stars, shown at night.
    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    const sr = C.rand(99);
    for (let i = 0; i < 400; i++) {
      const a = sr() * Math.PI * 2, e = 0.08 + sr() * 1.2;
      starPos.push(Math.cos(a) * Math.cos(e) * 300, Math.sin(e) * 300, Math.sin(a) * Math.cos(e) * 300);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: "#fff8e0", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }));
    scene.add(this.stars);

    // Pic
    const pic = C.buildPic(this.picKind);
    pic.root.scale.setScalar(PIC_SCALE);
    scene.add(pic.root);
    this.picModel = pic;

    // A fish that appears when a visitor tosses one.
    this.fish = new THREE.Group();
    const fishBody = C.outline(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), C.mat("#c7d3dc")), 1.1);
    fishBody.scale.set(1, 0.6, 2);
    const tail = C.outline(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 4), C.mat("#9fb2c0")), 1.1);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -0.55;
    this.fish.add(fishBody, tail);
    this.fish.visible = false;
    scene.add(this.fish);

    this.buildingGroup = new THREE.Group();
    scene.add(this.buildingGroup);
    this.buildingMeshes = new Map();
    for (const b of this.pendingBuildings || []) this.addBuilding(b, false);

    this.buildLabels();
    this.setTimeOfDay(this.opts.hour ?? pacificHour());
    this.placePicAt(this.pic.placeId);
    this.resetCamera();
  }

  buildLabels() {
    this.labelLayer.textContent = "";
    this.labels.clear();
    for (const [id, p] of Object.entries(PLACES)) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "place-label";
      b.textContent = p.name;
      b.title = `Suggest Pic goes to the ${p.name.toLowerCase()}`;
      b.addEventListener("click", () => this.opts.onPlaceClick?.(id));
      this.labelLayer.append(b);
      const y = surfaceAt(p.x, p.z).y + (id === "lighthouse" ? 11 : id === "cypress_grove" ? 6 : 3.2);
      this.labels.set(id, { el: b, pos: new THREE.Vector3(p.x, y, p.z) });
    }
    for (const [id, island] of Object.entries(ISLANDS)) {
      const a = document.createElement("a");
      a.className = "place-label island-label";
      a.href = island.page;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = `${island.name} ↗`;
      a.title = `${island.name} is another website, with its own agent. Open it in a new tab.`;
      a.style.setProperty("--ink-island", island.ink);
      this.labelLayer.append(a);
      const x = [-24, 0, 24][island.buoy] ?? 0;
      this.labels.set(`island:${id}`, { el: a, pos: new THREE.Vector3(x, 8.5, 96 + (island.buoy === 1 ? 8 : 0)) });
    }
    const bubble = document.createElement("div");
    bubble.className = "pic-bubble";
    bubble.hidden = true;
    bubble.setAttribute("aria-live", "polite");
    this.labelLayer.append(bubble);
    this.bubble = { el: bubble, until: 0 };
    // A thought cloud, for the "How Pic thinks" view: what the agent is doing right now.
    const thought = document.createElement("div");
    thought.className = "pic-thought";
    thought.hidden = true;
    thought.setAttribute("aria-hidden", "true");
    this.labelLayer.append(thought);
    this.thought = { el: thought, until: 0 };
  }

  /**
   * Pic's neighbor islands, far out to sea beyond their portal buoys. They are other
   * websites; these are only their silhouettes on the horizon.
   */
  buildIslands() {
    const mk = (geo, color, k = 1.03) => C.outline(new THREE.Mesh(geo, C.mat(color)), k);
    this.islandMeshes = new Map();
    for (const island of Object.values(ISLANDS)) {
      const g = new THREE.Group();
      const mound = mk(new THREE.CylinderGeometry(7, 11, 3, C.seg(20)), "#f2d49b");
      mound.position.y = 0.6;
      g.add(mound);
      const grass = mk(new THREE.SphereGeometry(6, C.seg(16), 8, 0, Math.PI * 2, 0, Math.PI / 2), "#7fb685");
      grass.scale.y = 0.45;
      grass.position.y = 2.1;
      g.add(grass);
      if (island.id === "tidewater_library") {
        const hull = mk(new THREE.CylinderGeometry(2.4, 2.4, 9, 3), "#c98a55");
        hull.rotation.z = Math.PI / 2;
        hull.rotation.y = 0.3;
        hull.position.set(0, 3.6, 0);
        const mast = mk(new THREE.CylinderGeometry(0.25, 0.25, 6, 6), "#2c3557");
        mast.position.set(0.5, 6.5, 0);
        mast.rotation.z = -0.35;
        g.add(hull, mast);
      } else if (island.id === "gull_market") {
        for (const [x, c] of [[-2.6, "#ef6f8e"], [0, "#f6c35b"], [2.6, "#3fb6a8"]]) {
          const tent = mk(new THREE.ConeGeometry(1.6, 2.6, 4), c);
          tent.position.set(x, 4.2, 0);
          tent.rotation.y = Math.PI / 4;
          g.add(tent);
        }
      } else {
        const tower = mk(new THREE.CylinderGeometry(1.8, 2.2, 3.5, C.seg(14)), "#fbf0dc");
        tower.position.y = 4.4;
        const dome = mk(new THREE.SphereGeometry(1.9, C.seg(14), 8, 0, Math.PI * 2, 0, Math.PI / 2), "#2c3557");
        dome.position.y = 6.1;
        const scope = mk(new THREE.CylinderGeometry(0.35, 0.45, 3, 8), "#f2b84b");
        scope.position.set(0.9, 7.2, 0);
        scope.rotation.z = -0.8;
        g.add(tower, dome, scope);
      }
      const x = [-24, 0, 24][island.buoy] ?? 0;
      g.position.set(x, -0.4, 96 + (island.buoy === 1 ? 8 : 0));
      g.rotation.y = Math.PI + x * 0.01;
      g.scale.setScalar(1.05);
      this.scene.add(g);
      this.islandMeshes.set(island.id, g);
    }
  }

  /** Keep the view's center inside the world, moving the camera with it. */
  clampView() {
    const t = this.controls.target;
    const r = Math.hypot(t.x, t.z - 10);
    const shift = new THREE.Vector3();
    if (r > this.bounds.radius) {
      const k = this.bounds.radius / r;
      shift.set(t.x * k - t.x, 0, (t.z - 10) * k + 10 - t.z);
    }
    if (t.y < 0) shift.y = -t.y;
    if (t.y > 20) shift.y = 20 - t.y;
    if (shift.lengthSq() > 0) {
      t.add(shift);
      this.camera.position.add(shift);
    }
  }

  /** Let the view wander farther, for when Pic's world grows. */
  setBounds(radius) {
    this.bounds.radius = Math.max(60, radius);
    this.controls.maxDistance = Math.max(200, radius * 1.4);
  }

  /** Zoom in (factor below 1) or out (above 1), toward the middle of the view. */
  zoom(factor) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const d = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() * factor));
    this.glideCamera(this.controls.target.clone().add(offset.setLength(d)), this.controls.target.clone());
  }

  /** Glide the camera to a new view over about two seconds. */
  glideCamera(position, target) {
    if (this.reducedMotion) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      return;
    }
    this.camGlide = { t: 0, fromPos: this.camera.position.clone(), fromTarget: this.controls.target.clone(), position, target };
  }

  /** Look out to sea from behind the portal buoys, toward the islands. */
  lookOutToSea() {
    if (this.follow) return;
    this.glideCamera(new THREE.Vector3(0, 30, -16), new THREE.Vector3(0, 0, 50));
  }

  /** Back to the usual view of the cove. */
  lookAtCove() {
    if (this.follow) return;
    const pos = this.camera.position.clone(), target = this.controls.target.clone();
    this.resetCamera();
    const to = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    this.camera.position.copy(pos);
    this.controls.target.copy(target);
    this.glideCamera(to.position, to.target);
  }

  // ---------- Commands from the app ----------

  /** Walk or swim to a place. */
  goTo(placeId) {
    const p = PLACES[placeId];
    if (!p) return false;
    this.pic.atLot = null;
    this.pic.target = { x: p.x, z: p.z, placeId };
    this.pic.mode = "move";
    this.pic.trick = null;
    return true;
  }

  /** Go to a building lot, then run done() on arrival. Pic stands beside the lot. */
  goToLot(lotId, done) {
    const lot = LOTS[lotId];
    if (!lot) return false;
    const toCove = Math.atan2(C.COVE.y - lot.z, C.COVE.x - lot.x);
    this.pic.target = { x: lot.x + Math.cos(toCove) * 4.2, z: lot.z + Math.sin(toCove) * 4.2, placeId: this.pic.placeId, lotId, done };
    this.pic.mode = "move";
    this.pic.trick = null;
    return true;
  }

  /** Where a portal buoy floats, by index (0 teal, 1 pink, 2 mustard). */
  buoyPosition(index) {
    const b = this.buoys?.[index];
    return b ? { x: b.position.x, z: b.position.z - 1.6 } : { x: PLACES.buoy_lookout.x, z: PLACES.buoy_lookout.z };
  }

  /**
   * Swim to a portal buoy and dive through it: Pic is away until surface().
   *
   * :param index: Buoy index.
   * :param name: Where he is going, for the status line.
   * :param done: Called once he has dived through.
   */
  sailTo(index, name, done) {
    const at = this.buoyPosition(index);
    this.pic.atLot = null;
    this.pic.awayName = name;
    this.pic.target = {
      x: at.x, z: at.z, placeId: "buoy_lookout", buoy: index,
      done: () => {
        this.pic.mode = "away";
        this.pic.awayBuoy = index;
        done?.();
      },
    };
    this.pic.mode = "move";
    this.pic.trick = null;
  }

  /** Pop back up through a portal buoy and swim to the lookout. */
  surface(index) {
    const at = this.buoyPosition(index);
    if (this.pic.mode === "away") this.pic.pos.set(at.x, surfaceAt(at.x, at.z).y, at.z);
    this.pic.awayBuoy = null;
    this.pic.mode = "idle";
    this.pic.target = null;
    this.goTo("buoy_lookout");
  }

  /** Teleport, used when restoring state. */
  placePicAt(placeId) {
    const p = PLACES[placeId] || PLACES.beach;
    this.pic.pos.set(p.x, surfaceAt(p.x, p.z).y, p.z);
    this.pic.placeId = PLACES[placeId] ? placeId : "beach";
  }

  /** Play a trick. A nap lasts until Pic is told to go somewhere. */
  doTrick(name) {
    if (!TRICKS.includes(name)) return false;
    this.pic.mode = name === "nap" ? "nap" : "trick";
    this.pic.trick = name;
    this.pic.trickT = 0;
    this.pic.target = null;
    return true;
  }

  /** Drop a fish in front of Pic; he eats it. */
  feed() {
    const dir = new THREE.Vector3(Math.sin(this.pic.heading), 0, Math.cos(this.pic.heading));
    const fp = this.pic.pos.clone().addScaledVector(dir, 2.2);
    fp.y = surfaceAt(fp.x, fp.z).y + 2.5;
    this.fish.position.copy(fp);
    this.fish.visible = true;
    this.fishT = 0;
    this.pic.mode = "eat";
    this.pic.trickT = 0;
    this.pic.target = null;
  }

  /** Show a speech bubble above Pic. */
  say(text, seconds = 5) {
    if (!text) return;
    this.bubble.el.textContent = text;
    this.bubble.el.hidden = false;
    this.bubble.until = this.clock.getElapsed() + seconds;
  }

  /** Show a thought cloud above Pic (the agent's current step). Empty text hides it. */
  think(text, seconds = 6) {
    if (!this.thought) return;
    if (!text) {
      this.thought.el.hidden = true;
      return;
    }
    this.thought.el.textContent = text;
    this.thought.el.hidden = false;
    this.thought.until = this.clock.getElapsed() + seconds;
  }

  /**
   * Mark where Pic has decided to go with a pulsing ring on the ground, until he arrives.
   *
   * :param x: World x, or null to clear the mark.
   * :param z: World z.
   * :param ink: Ring color.
   */
  markTarget(x, z, ink = "#ef5b77") {
    if (!this.targetRing) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.75, C.seg(40)), new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.85, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 2;
      this.scene.add(ring);
      this.targetRing = ring;
    }
    const ring = this.targetRing;
    if (x === null || x === undefined) {
      ring.visible = false;
      return;
    }
    ring.material.color.set(ink);
    ring.position.set(x, surfaceAt(x, z).y + 0.08, z);
    ring.visible = true;
    ring.userData.bornAt = this.clock.getElapsed();
  }

  /** Mark a place id or a building lot id. */
  markPlace(id, ink) {
    const p = PLACES[id] || LOTS[id];
    if (p) this.markTarget(p.x, p.z, ink);
  }

  /**
   * Show a building. With grow, Pic does a building dance while it rises part by part.
   *
   * :param record: {id, design}
   */
  addBuilding(record, grow = true) {
    if (!this.buildingGroup) {
      (this.pendingBuildings ||= []).push(record);
      return;
    }
    this.removeBuilding(record.id);
    const lot = LOTS[record.design.lot];
    const g = buildDesign(record.design);
    g.position.set(lot.x, lotY(record.design.lot), lot.z);
    g.rotation.y = Math.atan2(C.COVE.x - lot.x, C.COVE.y - lot.z); // face the cove
    if (lot.floating) {
      const raft = C.outline(C.shadow(new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.4, C.seg(24)), C.mat("#e98e7f"))), 1.02);
      raft.position.y = -0.1;
      g.add(raft);
    }
    this.buildingGroup.add(g);
    this.buildingMeshes.set(record.id, g);
    if (grow) {
      g.userData.parts.forEach((m) => m.scale.setScalar(0.001));
      g.userData.growT = 0;
      this.pic.mode = "build";
      this.pic.trickT = 0;
    }
  }

  removeBuilding(id) {
    const g = this.buildingMeshes?.get(id);
    if (!g) return;
    this.buildingGroup.remove(g);
    g.traverse((o) => { if (o.geometry && !o.userData.isOutline) o.geometry.dispose(); });
    this.buildingMeshes.delete(id);
  }

  setFollow(on) {
    this.follow = on;
    if (!on) this.resetCamera();
    else {
      const t = this.pic.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
      this.camera.position.copy(t).add(new THREE.Vector3(9, 9, 17));
      this.controls.target.copy(t);
    }
  }

  resetCamera() {
    const portrait = this.container.clientWidth < this.container.clientHeight;
    this.controls.target.set(portrait ? -2 : 0, 1, portrait ? 0 : 2);
    if (portrait) this.camera.position.set(-6, 46, 70);
    else this.camera.position.set(-2, 26, 64);
    this.controls.update();
  }

  /** Doing what, where, for the page state. */
  status() {
    const p = this.pic;
    const here = PLACES[p.placeId]?.name || "the cove";
    const swim = surfaceAt(p.pos.x, p.pos.z).swim;
    let doing;
    if (p.mode === "away") doing = `away visiting ${p.awayName || "a neighbor island"}`;
    else if (p.mode === "move" && p.target.buoy !== undefined) doing = `swimming out to the portal buoy for ${p.awayName || "a trip"}`;
    else if (p.mode === "move") doing = p.target.lotId ? `heading to the ${LOTS[p.target.lotId].name.toLowerCase()} to build` : `${swim ? "swimming" : "galumphing"} to the ${PLACES[p.target.placeId].name.toLowerCase()}`;
    else if (p.mode === "build") doing = "building something";
    else if (p.mode === "nap") doing = `napping at the ${here.toLowerCase()}`;
    else if (p.mode === "trick") doing = `doing a ${p.trick}`;
    else if (p.mode === "eat") doing = "eating a fish";
    else if (p.atLot) doing = `admiring his work at the ${LOTS[p.atLot].name.toLowerCase()}`;
    else doing = `${swim ? "floating" : "hanging out"} at the ${here.toLowerCase()}`;
    return { mode: p.mode, place: p.placeId, heading_to: p.target?.placeId || null, doing, swimming: swim };
  }

  /** Day and night from the hour (0 to 24) in the cove's time zone. */
  setTimeOfDay(hour) {
    this.hour = hour;
    const s = C.S();
    // light: 0 at night, 1 in the day; warm: golden hour glow.
    const light = smooth(5.5, 7.5, hour) * (1 - smooth(18.5, 20.5, hour));
    const warm = Math.max(bump(6.5, 1.2, hour), bump(18.6, 1.4, hour));
    const nightTop = new THREE.Color("#141c3a"), nightBottom = new THREE.Color("#33406a");
    const warmTop = new THREE.Color("#6f78b8"), warmBottom = new THREE.Color("#ffbf8a");
    const top = nightTop.clone().lerp(this.skyTop, light).lerp(warmTop, warm * 0.6);
    const bottom = nightBottom.clone().lerp(this.skyBottom, light).lerp(warmBottom, warm * 0.75);
    this.scene.background = C.skyTexture(`#${top.getHexString()}`, `#${bottom.getHexString()}`);
    this.scene.fog.color.copy(bottom);
    this.sun.intensity = s.sunI * (0.15 + 0.85 * light);
    this.sun.color.set(s.sun).lerp(new THREE.Color("#ffb070"), warm * 0.7);
    this.hemi.intensity = s.hemi[2] * (0.35 + 0.65 * light);
    const sunAngle = ((hour - 6) / 12) * Math.PI;
    this.sun.position.set(Math.cos(sunAngle) * -60, 15 + Math.max(0, Math.sin(sunAngle)) * 45, 20);
    this.stars.material.opacity = 1 - light;
    this.isNight = light < 0.3;
  }

  // ---------- Frame loop ----------

  frame() {
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const t = this.clock.getElapsed();
    if (this.lastHourCheck === undefined || t - this.lastHourCheck > 60) {
      this.lastHourCheck = t;
      if (this.opts.hour === undefined) this.setTimeOfDay(pacificHour());
    }
    C.updateWater(this.water, t);
    for (const k of this.kelp) {
      k.userData.segs.forEach((j, i) => {
        j.rotation.z = Math.sin(t * 0.8 + k.userData.phase + i * 0.5) * 0.12;
        j.rotation.x = Math.cos(t * 0.6 + k.userData.phase + i * 0.4) * 0.08;
      });
    }
    for (const b of this.buoys) {
      b.position.y = Math.sin(t * 1.3 + b.userData.phase) * 0.15;
      b.rotation.z = Math.sin(t * 1.1 + b.userData.phase) * 0.08;
      const away = this.pic.mode === "away" && this.pic.awayBuoy === this.buoys.indexOf(b);
      const sc = away ? 1.35 + Math.sin(t * 5) * 0.2 : 1 + Math.sin(t * 2 + b.userData.phase) * 0.08;
      b.userData.ring.scale.set(sc, sc, 1);
    }
    this.updatePic(dt, t);
    this.growBuildings(dt);
    if (this.targetRing?.visible) {
      const age = t - this.targetRing.userData.bornAt;
      const k = 1 + Math.sin(t * 4) * 0.12;
      this.targetRing.scale.set(k, k, k);
      // Hide once Pic stands on it, or after a while.
      const d = Math.hypot(this.pic.pos.x - this.targetRing.position.x, this.pic.pos.z - this.targetRing.position.z);
      if (age > 40 || (age > 1 && d < 1.2 && this.pic.mode !== "move")) this.targetRing.visible = false;
    }
    if (this.camGlide) {
      const g = this.camGlide;
      g.t = Math.min(1, g.t + dt / 2.2);
      const k = g.t * g.t * (3 - 2 * g.t);
      this.camera.position.lerpVectors(g.fromPos, g.position, k);
      this.controls.target.lerpVectors(g.fromTarget, g.target, k);
      if (g.t >= 1) this.camGlide = null;
    }
    if (this.follow) {
      const want = this.pic.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
      const delta = want.clone().sub(this.controls.target).multiplyScalar(0.08);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
    }
    this.controls.update();
    this.clampView();
    this.renderer.render(this.scene, this.camera);
    this.updateLabels(t);
    this.opts.onFrame?.(dt);
  }

  updatePic(dt, t) {
    const p = this.pic;
    const { root, parts } = this.picModel;
    root.visible = p.mode !== "away";
    if (p.mode === "away") return;
    const surf = surfaceAt(p.pos.x, p.pos.z);

    if (p.mode === "move" && p.target) {
      const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z;
      const dist = Math.hypot(dx, dz);
      const speed = surf.swim ? 3.4 : 2.4;
      if (dist < 0.35) {
        const arrived = p.target;
        p.mode = "idle";
        p.placeId = arrived.placeId;
        p.target = null;
        p.idleFor = 0;
        p.idleLimit = 8 + Math.random() * 14;
        p.atLot = arrived.lotId || null;
        if (arrived.lotId) {
          p.heading = Math.atan2(LOTS[arrived.lotId].x - p.pos.x, LOTS[arrived.lotId].z - p.pos.z);
          arrived.done?.();
        } else if (arrived.done) arrived.done();
        else this.opts.onArrive?.(p.placeId);
      } else {
        const step = Math.min(dist, speed * dt);
        p.pos.x += (dx / dist) * step;
        p.pos.z += (dz / dist) * step;
        const want = Math.atan2(dx, dz);
        let d = want - p.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        p.heading += d * Math.min(1, dt * 6);
      }
    }
    const goalY = surfaceAt(p.pos.x, p.pos.z).y;
    p.pos.y += (goalY - p.pos.y) * Math.min(1, dt * 8);
    root.position.copy(p.pos);
    root.rotation.set(0, p.heading, 0);

    // Reset pose
    parts.body.position.set(0, 0, 0);
    parts.body.rotation.set(0, 0, 0);
    parts.flippers.forEach((f) => { f.rotation.x = 0; f.rotation.z = 0; });
    const motion = this.reducedMotion ? 0.3 : 1;

    if (p.mode === "move") {
      if (surf.swim) {
        parts.body.rotation.x = 0.12;
        parts.body.position.y = Math.sin(t * 3) * 0.05;
        parts.flippers.forEach((f, i) => (f.rotation.x = Math.sin(t * 6 + i * Math.PI) * 0.8 * motion));
      } else {
        parts.body.position.y = Math.abs(Math.sin(t * 5)) * 0.16 * motion;
        parts.body.rotation.x = Math.sin(t * 10) * 0.07 * motion;
        parts.flippers.forEach((f, i) => (f.rotation.x = Math.sin(t * 5 + i * Math.PI) * 0.6 * motion));
      }
    } else if (p.mode === "nap") {
      parts.body.rotation.z = 1.25;
      parts.body.position.y = -0.25 + Math.sin(t * 1.2) * 0.02;
    } else if (p.mode === "eat") {
      p.trickT += dt;
      if (this.fish.visible) {
        this.fishT += dt;
        const head = p.pos.clone().add(new THREE.Vector3(Math.sin(p.heading) * 2.2, 0, Math.cos(p.heading) * 2.2));
        this.fish.position.x = head.x;
        this.fish.position.z = head.z;
        this.fish.position.y = Math.max(surfaceAt(head.x, head.z).y + 0.3, this.fish.position.y - dt * 4);
        this.fish.rotation.y += dt * 3;
        if (this.fishT > 0.8) this.fish.visible = false;
      }
      parts.body.rotation.x = -0.25 + Math.sin(p.trickT * 14) * 0.15;
      parts.body.position.y = Math.abs(Math.sin(p.trickT * 7)) * 0.2;
      if (p.trickT > 2) this.endTrick();
    } else if (p.mode === "build") {
      p.trickT += dt;
      parts.body.rotation.z = Math.sin(p.trickT * 14) * 0.12;
      parts.flippers.forEach((f, i) => (f.rotation.z = (i ? -1 : 1) * Math.abs(Math.sin(p.trickT * 10 + i)) * 0.8));
      if (p.trickT > 0.6 + this.growingParts() * 0.25) this.endTrick();
    } else if (p.mode === "trick") {
      p.trickT += dt;
      const k = p.trickT;
      if (p.trick === "spin") parts.body.rotation.y = Math.min(1, k / 1.2) * Math.PI * 2;
      if (p.trick === "clap") parts.flippers.forEach((f, i) => (f.rotation.z = (i ? -1 : 1) * (0.3 + Math.abs(Math.sin(k * 12)) * 0.9)));
      if (p.trick === "wiggle") parts.body.rotation.z = Math.sin(k * 16) * 0.25;
      if (p.trick === "splash") parts.body.position.y = Math.max(0, Math.sin(Math.min(1, k / 1.1) * Math.PI)) * 2.2;
      parts.body.rotation.x = p.trick === "splash" ? -Math.sin(Math.min(1, k / 1.1) * Math.PI) * 0.6 : 0;
      if (k > 1.6) this.endTrick();
    } else {
      // Idle: breathe and look around.
      parts.body.position.y = Math.sin(t * 1.6) * 0.03;
      parts.body.rotation.y = Math.sin(t * 0.5) * 0.25 * motion;
      p.idleFor += dt;
      if (p.idleFor > p.idleLimit) {
        p.idleFor = 0;
        p.idleLimit = 8 + Math.random() * 14;
        this.opts.onIdle?.();
      }
    }
    parts.tail.forEach((f, i) => (f.rotation.x = Math.sin(t * 3 + i) * 0.3 * motion));

    // Blink, or keep eyes shut while napping.
    p.blinkT -= dt;
    let lid = 1;
    if (p.mode === "nap") lid = 0.12;
    else if (p.blinkT < 0) {
      lid = 0.15;
      if (p.blinkT < -0.12) p.blinkT = 2 + Math.random() * 4;
    }
    parts.eyes.forEach((e) => e.scale.set(1, lid, 1));
  }

  growingParts() {
    let n = 0;
    for (const g of this.buildingMeshes.values()) if (g.userData.growT !== undefined) n = Math.max(n, g.userData.parts.length);
    return n;
  }

  growBuildings(dt) {
    for (const g of this.buildingMeshes.values()) {
      if (g.userData.growT === undefined) continue;
      g.userData.growT += dt;
      const parts = g.userData.parts;
      parts.forEach((m, i) => {
        const k = Math.min(1, Math.max(0, (g.userData.growT - i * 0.25) / 0.4));
        const e = k < 1 ? 1 - Math.pow(1 - k, 3) * Math.cos(k * 6) : 1;
        m.scale.setScalar(Math.max(0.001, e));
      });
      if (g.userData.growT > parts.length * 0.25 + 0.5) {
        parts.forEach((m) => m.scale.setScalar(1));
        delete g.userData.growT;
      }
    }
  }

  endTrick() {
    this.pic.mode = "idle";
    this.pic.trick = null;
    this.pic.idleFor = 0;
  }

  updateLabels(t) {
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    const v = new THREE.Vector3();
    for (const [id, { el, pos }] of this.labels) {
      v.copy(pos).project(this.camera);
      const show = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      el.style.display = show ? "" : "none";
      if (show) el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
      el.classList.toggle("here", id === this.pic.placeId && this.pic.mode !== "move" && !this.pic.atLot);
    }
    const b = this.bubble;
    if (!b.el.hidden) {
      if (t > b.until) b.el.hidden = true;
      v.copy(this.pic.pos).add(new THREE.Vector3(0, 3.6, 0)).project(this.camera);
      b.el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
    }
    const th = this.thought;
    if (th && !th.el.hidden) {
      if (t > th.until) th.el.hidden = true;
      // Above and to the left of the speech bubble, so both fit.
      v.copy(this.pic.pos).add(new THREE.Vector3(0, 3.6, 0)).project(this.camera);
      const lift = b.el.hidden ? 0 : b.el.offsetHeight + 14;
      const x = Math.max(((v.x + 1) / 2) * w - 18, th.el.offsetWidth + 8);
      th.el.style.transform = `translate(-100%, -100%) translate(${x}px, ${Math.max(((1 - v.y) / 2) * h - lift, th.el.offsetHeight + 8)}px)`;
    }
  }

  /** Keep the cove centered in the part of the screen the chat panel leaves free. */
  setRightInset(px) {
    this.rightInset = px;
    document.documentElement.style.setProperty("--right-inset", `${px}px`);
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 60 : 40;
    const inset = this.rightInset || 0;
    if (inset > 0 && inset < w * 0.6) this.camera.setViewOffset(w, h, inset / 2, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
}

function smooth(a, b, x) {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}
function bump(center, width, x) {
  const d = Math.abs(x - center) / width;
  return d >= 1 ? 0 : 1 - d * d;
}

/** The hour (with fractions) in Pacific time, where the cove is. */
export function pacificHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(date);
  const get = (type) => Number(parts.find((x) => x.type === type)?.value || 0);
  return get("hour") + get("minute") / 60;
}
