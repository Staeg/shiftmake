/**
 * Saves the still pictures taken by /stills.html?save into public/stills/.
 * Run `npm run dev`, then `node scripts/stills.ts`, then open that page. Stop it with Ctrl+C.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

mkdirSync('public/stills', { recursive: true });
createServer((request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  const name = /^\/([\w-]+)$/.exec(request.url ?? '')?.[1];
  if (request.method !== 'POST' || !name) return void response.writeHead(404).end();
  const parts: Buffer[] = [];
  request.on('data', (part: Buffer) => parts.push(part));
  request.on('end', () => {
    writeFileSync(`public/stills/${name}.webp`, Buffer.concat(parts));
    response.end();
  });
}).listen(5198, '127.0.0.1', () => console.log('Waiting for http://localhost:5199/stills.html?save'));
