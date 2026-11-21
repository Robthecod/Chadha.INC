"use strict";

/**
 * Standalone replacement for the Vite dev-only middleware in vite.config.ts.
 *
 * It serves the built SPA from `dist/` and implements the same
 * `/__local-data/*` endpoints, so the packaged desktop app and any other
 * device on the same network read and write one shared workspace file.
 */

const http = require("node:http");
const fs = require("node:fs/promises");
const fssync = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomUUID } = require("node:crypto");

const STATE_ENDPOINT = "/__local-data/state";
const PHOTO_ENDPOINT = "/__local-data/photos";
const MAX_STATE_BYTES = 32 * 1024 * 1024;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const PHOTO_TYPES = {
  "image/jpeg": { extension: "jpg", signature: [0xff, 0xd8, 0xff] },
  "image/png": { extension: "png", signature: [0x89, 0x50, 0x4e, 0x47] },
  "image/webp": { extension: "webp", signature: [0x52, 0x49, 0x46, 0x46] },
};

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) throw new Error("The request body is too large.");
    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

function matchesSignature(buffer, signature) {
  if (!signature) return true;
  if (buffer.length < signature.length) return false;
  return signature.every((byte, index) => buffer[index] === byte);
}

/**
 * @param {{ distDir: string, dataDir: string }} options
 */
function createLocalServer({ distDir, dataDir }) {
  const stateFile = path.join(dataDir, "local-state.json");
  const photoDir = path.join(dataDir, "product-photos");

  async function handleApi(request, response, pathname) {
    if (pathname === PHOTO_ENDPOINT) {
      if (request.method !== "POST") {
        response.setHeader("allow", "POST");
        sendJson(response, 405, { error: "Method not allowed." });
        return true;
      }

      const contentType = String(request.headers["content-type"] || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      const photoType = PHOTO_TYPES[contentType];
      if (!photoType) {
        sendJson(response, 415, { error: "Upload a JPG, PNG or WebP image." });
        return true;
      }

      let body;
      try {
        body = await readBody(request, MAX_PHOTO_BYTES);
      } catch {
        sendJson(response, 413, { error: "The image is larger than 8 MB." });
        return true;
      }

      if (body.length === 0 || !matchesSignature(body, photoType.signature)) {
        sendJson(response, 400, { error: "The uploaded file is not a valid image." });
        return true;
      }

      const fileName = `${randomUUID()}.${photoType.extension}`;
      try {
        await fs.mkdir(photoDir, { recursive: true });
        await fs.writeFile(path.join(photoDir, fileName), body);
        sendJson(response, 201, { url: `${PHOTO_ENDPOINT}/${fileName}` });
      } catch {
        sendJson(response, 500, { error: "The product photo could not be saved." });
      }
      return true;
    }

    if (pathname.startsWith(`${PHOTO_ENDPOINT}/`)) {
      const name = pathname.slice(PHOTO_ENDPOINT.length + 1);

      if (!/^[A-Za-z0-9-]+\.(jpg|jpeg|png|webp)$/.test(name)) {
        sendJson(response, 404, { error: "Photo not found." });
        return true;
      }

      const target = path.join(photoDir, path.basename(name));

      if (request.method === "GET") {
        try {
          const file = await fs.readFile(target);
          response.writeHead(200, {
            "content-type": CONTENT_TYPES[path.extname(name).toLowerCase()] || "application/octet-stream",
            "cache-control": "public, max-age=31536000, immutable",
          });
          response.end(file);
        } catch {
          sendJson(response, 404, { error: "Photo not found." });
        }
        return true;
      }

      if (request.method === "DELETE") {
        try {
          await fs.rm(target, { force: true });
          response.writeHead(204);
          response.end();
        } catch {
          sendJson(response, 500, { error: "The product photo could not be removed." });
        }
        return true;
      }

      response.setHeader("allow", "GET, DELETE");
      sendJson(response, 405, { error: "Method not allowed." });
      return true;
    }

    if (pathname !== STATE_ENDPOINT) return false;

    if (request.method === "GET") {
      try {
        const raw = await fs.readFile(stateFile, "utf8");
        response.writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        response.end(raw);
      } catch (error) {
        if (error && error.code === "ENOENT") {
          sendJson(response, 404, { error: "No local workspace has been saved yet." });
        } else {
          sendJson(response, 500, { error: "The local workspace file could not be read." });
        }
      }
      return true;
    }

    if (request.method === "PUT") {
      let raw;
      try {
        raw = (await readBody(request, MAX_STATE_BYTES)).toString("utf8");
      } catch (error) {
        sendJson(response, 413, {
          error: error instanceof Error ? error.message : "The request body is too large.",
        });
        return true;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        sendJson(response, 400, { error: "The workspace payload is not valid JSON." });
        return true;
      }

      if (typeof parsed.version !== "number") {
        sendJson(response, 400, { error: "The workspace payload has no schema version." });
        return true;
      }

      const temporary = `${stateFile}.${process.pid}.tmp`;
      try {
        await fs.mkdir(path.dirname(stateFile), { recursive: true });
        await fs.writeFile(temporary, raw, "utf8");
        try {
          await fs.rename(temporary, stateFile);
        } catch {
          // Windows can refuse to replace a file that is momentarily open.
          await fs.rm(stateFile, { force: true });
          await fs.rename(temporary, stateFile);
        }
        response.writeHead(204);
        response.end();
      } catch {
        await fs.rm(temporary, { force: true }).catch(() => undefined);
        sendJson(response, 500, { error: "The local workspace file could not be written." });
      }
      return true;
    }

    if (request.method === "DELETE") {
      try {
        await fs.rm(stateFile, { force: true });
        response.writeHead(204);
        response.end();
      } catch {
        sendJson(response, 500, { error: "The local workspace file could not be removed." });
      }
      return true;
    }

    response.setHeader("allow", "GET, PUT, DELETE");
    sendJson(response, 405, { error: "Method not allowed." });
    return true;
  }

  async function serveStatic(response, pathname) {
    const clean = decodeURIComponent(pathname.split("?")[0]);
    const resolved = path.normalize(path.join(distDir, clean));

    // Never escape the build directory.
    const inside = resolved === distDir || resolved.startsWith(distDir + path.sep);
    const candidate = inside && fssync.existsSync(resolved) && fssync.statSync(resolved).isFile()
      ? resolved
      : path.join(distDir, "index.html");

    try {
      const file = await fs.readFile(candidate);
      const isHtml = candidate.endsWith(".html");
      response.writeHead(200, {
        "content-type": CONTENT_TYPES[path.extname(candidate).toLowerCase()] || "application/octet-stream",
        "cache-control": isHtml ? "no-store" : "public, max-age=31536000, immutable",
      });
      response.end(file);
    } catch {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end("The application files are missing. Reinstall Chadha INC ERP.");
    }
  }

  const server = http.createServer((request, response) => {
    const pathname = request.url ? new URL(request.url, "http://localhost").pathname : "/";

    if (pathname.startsWith("/__local-data/")) {
      handleApi(request, response, pathname).catch(() => {
        sendJson(response, 500, { error: "Unexpected server error." });
      });
      return;
    }

    serveStatic(response, pathname).catch(() => {
      response.writeHead(500);
      response.end();
    });
  });

  /**
   * IPv4 addresses another device could actually reach, best first.
   *
   * Windows lists virtual adapters (Mobile Hotspot 192.168.137.1, Hyper-V,
   * VMware, VirtualBox, WSL) before the real Wi-Fi/Ethernet one, so a naive
   * "first address" pick hands the user an unreachable URL.
   */
  function lanAddresses() {
    const VIRTUAL_NAME = /vethernet|hyper-v|vmware|virtualbox|wsl|loopback|tailscale|zerotier|docker|npcap|tap-/i;
    const candidates = [];

    for (const [name, entries] of Object.entries(os.networkInterfaces())) {
      for (const entry of entries || []) {
        if (entry.family !== "IPv4" || entry.internal) continue;
        if (entry.address.startsWith("169.254.")) continue; // link-local
        if (entry.address.startsWith("192.168.137.")) continue; // Windows hotspot / ICS
        if (VIRTUAL_NAME.test(name)) continue;
        candidates.push({ name, address: entry.address });
      }
    }

    const score = ({ address }) => {
      if (address.startsWith("192.168.")) return 0;
      if (address.startsWith("10.")) return 1;
      const second = Number(address.split(".")[1]);
      if (address.startsWith("172.") && second >= 16 && second <= 31) return 2;
      return 3;
    };

    candidates.sort((a, b) => score(a) - score(b));

    // Last resort: if every adapter was filtered out, fall back to anything.
    if (candidates.length === 0) {
      for (const entries of Object.values(os.networkInterfaces())) {
        for (const entry of entries || []) {
          if (entry.family === "IPv4" && !entry.internal) candidates.push({ name: "", address: entry.address });
        }
      }
    }

    return candidates.map((entry) => entry.address);
  }

  return {
    server,
    stateFile,
    photoDir,
    lanAddresses,
    listen({ port = 4317, host = "0.0.0.0" } = {}) {
      return new Promise((resolve, reject) => {
        const onError = (error) => reject(error);
        server.once("error", onError);
        server.listen(port, host, () => {
          server.removeListener("error", onError);
          resolve(server.address());
        });
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

module.exports = { createLocalServer };
