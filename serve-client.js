/**
 * VenueSync frontend dev server.
 * Serves ./client with NO URL rewriting: extensionful and extensionless paths
 * both resolve, redirects are never issued, and query strings always survive.
 * Usage: node serve-client.js   (defaults to port 5500)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'client');
const PORT = parseInt(process.env.CLIENT_PORT || '5500', 10);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function send(res, code, body, type) {
  res.writeHead(code, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
  });
  res.end(body);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const stream = fs.createReadStream(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store, max-age=0',
  });
  stream.pipe(res);
  stream.on('error', () => { try { res.destroy(); } catch {} });
}

// Resolve a URL pathname to a file under ROOT, or null.
// Accepts /pages/foo, /pages/foo.html, /, and directory indexes.
function resolvePath(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);

  if (p === '/' || p === '') return path.join(ROOT, 'pages', 'home.html');

  const safe = path.normalize(p).replace(/^([/\\])+/, '');
  const base = path.join(ROOT, safe);
  if (!base.startsWith(ROOT)) return null; // path traversal guard

  const candidates = [];
  if (path.extname(base)) {
    candidates.push(base);                                   // /pages/foo.html
  } else {
    candidates.push(base + '.html');                         // /pages/foo -> foo.html
    candidates.push(path.join(base, 'index.html'));
  }
  candidates.push(base);                                    // literal asset match

  for (const c of candidates) {
    try { if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; } catch {}
  }
  return null;
}

const server = http.createServer((req, res) => {
  const file = resolvePath(req.url);
  if (file) return sendFile(res, file);
  send(res, 404, 'Not found: ' + req.url);
});

server.listen(PORT, () => {
  process.stdout.write('VenueSync frontend serving ' + ROOT + ' on http://localhost:' + PORT + '\n');
});
