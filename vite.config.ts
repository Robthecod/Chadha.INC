import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const STATE_ENDPOINT = '/__local-data/state';
const PHOTO_ENDPOINT = '/__local-data/photos';
const MAX_STATE_BYTES = 32 * 1024 * 1024;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const STATE_FILE = process.env.LOCAL_DATA_FILE
  ? path.resolve(process.cwd(), process.env.LOCAL_DATA_FILE)
  : path.resolve(__dirname, 'data/local-state.json');
const PHOTO_DIR = process.env.LOCAL_PHOTO_DIR
  ? path.resolve(process.cwd(), process.env.LOCAL_PHOTO_DIR)
  : path.resolve(__dirname, 'data/product-photos');

const PHOTO_TYPES: Record<string, { extension: string; signature?: number[] }> = {
  'image/jpeg': { extension: 'jpg', signature: [0xff, 0xd8, 0xff] },
  'image/png': { extension: 'png', signature: [0x89, 0x50, 0x4e, 0x47] },
  'image/webp': { extension: 'webp', signature: [0x52, 0x49, 0x46, 0x46] },
};

const PHOTO_CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.setHeader('cache-control', 'no-store');
  response.end(JSON.stringify(payload));
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) {
      throw new Error('The request body is too large.');
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

function matchesSignature(buffer: Buffer, signature: number[] | undefined): boolean {
  if (!signature) return true;
  if (buffer.length < signature.length) return false;
  return signature.every((byte, index) => buffer[index] === byte);
}

/**
 * Development-only persistence for the local workspace. The browser writes the
 * same state it used to keep in localStorage to data/local-state.json, so
 * products and transactions survive a server restart, a different browser, or
 * cleared site data. Uploaded product photos are written to
 * data/product-photos and served from the same server. Both folders are
 * gitignored and are never served as static assets.
 */
function localDataFilePlugin(): Plugin {
  const handle = async (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ): Promise<void> => {
    const pathname = request.url ? new URL(request.url, 'http://localhost').pathname : '';

    if (pathname === PHOTO_ENDPOINT) {
      if (request.method !== 'POST') {
        response.setHeader('allow', 'POST');
        sendJson(response, 405, { error: 'Method not allowed.' });
        return;
      }

      const contentType = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      const photoType = PHOTO_TYPES[contentType];
      if (!photoType) {
        sendJson(response, 415, { error: 'Upload a JPG, PNG or WebP image.' });
        return;
      }

      let body: Buffer;
      try {
        body = await readBody(request, MAX_PHOTO_BYTES);
      } catch {
        sendJson(response, 413, { error: 'The image is larger than 8 MB.' });
        return;
      }

      if (body.length === 0 || !matchesSignature(body, photoType.signature)) {
        sendJson(response, 400, { error: 'The uploaded file is not a valid image.' });
        return;
      }

      const fileName = `${randomUUID()}.${photoType.extension}`;
      const target = path.join(PHOTO_DIR, fileName);

      try {
        await fs.mkdir(PHOTO_DIR, { recursive: true });
        await fs.writeFile(target, body);
        sendJson(response, 201, { url: `${PHOTO_ENDPOINT}/${fileName}` });
      } catch {
        sendJson(response, 500, { error: 'The product photo could not be saved.' });
      }
      return;
    }

    const photoMatch = pathname.startsWith(`${PHOTO_ENDPOINT}/`)
      ? pathname.slice(PHOTO_ENDPOINT.length + 1)
      : null;

    if (photoMatch !== null) {
      if (!/^[A-Za-z0-9-]+\.(jpg|jpeg|png|webp)$/.test(photoMatch)) {
        sendJson(response, 404, { error: 'Photo not found.' });
        return;
      }

      const target = path.join(PHOTO_DIR, path.basename(photoMatch));

      if (request.method === 'GET') {
        try {
          const file = await fs.readFile(target);
          const extension = path.extname(photoMatch).slice(1).toLowerCase();
          response.statusCode = 200;
          response.setHeader('content-type', PHOTO_CONTENT_TYPES[extension] ?? 'application/octet-stream');
          response.setHeader('cache-control', 'public, max-age=31536000, immutable');
          response.end(file);
        } catch {
          sendJson(response, 404, { error: 'Photo not found.' });
        }
        return;
      }

      if (request.method === 'DELETE') {
        try {
          await fs.rm(target, { force: true });
          response.statusCode = 204;
          response.end();
        } catch {
          sendJson(response, 500, { error: 'The product photo could not be removed.' });
        }
        return;
      }

      response.setHeader('allow', 'GET, DELETE');
      sendJson(response, 405, { error: 'Method not allowed.' });
      return;
    }

    if (pathname !== STATE_ENDPOINT) {
      next();
      return;
    }

    if (request.method === 'GET') {
      try {
        const raw = await fs.readFile(STATE_FILE, 'utf8');
        response.statusCode = 200;
        response.setHeader('content-type', 'application/json; charset=utf-8');
        response.setHeader('cache-control', 'no-store');
        response.end(raw);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          sendJson(response, 404, { error: 'No local workspace has been saved yet.' });
          return;
        }
        sendJson(response, 500, { error: 'The local workspace file could not be read.' });
      }
      return;
    }

    if (request.method === 'PUT') {
      let raw: string;
      try {
        raw = (await readBody(request, MAX_STATE_BYTES)).toString('utf8');
      } catch (error) {
        sendJson(response, 413, {
          error: error instanceof Error ? error.message : 'The request body is too large.',
        });
        return;
      }

      let parsed: { version?: unknown };
      try {
        parsed = JSON.parse(raw) as { version?: unknown };
      } catch {
        sendJson(response, 400, { error: 'The workspace payload is not valid JSON.' });
        return;
      }

      if (typeof parsed.version !== 'number') {
        sendJson(response, 400, { error: 'The workspace payload has no schema version.' });
        return;
      }

      const directory = path.dirname(STATE_FILE);
      const temporary = `${STATE_FILE}.${process.pid}.tmp`;

      try {
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(temporary, raw, 'utf8');
        try {
          await fs.rename(temporary, STATE_FILE);
        } catch {
          // Windows can refuse to replace an existing file while it is open.
          await fs.rm(STATE_FILE, { force: true });
          await fs.rename(temporary, STATE_FILE);
        }
        response.statusCode = 204;
        response.end();
      } catch {
        await fs.rm(temporary, { force: true }).catch(() => undefined);
        sendJson(response, 500, { error: 'The local workspace file could not be written.' });
      }
      return;
    }

    if (request.method === 'DELETE') {
      try {
        await fs.rm(STATE_FILE, { force: true });
        response.statusCode = 204;
        response.end();
      } catch {
        sendJson(response, 500, { error: 'The local workspace file could not be removed.' });
      }
      return;
    }

    response.setHeader('allow', 'GET, PUT, DELETE');
    sendJson(response, 405, { error: 'Method not allowed.' });
  };

  return {
    name: 'vertex-local-data-file',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        void handle(request, response, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        void handle(request, response, next);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localDataFilePlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
