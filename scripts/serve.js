import { createServer } from 'node:http';
import { readdirSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const root = resolve(process.argv[2]);
const host = process.env.HOST || 'localhost';
const port = Number(process.env.PORT || 5173);
const urlHost = host.includes(':') ? '[' + host + ']' : host;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

const reload = process.argv.includes('--reload');
const clients = new Set();
const reloadScript = `<script>
  const changes = new EventSource('/__reload');
  changes.onmessage = () => location.reload();
</script>`;

if (reload) {
  // Poll the small public tree to avoid native file watcher limits.
  function snapshot() {
    return JSON.stringify(readdirSync(root, { recursive: true }).sort().map(name => {
      const info = statSync(resolve(root, name), { throwIfNoEntry: false });
      return [name, info?.mtimeMs, info?.size];
    }));
  }
  let previous = snapshot();
  setInterval(() => {
    const current = snapshot();
    if (current === previous) return;
    previous = current;
    for (const client of clients) client.write('data: reload\n\n');
  }, 300);
}

createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (reload) response.setHeader('Cache-Control', 'no-store');
    if (reload && path === '/__reload') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(': connected\n\n');
      clients.add(response);
      response.on('close', () => clients.delete(response));
      return;
    }
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) {
      response.writeHead(404).end();
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    if (reload && extname(file) === '.html') {
      response.end(body.toString().replace('</body>', reloadScript + '</body>'));
    } else {
      response.end(body);
    }
  } catch {
    response.writeHead(404).end('Page missing');
  }
}).listen(port, host, () => console.log('Midi Kitty is listening at http://' + urlHost + ':' + port));
