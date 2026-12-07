// Local development server for Pic's Cove and his neighbor islands, as two separate sites.
//
//   npm run dev        # Pic on http://localhost:8080, the islands on http://127.0.0.1:8101
//
// The committed files name the islands by their hosted URLs (islands/islands.json). Here
// every JSON file Pic's site serves has that hosted origin swapped for the local islands
// server, so a trip goes cross-origin on this computer exactly as it will once hosted,
// consent card included, and nothing in the repo changes. Only for this computer: it
// listens on 127.0.0.1 and sends no-store, so nothing is cached between runs.
import http from "node:http";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = await realpath(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const ISLANDS = JSON.parse(await readFile(path.join(ROOT, "islands", "islands.json"), "utf8"));
const PIC_PORT = Number(process.env.PIC_PORT || 8080);
const ISLAND_PORT = Number(process.env.ISLAND_PORT || 8101);
const LOCAL_ISLAND_ORIGIN = `http://127.0.0.1:${ISLAND_PORT}`;
const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".hocon": "text/plain; charset=utf-8",
};

/**
 * Serve files from one folder.
 *
 * :param folder: Real path of the folder to serve.
 * :param prefix: URL path prefix that maps to the folder.
 * :param rewrite: Function that may change a JSON body before it is sent.
 */
function site(folder, prefix, rewrite) {
  return async (req, res) => {
    const send = (status, headers, body) => {
      res.writeHead(status, { "Cache-Control": "no-store", ...headers });
      res.end(req.method === "HEAD" ? "" : body);
    };
    if (req.method === "OPTIONS") return send(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, "");
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, {}, "Method not allowed");
    let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!urlPath.startsWith(prefix)) return send(404, {}, "Not found");
    urlPath = urlPath.slice(prefix.length - 1);
    if (urlPath.endsWith("/")) urlPath += "index.html";
    let file;
    try {
      file = await realpath(path.join(folder, urlPath));
    } catch {
      return send(404, {}, "Not found");
    }
    if (file !== folder && !file.startsWith(folder + path.sep)) return send(404, {}, "Not found");
    let body;
    try {
      body = await readFile(file);
    } catch {
      return send(404, {}, "Not found");
    }
    const ext = path.extname(file).toLowerCase();
    const headers = { "Content-Type": TYPES[ext] || "application/octet-stream" };
    if (ext === ".json") {
      headers["Access-Control-Allow-Origin"] = "*";
      body = rewrite(body.toString("utf8"));
    }
    if (urlPath === "/runtime/sandbox-worker.js") headers["Content-Security-Policy"] = WORKER_CSP;
    send(200, headers, body);
  };
}

const toLocal = (text) => text.split(ISLANDS.hosted_origin).join(LOCAL_ISLAND_ORIGIN);
http.createServer(site(ROOT, "/", toLocal)).listen(PIC_PORT, "127.0.0.1");
http.createServer(site(await realpath(path.join(ROOT, "islands")), ISLANDS.path, (t) => t)).listen(ISLAND_PORT, "127.0.0.1");
console.log(`Pic's Cove:  http://localhost:${PIC_PORT}/   (add ?llm=ollama to use Ollama)`);
console.log(`Islands:     ${LOCAL_ISLAND_ORIGIN}${ISLANDS.path}  (standing in for ${ISLANDS.hosted_origin})`);
