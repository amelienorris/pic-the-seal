import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteTarget, verifySite, stampFor, compactResult } from "../js/verify.js";

const NETWORK = readFileSync(new URL("../pic_the_seal.network.json", import.meta.url), "utf8");
const MANIFEST = { brand: "Pic", networks: [{ name: "pic_the_seal", front_man: "pic", hocon: "./pic_the_seal.network.json" }] };

/** A fake site: path -> {status, body, cors}. Records what was asked. */
function fakeSite(files) {
  const asked = [];
  const impl = async (url, opts) => {
    asked.push({ url, opts });
    const f = files[new URL(url).pathname];
    if (!f) return { ok: false, status: 404, headers: new Map(), text: async () => "" };
    const headers = new Map();
    if (f.cors !== false) headers.set("access-control-allow-origin", f.cors || "*");
    const body = typeof f.body === "string" ? f.body : JSON.stringify(f.body);
    return { ok: (f.status || 200) === 200, status: f.status || 200, headers, text: async () => body };
  };
  impl.asked = asked;
  return impl;
}

const healthy = () => ({ "/app/agent-manifest.json": { body: MANIFEST }, "/app/pic_the_seal.network.json": { body: NETWORK } });

test("a healthy site passes all four checks, from a folder or a network address", async () => {
  for (const address of ["https://s.example/app/", "https://s.example/app/pic_the_seal", "https://s.example/app/agent-manifest.json"]) {
    const r = await verifySite(address, { fetch: fakeSite(healthy()), origin: "https://caller.example" });
    assert.equal(r.ok, true, `${address}: ${r.note}`);
    assert.equal(r.front_man, "pic");
    assert.equal(stampFor(r).label, "SHIPSHAPE");
  }
});

test("the check sends no cookies, no key and no visitor words", async () => {
  const f = fakeSite(healthy());
  await verifySite("https://s.example/app/", { fetch: f, origin: "https://caller.example" });
  for (const { opts } of f.asked) {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.body, undefined);
    assert.deepEqual(Object.keys(opts.headers || {}), ["Origin"]);
  }
});

test("a manifest other sites can't read fails the CORS check", async () => {
  const files = healthy();
  files["/app/agent-manifest.json"].cors = false;
  const r = await verifySite("https://s.example/app/", { fetch: fakeSite(files), origin: "https://caller.example" });
  assert.equal(r.ok, false);
  assert.equal(r.checks.cors.ok, false);
  assert.equal(stampFor(r).label, "NEEDS A LOOK");
});

test("a broken network file or a missing front agent is caught", async () => {
  const bad = healthy();
  bad["/app/pic_the_seal.network.json"].body = "{ this is not";
  assert.equal((await verifySite("https://s.example/app/", { fetch: fakeSite(bad) })).checks.network.ok, false);

  const wrongFront = healthy();
  wrongFront["/app/agent-manifest.json"].body = { networks: [{ ...MANIFEST.networks[0], front_man: "walrus" }] };
  const r = await verifySite("https://s.example/app/", { fetch: fakeSite(wrongFront) });
  assert.equal(r.checks.front.ok, false);
  assert.match(r.note, /walrus/);
});

test("no site, plain http and odd addresses get a plain answer", async () => {
  const none = await verifySite("https://gone.example/", { fetch: fakeSite({}) });
  assert.equal(none.ok, false);
  assert.equal(stampFor(none).label, "NO ANSWER");
  assert.ok(siteTarget("http://partner.example/").error);
  assert.ok(siteTarget("not a url").error);
  assert.equal(siteTarget("http://localhost:8080/").manifestUrl, "http://localhost:8080/agent-manifest.json");
  const thrown = await verifySite("https://s.example/", { fetch: async () => { throw new TypeError("Failed to fetch"); } });
  assert.match(thrown.note, /CORS/);
});

test("the saved copy keeps only short facts", async () => {
  const r = await verifySite("https://s.example/app/", { fetch: fakeSite(healthy()), now: () => new Date("2026-12-07T00:00:00Z") });
  assert.deepEqual(compactResult(r), {
    address: "https://s.example/app/",
    checked_at: "2026-12-07T00:00:00.000Z",
    ok: true,
    network: "pic_the_seal",
    front_man: "pic",
    checks: { manifest: true, cors: true, network: true, front: true },
    note: "Manifest, network and front agent all check out.",
  });
});
