/* ==========================================================================
   POENTE — Minimal Static Server with Hardened Security Headers (Node.js 14+)
   Usage: node server.js
   ========================================================================== */

'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname);
var PORT = parseInt(process.env.PORT, 10) || 3000;

var MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

var SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: https://biegtjkjydcaealrgfmr.supabase.co; connect-src 'self' https://biegtjkjydcaealrgfmr.supabase.co wss://biegtjkjydcaealrgfmr.supabase.co; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';"
};

var BLOCKED_FILES = {
  '/server.js': true,
  '/README.md': true,
  '/netlify.toml': true,
  '/.gitignore': true
};

function sendText(res, code, message) {
  var headers = Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, SECURITY_HEADERS);
  res.writeHead(code, headers);
  res.end(message);
}

var server = http.createServer(function (req, res) {
  var rawUrl = req.url || '/';
  var cleanUrl = rawUrl.split('?')[0].split('#')[0];

  var decoded;
  try {
    decoded = decodeURIComponent(cleanUrl);
  } catch (err) {
    sendText(res, 400, '400 Bad Request');
    return;
  }

  if (decoded === '/') {
    decoded = '/index.html';
  }

  var safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  var normalizedUnix = safePath.replace(/\\/g, '/');
  var filePath = path.join(ROOT, safePath);

  if (filePath.indexOf(ROOT) !== 0) {
    sendText(res, 403, '403 Forbidden');
    return;
  }

  // Block internal files, SQL migrations, or hidden files (return 404 to avoid fingerprinting)
  if (
    BLOCKED_FILES[normalizedUnix] ||
    normalizedUnix.indexOf('/supabase/') === 0 ||
    path.basename(filePath).indexOf('.') === 0
  ) {
    sendText(res, 404, '404 Not Found');
    return;
  }

  fs.stat(filePath, function (statErr, stats) {
    if (statErr || !stats.isFile()) {
      sendText(res, 404, '404 Not Found');
      return;
    }

    var ext = path.extname(filePath).toLowerCase();
    var contentType = MIME_TYPES[ext] || 'application/octet-stream';
    var headers = Object.assign({ 'Content-Type': contentType }, SECURITY_HEADERS);

    if (
      normalizedUnix === '/admin.html' ||
      normalizedUnix === '/portal.html' ||
      normalizedUnix === '/extrato.html' ||
      normalizedUnix === '/guia.html'
    ) {
      headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
      headers['X-Robots-Tag'] = 'noindex, nofollow';
    }

    res.writeHead(200, headers);
    var stream = fs.createReadStream(filePath);
    stream.on('error', function () {
      if (!res.headersSent) {
        sendText(res, 500, '500 Internal Server Error');
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', function () {
  console.log('Poente website running at http://localhost:' + PORT);
});
