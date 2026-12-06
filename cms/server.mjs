import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createStore, CmsError } from './store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export function createCmsServer({ root = path.resolve(here, '..') } = {}) {
  const store = createStore(root);
  const token = randomBytes(32).toString('hex');
  const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
  const server = http.createServer(async (req, res) => {
    const port = server.address().port;
    const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
    try {
      if (!hosts.includes(req.headers.host) || req.headers['sec-fetch-site'] === 'cross-site') throw new CmsError(403, 'CMSと同じ画面から操作してください。');
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (req.method === 'GET' && files[url.pathname]) {
        const [file, type] = files[url.pathname];
        res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'");
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
        res.end(fs.readFileSync(path.join(here, 'ui', file))); return;
      }
      if (req.method === 'GET' && url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (req.method === 'GET' && url.pathname === '/api/session') return send(200, { token });
      if (req.method === 'GET' && url.pathname === '/api/articles') return send(200, store.list());
      const match = url.pathname.match(/^\/api\/articles\/([a-z0-9-]+)(?:\/(blog|x|note|youtube))?$/);
      if (req.method === 'GET' && match && !match[2]) return send(200, store.get(match[1]));
      if (!['POST', 'PUT'].includes(req.method)) throw new CmsError(404, 'ページが見つかりません。');
      if (!hosts.some(h => req.headers.origin === `http://${h}`) || req.headers['x-cms-token'] !== token) throw new CmsError(403, '画面を再読込してから保存してください。');
      if (req.headers['content-type'] !== 'application/json') throw new CmsError(415, 'JSON形式で送信してください。');
      const parts = []; let size = 0;
      for await (const part of req) { size += part.length; if (size > 2_000_000) throw new CmsError(413, '原稿のサイズが大きすぎます。'); parts.push(part); }
      let input;
      try { input = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new CmsError(400, '送信内容を読み取れません。'); }
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new CmsError(400, '送信内容が正しくありません。');
      if (req.method === 'POST' && url.pathname === '/api/articles') return send(201, store.create(input.title));
      if (req.method === 'PUT' && match?.[2]) return send(200, store.save(match[1], match[2], input));
      throw new CmsError(404, '保存先が見つかりません。');
    } catch (e) {
      if (!(e instanceof CmsError)) console.error('CMS request failed:', e.code || e.name);
      if (!res.headersSent) send(e.status || 500, { error: e.status ? e.message : 'ファイルを保存・読込できませんでした。原稿は画面に残っています。' });
      else res.end();
    }
  });
  server.requestTimeout = 15_000;
  return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.CMS_PORT || 1319);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('CMS_PORT must be a valid port');
  const server = createCmsServer();
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `ポート${port}は使用中です。既存のCMSを確認してください。` : e.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`制作・配信CMS: http://localhost:${port}/（停止: Ctrl+C）`));
}
