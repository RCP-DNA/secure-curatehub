// Local draft storage. No publication or external service operations.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export class CmsError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const hash = text => createHash('sha256').update(text).digest('hex');
const channels = ['blog', 'x', 'note', 'youtube'];
const states = ['原稿作成中', '確認待ち', '配信準備完了'];
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function string(value, limit = 500_000) {
  if (typeof value !== 'string' || value.length > limit || value.includes('\0')) throw new CmsError(400, '入力の形式または長さを確認してください。');
  return value;
}
function title(value) {
  const text = string(value, 300).trim();
  if (!text || /[\r\n]/.test(text)) throw new CmsError(400, 'タイトルを1行で入力してください。');
  return text;
}
function destination(value) {
  string(value, 2000);
  if (!value) return '';
  try {
    const u = new URL(value);
    if (u.username || u.password) throw Error();
    if (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return value;
  } catch {}
  throw new CmsError(400, '作業先はhttpsまたはローカルURLを指定してください。');
}
function parseArticle(raw) {
  const m = raw.match(/^\+\+\+\r?\n([\s\S]*?)\r?\n\+\+\+(?:\r?\n|$)([\s\S]*)$/);
  if (!m) throw new CmsError(422, 'この版のCMSではTOML形式（+++）の記事を扱います。');
  const field = m[1].match(/^title\s*=\s*('([^'\r\n]*)'|"(?:[^"\\\r\n]|\\.)*")\s*$/m);
  if (!field) throw new CmsError(422, '記事タイトルの形式を確認してください。');
  let name;
  try { name = field[2] ?? JSON.parse(field[1]); } catch { throw new CmsError(422, '記事タイトルを読み取れません。'); }
  return { header: m[1], title: name, body: m[2].replace(/^\r?\n/, ''), draft: /^draft\s*=\s*true\s*(?:#.*)?$/m.test(m[1]) };
}

export function createStore(root) {
  root = fs.realpathSync(root);
  // Reject symlinks in all managed path components, including storage parents.
  function safe(relative) {
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep)) throw new CmsError(400, '保存先が正しくありません。');
    let current = root;
    for (const part of path.relative(root, target).split(path.sep)) {
      current = path.join(current, part);
      try { if (fs.lstatSync(current).isSymbolicLink()) throw new CmsError(400, 'リンク先のファイルはCMSで扱えません。'); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return target;
  }
  function checkId(id) { if (!idPattern.test(id) || id.length > 100) throw new CmsError(400, '記事の識別子が正しくありません。'); }
  function articleFile(id) { checkId(id); return safe(`content/posts/${id}/index.md`); }
  function read(file, fallback = null) {
    try { return fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT' && fallback !== null) return fallback; if (e.code === 'ENOENT') throw new CmsError(404, '記事が見つかりません。'); throw e; }
  }
  function atomic(relative, text, previous, id, channel) {
    const file = safe(relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (previous !== null) {
      const backup = safe(`.cms-state/history/${id}/${channel}/${Date.now()}-${randomUUID()}.txt`);
      fs.mkdirSync(path.dirname(backup), { recursive: true, mode: 0o700 });
      fs.writeFileSync(backup, previous, { flag: 'wx', mode: 0o600 });
    }
    const tmp = `${file}.${randomUUID()}.tmp`;
    try {
      const fd = fs.openSync(tmp, 'wx', 0o600);
      try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, file);
    } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  }
  function defaults(id, name) {
    const base = { title: name, body: '', url: '', state: states[0] };
    return {
      blog: { ...base, url: `http://localhost:1313/posts/${id}/` },
      x: { ...base, url: 'https://x.com/compose/post' },
      note: { ...base, url: 'https://note.com/' },
      youtube: { ...base, slides: '', narration: '', description: '', urls: { slides: 'https://no-lang.com/', narration: 'https://no-lang.com/', metadata: 'https://studio.youtube.com/' } }
    };
  }
  function get(id) {
    const raw = read(articleFile(id));
    const article = parseArticle(raw);
    const data = defaults(id, article.title);
    data.blog = { ...data.blog, title: article.title, body: article.body, revision: hash(raw), draft: article.draft };
    for (const channel of channels.slice(1)) {
      const rawDraft = read(safe(`editorial/${id}/${channel}.json`), '');
      if (rawDraft) {
        try { data[channel] = { ...data[channel], ...JSON.parse(rawDraft) }; }
        catch { throw new CmsError(422, `${channel}の保存ファイルを読み取れません。ファイルを確認してください。`); }
      }
      data[channel].revision = hash(rawDraft);
    }
    return { id, title: article.title, draft: article.draft, channels: data };
  }
  function list() {
    const dir = safe('content/posts');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && idPattern.test(e.name)).flatMap(e => {
      const file = articleFile(e.name);
      if (!fs.existsSync(file)) return [];
      const raw = read(file);
      try { const a = parseArticle(raw); return [{ id: e.name, title: a.title, draft: a.draft }]; }
      catch (err) { if (err.status === 422) return [{ id: e.name, title: e.name, draft: false, unsupported: true }]; throw err; }
    });
  }
  function save(id, channel, input) {
    if (!channels.includes(channel)) throw new CmsError(400, '媒体が正しくありません。');
    const rawArticle = read(articleFile(id));
    const article = parseArticle(rawArticle);
    if (!article.draft) throw new CmsError(409, 'この版では下書きの記事だけ編集できます。');
    const relative = channel === 'blog' ? `content/posts/${id}/index.md` : `editorial/${id}/${channel}.json`;
    const previous = channel === 'blog' ? rawArticle : read(safe(relative), '');
    if (input.revision !== hash(previous)) throw new CmsError(409, '別の画面またはエディターで更新されています。入力を残して再読込してください。');
    const name = title(input.title);
    let value;
    if (channel === 'blog') {
      const body = string(input.body);
      const header = article.header.replace(/^title\s*=.*$/m, () => `title = ${JSON.stringify(name)}`);
      value = `+++\n${header}\n+++\n\n${body}`;
    } else {
      const state = input.state;
      if (!states.includes(state)) throw new CmsError(400, '原稿の状態が正しくありません。');
      const data = { title: name, state, updatedAt: new Date().toISOString() };
      if (channel === 'youtube') {
        for (const key of ['slides', 'narration', 'description']) data[key] = string(input[key]);
        data.urls = {};
        for (const key of ['slides', 'narration', 'metadata']) data.urls[key] = destination(input.urls?.[key]);
      } else { data.body = string(input.body); data.url = destination(input.url); }
      value = JSON.stringify(data, null, 2) + '\n';
    }
    atomic(relative, value, previous || null, id, channel);
    return { channel, revision: hash(value), savedAt: new Date().toISOString(), path: relative };
  }
  function create(name) {
    name = title(name);
    const id = `draft-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8)}`;
    const file = articleFile(id);
    fs.mkdirSync(safe('content/posts'), { recursive: true });
    fs.mkdirSync(path.dirname(file), { recursive: false });
    fs.writeFileSync(file, `+++\ntitle = ${JSON.stringify(name)}\ndate = '${new Date().toISOString()}'\ndraft = true\ndescription = ''\ncategories = ['技術解説']\n+++\n\n`, { flag: 'wx', mode: 0o600 });
    return get(id);
  }
  return { get, list, save, create };
}
