import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import http from 'node:http';
import { createStore } from '../store.mjs';
import { createCmsServer } from '../server.mjs';

const sample = `+++\ntitle = '既存の下書き'\ndraft = true\ndescription = '概要を維持'\ncategories = ['技術解説']\n+++\n\n本文です。\n`;
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-test-'));
  fs.mkdirSync(path.join(root, 'content/posts/example'), { recursive: true });
  fs.writeFileSync(path.join(root, 'content/posts/example/index.md'), sample);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
async function listen(root) {
  const server = createCmsServer({ root }); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { token } = await fetch(`${origin}/api/session`).then(r => r.json());
  return { origin, server, request: (route, method = 'GET', data, headers = {}) => fetch(origin + route, { method, headers: { Origin: origin, 'Content-Type': 'application/json', 'X-CMS-Token': token, ...headers }, body: data ? JSON.stringify(data) : undefined }) };
}

test('ブログ保存は本文・タイトルだけを変更し、別インスタンスでも復元できる', t => {
  const root = fixture(t); const store = createStore(root);
  const original = store.get('example').channels.blog;
  store.save('example', 'blog', { ...original, title: '引用符 " と $ のタイトル', body: '新しい本文\n\n## 続き\n' });
  const restored = createStore(root).get('example');
  assert.equal(restored.channels.blog.title, '引用符 " と $ のタイトル');
  assert.equal(restored.channels.blog.body, '新しい本文\n\n## 続き\n');
  assert.equal(restored.draft, true);
  const raw = fs.readFileSync(path.join(root, 'content/posts/example/index.md'), 'utf8');
  assert.match(raw, /description = '概要を維持'/); assert.match(raw, /categories = \['技術解説'\]/);
  const backupDir = path.join(root, '.cms-state/history/example/blog');
  assert.equal(fs.readFileSync(path.join(backupDir, fs.readdirSync(backupDir)[0]), 'utf8'), sample);
});

test('4媒体が独立して保存され、サーバーの再起動後にも読める', async t => {
  const root = fixture(t); let app = await listen(root);
  try {
    const created = await (await app.request('/api/articles', 'POST', { title: 'CMSテスト記事' })).json();
    assert.equal(created.draft, true);
    for (const c of ['blog', 'x', 'note', 'youtube']) {
      const draft = { ...created.channels[c], title: `${c}タイトル` };
      if (c === 'youtube') Object.assign(draft, { slides: 'スライド5枚', narration: '読み上げ台本', description: 'YouTube説明文', urls: { slides: 'https://no-lang.com/', narration: 'https://no-lang.com/', metadata: 'https://studio.youtube.com/' } });
      else draft.body = `${c}本文\n次の行`;
      const res = await app.request(`/api/articles/${created.id}/${c}`, 'PUT', draft);
      assert.equal(res.status, 200, await res.text());
    }
    await new Promise(resolve => app.server.close(resolve)); app = await listen(root);
    const restored = await (await app.request(`/api/articles/${created.id}`)).json();
    for (const c of ['blog', 'x', 'note', 'youtube']) assert.equal(restored.channels[c].title, `${c}タイトル`);
    assert.equal(restored.channels.note.body, 'note本文\n次の行');
    assert.equal(restored.channels.youtube.narration, '読み上げ台本');
    assert.equal(restored.channels.youtube.description, 'YouTube説明文');
    assert.equal(restored.channels.youtube.slides, 'スライド5枚');
  } finally { await new Promise(resolve => app.server.close(resolve)); }
});

test('古い画面からの上書きと外部エディターの更新を検出する', t => {
  const root = fixture(t), store = createStore(root);
  const x = store.get('example').channels.x;
  store.save('example', 'x', { ...x, body: '先に保存した原稿' });
  assert.throws(() => store.save('example', 'x', { ...x, body: '古い画面から' }), e => e.status === 409);
  assert.equal(store.get('example').channels.x.body, '先に保存した原稿');
  const blog = store.get('example').channels.blog;
  fs.appendFileSync(path.join(root, 'content/posts/example/index.md'), '\n外部で追記');
  assert.throws(() => store.save('example', 'blog', { ...blog, body: '上書き' }), e => e.status === 409);
});

test('公開原稿・リンク先・許可していない保存先を書き換えない', t => {
  const root = fixture(t), store = createStore(root);
  assert.throws(() => store.get('../example'), e => e.status === 400);
  fs.writeFileSync(path.join(root, 'content/posts/example/index.md'), sample.replace('draft = true', 'draft = false'));
  const draft = store.get('example').channels.blog;
  assert.throws(() => store.save('example', 'blog', draft), e => e.status === 409);
  fs.writeFileSync(path.join(root, 'content/posts/example/index.md'), sample);
  const outside = path.join(root, 'outside'); fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(root, 'editorial'));
  assert.throws(() => store.get('example'), e => e.status === 400);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('保存失敗時に元ファイルを残す', t => {
  const root = fixture(t), store = createStore(root); const draft = store.get('example').channels.blog;
  fs.writeFileSync(path.join(root, '.cms-state'), '履歴フォルダーを作成できない状態');
  assert.throws(() => store.save('example', 'blog', { ...draft, body: '変更' }));
  assert.equal(fs.readFileSync(path.join(root, 'content/posts/example/index.md'), 'utf8'), sample);
});

test('別サイトからの保存・トークンなしの保存を拒否し、CMS以外のファイルを配信しない', async t => {
  const root = fixture(t), app = await listen(root);
  try {
    const draft = createStore(root).get('example').channels.blog;
    for (const headers of [{ Origin: 'https://example.com' }, { 'X-CMS-Token': 'wrong' }]) {
      const res = await app.request('/api/articles/example/blog', 'PUT', draft, headers); assert.equal(res.status, 403, JSON.stringify(headers));
    }
    const hostStatus = await new Promise((resolve, reject) => {
      const req = http.get(app.origin + '/api/session', { headers: { Host: 'example.com' } }, res => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject);
    });
    assert.equal(hostStatus, 403);
    assert.equal((await app.request('/content/posts/example/index.md')).status, 404);
    assert.equal((await app.request('/editorial/example/x.json')).status, 404);
    assert.equal((await app.request('/')).headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(fs.readFileSync(path.join(root, 'content/posts/example/index.md'), 'utf8'), sample);
  } finally { await new Promise(resolve => app.server.close(resolve)); }
});
