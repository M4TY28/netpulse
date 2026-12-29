const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream');

const port = Number(process.env.PORT || 8080);
const randomBlock = crypto.randomBytes(64 * 1024);
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']]
]);
function reply(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && pathname === '/measure/ping') {
    return reply(res, 200, 'text/plain', 'ok');
  }
  if (req.method === 'GET' && pathname === '/measure/download') {
    const size = 8 * 1024 * 1024;
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': size,
      'Cache-Control': 'no-store, no-transform'
    });
    function* blocks() {
      for (let sent = 0; sent < size; sent += randomBlock.length) yield randomBlock;
    }
    pipeline(Readable.from(blocks()), res, () => {});
    return;
  }
  if (req.method === 'POST' && pathname === '/measure/upload') {
    let bytes = 0;
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > 4 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      if (!res.destroyed) reply(res, 200, 'application/json', JSON.stringify({ bytes }));
    });
    req.on('error', () => {});
    return;
  }
  const asset = req.method === 'GET' && assets.get(pathname);
  if (!asset) return reply(res, 404, 'text/plain', 'Not found');
  fs.readFile(path.join(__dirname, asset[0]), (error, data) => {
    if (error) return reply(res, 500, 'text/plain', 'Unable to read file');
    reply(res, 200, asset[1], data);
  });
});
server.listen(port, '0.0.0.0', () => console.log('NetPulse listening on port ' + port));
