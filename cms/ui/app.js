const $ = id => document.getElementById(id);
const names = { blog: 'ブログ', x: 'X', note: 'note', youtube: 'YouTube' };
const headings = { blog: 'ブログ原稿', x: 'Xの投稿文', note: 'noteの転載原稿', youtube: 'YouTube動画の制作' };
const destinations = { blog: 'Blowfishの記事プレビュー', x: 'Xの投稿画面', note: 'noteの編集画面', youtube: 'NoLang / YouTube Studio' };
const stepFields = { slides: 'slides', narration: 'narration', metadata: 'description' };
let workspace, token, channel = 'blog', step = 'slides', busy = false;
let baselines = {}, savedMessages = {}, conflicts = new Map(), frames = new Map(), toastTimer;

function payload(key) {
  const c = workspace.channels[key];
  if (key === 'blog') return { title: c.title, body: c.body };
  if (key === 'youtube') return { title: c.title, state: c.state, slides: c.slides, narration: c.narration, description: c.description, urls: c.urls };
  return { title: c.title, body: c.body, url: c.url, state: c.state };
}
function dirty(key) { return workspace && JSON.stringify(payload(key)) !== baselines[key]; }
function anyDirty() { return workspace && Object.keys(names).some(dirty); }
function stash() {
  if (!workspace || busy || !workspace.draft) return;
  const c = workspace.channels[channel];
  c.title = $('title').value;
  if (channel === 'youtube') {
    c[stepFields[step]] = $('body').value;
    c.urls[step] = $('url').value;
  } else {
    c.body = $('body').value;
    // Blog preview address is derived from the article rather than saved.
    if (channel !== 'blog') c.url = $('url').value;
  }
  if (channel !== 'blog') c.state = $('state').value;
}
function showError(message = '') { $('error').textContent = message; $('error').hidden = !message; }
function notify(message) {
  $('toast').textContent = message; $('toast').style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').style.display = 'none', 3000);
}
async function api(route, options = {}) {
  let res;
  try {
    res = await fetch(route, { ...options, headers: { 'Content-Type': 'application/json', 'X-CMS-Token': token || '', ...options.headers } });
  } catch { throw Error('CMSに接続できません。入力をダウンロードして保管し、サーバーの起動状態を確認してください。'); }
  const data = await res.json();
  if (!res.ok) { const e = Error(data.error || '操作できませんでした。'); e.status = res.status; throw e; }
  return data;
}
function status() {
  if (!workspace) return;
  $('media-status').replaceChildren(...Object.entries(names).map(([key, name]) => {
    const span = document.createElement('span'); span.className = 'pill';
    span.textContent = `${name}：${dirty(key) ? '未保存' : key === 'blog' ? (workspace.draft ? '下書き' : '参照のみ') : workspace.channels[key].state}`;
    return span;
  }));
  $('save-status').textContent = dirty(channel) ? '未保存の変更があります' : savedMessages[channel] || '保存済みの内容を表示中';
  $('channel-status').textContent = dirty(channel) ? '未保存' : '読込済み';
  $('save').disabled = busy || !workspace.draft || !dirty(channel);
  $('conflict').hidden = !conflicts.has(channel);
  $('latest').value = conflicts.get(channel) || '';
}
function setBusy(value) {
  busy = value;
  document.querySelectorAll('button,input,textarea,select').forEach(e => e.disabled = value);
  if (!value && workspace) {
    for (const id of ['title', 'body', 'state']) $(id).disabled = !workspace.draft;
    $('state').disabled = !workspace.draft || channel === 'blog';
    $('latest').disabled = false;
    status();
  } else if (!value) {
    document.querySelectorAll('button,input,textarea,select').forEach(e => e.disabled = true);
    $('new-article').disabled = false;
    $('new-title').disabled = false;
    $('cancel-new').disabled = false;
    document.querySelector('#new-form button[type="submit"]').disabled = false;
  }
}
function render() {
  const c = workspace.channels[channel];
  $('title').value = c.title;
  $('body').value = channel === 'youtube' ? c[stepFields[step]] : c.body;
  $('url').value = channel === 'youtube' ? c.urls[step] : c.url;
  $('state').value = c.state || '原稿作成中';
  $('editor-heading').textContent = headings[channel];
  $('destination-heading').textContent = destinations[channel];
  $('video-steps').hidden = channel !== 'youtube';
  $('body-label').textContent = channel === 'youtube' ? { slides: 'スライド構成・デザイン指示', narration: 'ナレーション台本', metadata: 'YouTube説明文' }[step] : '本文';
  $('editor-hint').textContent = channel === 'blog' ? '保存すると記事のMarkdownファイルへ反映します。下書きのまま保存されます。' : 'このタブの原稿をファイルへ保存します。外部サイトへの投稿は行いません。';
  $('storage-path').textContent = channel === 'blog' ? `content/posts/${workspace.id}/index.md` : `editorial/${workspace.id}/${channel}.json`;
  document.querySelectorAll('[data-channel]').forEach(e => e.setAttribute('aria-selected', String(e.dataset.channel === channel)));
  document.querySelectorAll('[data-step]').forEach(e => e.setAttribute('aria-pressed', String(e.dataset.step === step)));
  document.querySelectorAll('.frame-pane').forEach(e => e.hidden = e.dataset.channel !== `${channel}-${channel === 'youtube' ? step : 'main'}`);
  $('frame-empty').hidden = frames.has(`${channel}-${channel === 'youtube' ? step : 'main'}`);
  setBusy(false);
}
async function listArticles(selected) {
  const articles = await api('/api/articles');
  $('article-select').replaceChildren(...articles.map(a => {
    const option = document.createElement('option'); option.value = a.id;
    option.textContent = `${a.draft ? '下書き' : '参照'} · ${a.title}`;
    option.disabled = !!a.unsupported;
    return option;
  }));
  if (selected) $('article-select').value = selected;
  return articles;
}
async function load(id) {
  setBusy(true);
  try {
    const data = await api(`/api/articles/${encodeURIComponent(id)}`);
    workspace = data; baselines = {}; savedMessages = {}; conflicts.clear(); frames.clear();
    document.querySelectorAll('.frame-pane').forEach(e => e.remove());
    for (const key of Object.keys(names)) baselines[key] = JSON.stringify(payload(key));
    $('article-heading').textContent = workspace.title;
    $('article-select').value = workspace.id;
    history.replaceState(null, '', `/?article=${encodeURIComponent(workspace.id)}`);
    showError(workspace.draft ? '' : '公開用の記事は参照のみです。新規下書きから作成してください。');
    render();
  } finally { setBusy(false); }
}
async function save() {
  stash();
  const target = channel;
  const data = { ...payload(target), revision: workspace.channels[target].revision };
  setBusy(true); showError(); $('save-status').textContent = '保存しています…';
  try {
    const result = await api(`/api/articles/${workspace.id}/${target}`, { method: 'PUT', body: JSON.stringify(data) });
    workspace.channels[target].revision = result.revision;
    baselines[target] = JSON.stringify(payload(target));
    savedMessages[target] = `${new Date(result.savedAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })} に保存しました`;
    conflicts.delete(target);
    if (target === 'blog') {
      workspace.title = workspace.channels.blog.title;
      $('article-heading').textContent = workspace.title;
      // Refresh the sidebar label locally; do not turn a successful save into a failed one if listing fails.
      const option = [...$('article-select').options].find(e => e.value === workspace.id);
      if (option) option.textContent = `下書き · ${workspace.title}`;
    }
    notify('原稿を保存しました');
  } catch (e) {
    showError(e.message);
    if (e.status === 409) {
      try {
        const latest = (await api(`/api/articles/${workspace.id}`)).channels[target];
        const text = target === 'youtube'
          ? `${latest.title}\n\n【スライド構成】\n${latest.slides}\n\n【台本】\n${latest.narration}\n\n【掲載情報】\n${latest.description}`
          : `${latest.title}\n\n${latest.body}`;
        conflicts.set(target, text);
      }
      catch { conflicts.set(target, '保存先を読み取れませんでした。入力をダウンロードして保管してください。'); }
    }
  } finally { setBusy(false); }
}
function confirmDiscard() { stash(); return !anyDirty() || confirm('未保存の変更があります。破棄して保存済みの内容を読み込みますか？'); }
document.querySelectorAll('[data-channel]').forEach(e => e.onclick = () => { if (!workspace || busy) return; stash(); channel = e.dataset.channel; render(); });
document.querySelectorAll('[data-step]').forEach(e => e.onclick = () => { if (!workspace || busy) return; stash(); step = e.dataset.step; render(); });
for (const id of ['title', 'body', 'url', 'state']) $(id).addEventListener('input', () => { stash(); status(); });
$('save').onclick = save;
$('reload').onclick = async () => { if (!confirmDiscard()) return; try { await load(workspace.id); } catch (e) { showError(e.message); } };
$('article-select').onchange = async () => {
  const id = $('article-select').value;
  if (!confirmDiscard()) { $('article-select').value = workspace.id; return; }
  try { await load(id); } catch (e) { showError(e.message); if (workspace) $('article-select').value = workspace.id; }
};
$('new-article').onclick = () => { if (!confirmDiscard()) return; $('new-dialog').showModal(); $('new-title').focus(); };
$('cancel-new').onclick = () => $('new-dialog').close();
$('new-form').onsubmit = async event => {
  event.preventDefault(); setBusy(true);
  try {
    const created = await api('/api/articles', { method: 'POST', body: JSON.stringify({ title: $('new-title').value }) });
    $('new-dialog').close(); $('new-title').value = '';
    await listArticles(created.id); await load(created.id);
  } catch (e) { $('new-dialog').close(); showError(e.message); }
  finally { setBusy(false); }
};
$('export').onclick = () => {
  stash(); const file = new Blob([JSON.stringify({ id: workspace.id, channels: workspace.channels }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = `${workspace.id}-drafts.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
async function copy(id) { try { await navigator.clipboard.writeText($(id).value); notify('コピーしました'); } catch { $(id).focus(); $(id).select(); notify('選択したテキストをコピーしてください'); } }
$('copy-title').onclick = () => copy('title'); $('copy-body').onclick = () => copy('body');
function destination() {
  try { const u = new URL($('url').value); if (!u.username && !u.password && (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))) return u.href; } catch {}
  showError('httpsまたはローカルURLを指定してください。'); return null;
}
$('embed').onclick = () => {
  const url = destination(); if (!url) return;
  const key = `${channel}-${channel === 'youtube' ? step : 'main'}`;
  if (frames.get(key)?.src === url) return;
  if (frames.has(key) && !confirm('表示先を変更すると、外部画面の未保存入力が失われる場合があります。変更しますか？')) return;
  frames.get(key)?.remove();
  const frame = document.createElement('iframe'); frame.className = 'frame-pane'; frame.dataset.channel = key; frame.title = destinations[channel]; frame.referrerPolicy = 'no-referrer'; frame.src = url;
  frames.set(key, frame); $('display').append(frame); $('frame-empty').hidden = true;
};
$('open').onclick = () => { const url = destination(); if (url) window.open(url, '_blank', 'noopener,noreferrer'); };
window.addEventListener('beforeunload', event => { stash(); if (anyDirty()) { event.preventDefault(); event.returnValue = ''; } });
async function start() {
  setBusy(true);
  try {
    token = (await api('/api/session')).token;
    const articles = await listArticles();
    const id = new URLSearchParams(location.search).get('article');
    const selected = articles.find(a => a.id === id && !a.unsupported) || articles.find(a => !a.unsupported);
    if (selected) await load(selected.id);
    else { $('article-heading').textContent = '新しい記事を作成してください'; $('save-status').textContent = '記事はまだありません'; }
  } catch (e) { showError(e.message); $('save-status').textContent = '読み込みできませんでした'; }
  finally { setBusy(false); }
}
$('display').firstElementChild.id = 'frame-empty';
start();
