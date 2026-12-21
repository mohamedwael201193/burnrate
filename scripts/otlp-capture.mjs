// Tiny local OTLP receiver: writes each POST body verbatim to test/fixtures/otlp-real-<n>.json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2] || 'test/fixtures');
const port = Number(process.argv[3] || 4318);
let n = 0;
http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const base = path.join(dir, `otlp-real-${Date.now()}-${n++}`);
    fs.writeFileSync(base + '.json', body);
    fs.writeFileSync(base + '.meta.json', JSON.stringify({ method: req.method, url: req.url, headers: { 'content-type': req.headers['content-type'], 'content-encoding': req.headers['content-encoding'], 'user-agent': req.headers['user-agent'] } }, null, 1));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
}).listen(port, '127.0.0.1', () => console.log('listening', port));
