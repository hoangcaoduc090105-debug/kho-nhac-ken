'use strict';
/* Bảo Saxophone (tên cũ: Kho Nhạc Kèn) — sổ bài nhạc YouTube của ba.
   Mọi dữ liệu nằm trong localStorage của máy. Không tài khoản, không máy chủ.
   Màn hình đổi theo địa chỉ sau dấu # để nút Quay lại của Android hoạt động tự nhiên. */

const STORE_KEY = 'khonhacken.v1';
const APP_ID = 'kho-nhac-ken';
const WIDE = window.matchMedia('(min-width: 900px)');

const DEFAULT_TOPICS = [
  ['🎄', 'Giáng sinh'],
  ['🧧', 'Tết – Mùa xuân'],
  ['💍', 'Đám cưới'],
  ['🎂', 'Sinh nhật – Mừng thọ'],
  ['🍽️', 'Nhà hàng – Hòa tấu nhẹ'],
  ['🌙', 'Trữ tình – Bolero'],
  ['🌾', 'Quê hương'],
  ['🏮', 'Nhạc Hoa lời Việt'],
  ['🌍', 'Nhạc nước ngoài'],
  ['🎉', 'Khai trương – Lễ kỷ niệm'],
  ['⛪', 'Thánh ca – Nhà thờ'],
  ['🕯️', 'Tưởng niệm – Lễ tang'],
  ['🎷', 'Luyện tập'],
];
const EMOJIS = ['🎄', '🧧', '💍', '🎂', '🍽️', '🌙', '🌾', '🏮', '🌍', '🎉', '⛪', '🕯️', '🎷', '🎺', '🎵', '🎶', '❤️', '🌸', '☀️', '⭐', '🇻🇳', '🙏', '👶', '🎤', '🥂', '🌧️', '🏫', '🎖️'];

/* ---------------- dữ liệu ---------------- */

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function freshData() {
  return {
    app: APP_ID,
    version: 1,
    topics: DEFAULT_TOPICS.map(([icon, name]) => ({ id: uid(), icon, name })),
    videos: [],
    sets: [],
    settings: { size: 'lg', sort: 'az' },
    lastBackup: null,
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && Array.isArray(d.topics) && Array.isArray(d.videos)) {
        d.settings = Object.assign({ size: 'lg', sort: 'az' }, d.settings);
        if (!Array.isArray(d.sets)) d.sets = []; // thêm 2026-12: danh sách buổi diễn
        return d;
      }
    }
  } catch (e) { /* dữ liệu hỏng hoặc trình duyệt chặn: bắt đầu mới, không ghi đè */ }
  return freshData();
}

let db = load();
let storageBroken = false;

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
    storageBroken = false;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return true;
  } catch (e) {
    storageBroken = true;
    toast('⚠️ Không lưu được trên máy này. Ba thử đóng app rồi mở lại.');
    return false;
  }
}

const topicById = (id) => db.topics.find((t) => t.id === id);
const videoById = (id) => db.videos.find((v) => v.id === id);
const videoByYt = (yt) => db.videos.find((v) => v.ytId === yt);
const setById = (id) => db.sets.find((x) => x.id === id);
/** Các bài của một buổi diễn, đúng thứ tự; bài đã bị xoá khỏi kho thì bỏ qua. */
const setVideos = (set) => set.videoIds.map(videoById).filter(Boolean);
const videosIn = (topicId) => {
  if (topicId === 'all') return db.videos.slice();
  if (topicId === 'none') return db.videos.filter((v) => !v.topicIds.some((id) => topicById(id)));
  return db.videos.filter((v) => v.topicIds.includes(topicId));
};

/* ---------------- chữ tiếng Việt: sắp xếp, tìm kiếm ---------------- */

const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
const sortKey = (title) => title.replace(/^[^\p{L}\p{N}]+/u, '');
const byName = (a, b) => collator.compare(sortKey(a.title), sortKey(b.title));
const byNewest = (a, b) => (b.addedAt || 0) - (a.addedAt || 0);

/** "Đêm Thánh" → "dem thanh": bỏ dấu để gõ không dấu vẫn tìm ra. */
function plain(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
}

/** Chữ cái đầu để chia nhóm A, B, C… (Đ để riêng như bảng chữ cái tiếng Việt). */
function firstLetter(title) {
  const ch = sortKey(title).charAt(0);
  if (!ch) return '#';
  if (/\d/.test(ch)) return '0–9';
  if (ch === 'Đ' || ch === 'đ') return 'Đ';
  const base = ch.normalize('NFD').charAt(0).toUpperCase();
  return /[A-Z]/.test(base) ? base : '#';
}

function matches(v, words) {
  const hay = plain(v.title + ' ' + (v.note || ''));
  return words.every((w) => hay.includes(w));
}

/* ---------------- YouTube ---------------- */

function parseYouTubeId(text) {
  if (!text) return null;
  const m = String(text).match(
    /(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
  );
  return m ? m[1] : null;
}
const ytUrl = (id) => 'https://www.youtube.com/watch?v=' + id;
const ytThumb = (id) => 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';

// Máy Android (kể cả tablet đang để Chrome ở chế độ "trang cho máy tính", lúc đó trình duyệt tự xưng là Linux).
const ON_ANDROID = /Android/i.test(navigator.userAgent) ||
  (/Linux/i.test(navigator.userAgent) && !/CrOS/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
const isOffline = () => navigator.onLine === false;

/**
 * Link mở bài trong ứng dụng YouTube. Bản ba tải bằng Premium bị khoá trong ứng dụng YouTube,
 * app này không đọc được, nên lúc mất mạng chỉ có đường này. Trên Android dùng link intent://
 * để chắc chắn mở ứng dụng YouTube (link https thường có thể bị mở trong Chrome, mất mạng là trắng trang).
 */
const ytAppUrl = (id) => ON_ANDROID
  ? `intent://www.youtube.com/watch?v=${id}#Intent;scheme=https;package=com.google.android.youtube;end`
  : ytUrl(id);
const ytAppAttrs = (id) => `href="${ytAppUrl(id)}"${ON_ANDROID ? '' : ' target="_blank" rel="noopener"'}`;

/** Mở bài trong ứng dụng YouTube (gọi ngay trong lúc ba bấm nút). */
function openInYouTube(ytId) {
  if (ON_ANDROID) location.href = ytAppUrl(ytId);
  else window.open(ytUrl(ytId), '_blank', 'noopener');
}

async function fetchTitle(id) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(ytUrl(id)), { signal: ctrl.signal });
    if (!res.ok) return null;
    const j = await res.json();
    return j && j.title ? { title: j.title, author: j.author_name || '' } : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- tiện ích giao diện ---------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

/** Hộp hỏi lại. Nút lớn phía trên luôn là lựa chọn an toàn. */
function confirmBox({ title, body, safe, risky }) {
  return new Promise((resolve) => {
    const dlg = $('#modal');
    dlg.innerHTML = `
      <h2>${esc(title)}</h2>
      <p>${body}</p>
      <div class="stack">
        <button class="btn primary big" data-a="safe">${esc(safe)}</button>
        <button class="btn danger" data-a="risky">${esc(risky)}</button>
      </div>`;
    const done = (v) => { dlg.close(); resolve(v); };
    $('[data-a="safe"]', dlg).onclick = () => done(false);
    $('[data-a="risky"]', dlg).onclick = () => done(true);
    dlg.oncancel = () => resolve(false);
    dlg.showModal();
  });
}

/** Hộp đặt tên + chọn biểu tượng cho chủ đề (thêm mới hoặc đổi tên). */
function topicBox(topic) {
  return new Promise((resolve) => {
    const dlg = $('#modal');
    let icon = topic ? topic.icon : '🎵';
    dlg.innerHTML = `
      <h2>${topic ? 'Đổi tên chủ đề' : 'Thêm chủ đề mới'}</h2>
      <label for="t-name"><b>Tên chủ đề</b></label>
      <input id="t-name" class="input" maxlength="60" value="${esc(topic ? topic.name : '')}" placeholder="Ví dụ: Nhạc Trịnh, Lễ Vu Lan…">
      <p class="msg err" id="t-msg" hidden></p>
      <p><b>Biểu tượng</b></p>
      <div class="emoji-pick">${EMOJIS.map((e) => `<button type="button" aria-pressed="${e === icon}" aria-label="Biểu tượng ${e}">${e}</button>`).join('')}</div>
      <div class="stack">
        <button class="btn primary big" data-a="ok">✓ Lưu chủ đề</button>
        <button class="btn" data-a="no">Huỷ</button>
      </div>`;
    $$('.emoji-pick button', dlg).forEach((b) => {
      b.onclick = () => {
        icon = b.textContent;
        $$('.emoji-pick button', dlg).forEach((x) => x.setAttribute('aria-pressed', x === b));
      };
    });
    const input = $('#t-name', dlg);
    $('[data-a="ok"]', dlg).onclick = () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      const msg = $('#t-msg', dlg);
      if (!name) { msg.textContent = 'Ba gõ tên chủ đề nha.'; msg.hidden = false; input.focus(); return; }
      const clash = db.topics.find((t) => plain(t.name) === plain(name) && (!topic || t.id !== topic.id));
      if (clash) { msg.textContent = `Đã có chủ đề “${clash.name}” rồi.`; msg.hidden = false; return; }
      dlg.close();
      resolve({ name, icon });
    };
    $('[data-a="no"]', dlg).onclick = () => { dlg.close(); resolve(null); };
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
    input.focus();
  });
}

function addTopic(name, icon) {
  const t = { id: uid(), name, icon };
  db.topics.push(t);
  save();
  return t;
}

/* ---------------- các mảnh giao diện ---------------- */

function header() {
  return `
  <header class="top">
    <a class="brand" href="#/">
      <img src="icons/icon-192.png" alt="">
      <span><b>Bảo Saxophone</b><small>Bài nhạc của ba, xếp theo chủ đề</small></span>
    </a>
    <nav>
      <a class="btn" href="#/huong-dan"><span class="icon">❓</span> Cách dùng</a>
      <a class="btn" href="#/cai-dat"><span class="icon">⚙️</span> Cài đặt</a>
    </nav>
  </header>`;
}

const count = (n) => `${n} bài`;

function backupBanner() {
  const n = db.videos.length;
  if (n < 5) return '';
  const days = db.lastBackup ? (Date.now() - db.lastBackup) / 864e5 : Infinity;
  if (days < 30) return '';
  return `<div class="banner"><p>💾 Kho đã có ${n} bài nhưng ${db.lastBackup ? 'hơn 1 tháng' : 'chưa'} sao lưu. Lỡ máy hư là mất danh sách.</p>
    <a class="btn small" href="#/cai-dat">Sao lưu ngay</a></div>`;
}

function searchBox(value) {
  return `
  <div class="search">
    <label for="q">🔍 Tìm bài (gõ có dấu hay không dấu đều được)</label>
    <div class="search-row">
      <input id="q" class="input" type="search" enterkeyhint="search" autocomplete="off" value="${esc(value)}" placeholder="Ví dụ: dem thanh, xuan…">
      <button class="btn" id="q-clear" ${value ? '' : 'hidden'}>✕ Xoá</button>
    </div>
  </div>`;
}

function topicGrid() {
  const cards = db.topics.map((t) => `
    <a class="tcard" href="#/cd/${t.id}"><span class="ticon">${esc(t.icon)}</span><span class="tname">${esc(t.name)}</span><span class="tcount">${count(videosIn(t.id).length)}</span></a>`);
  const loose = videosIn('none').length;
  return `<div class="grid">
    <a class="tcard all" href="#/cd/all"><span class="ticon">📚</span><span class="tname">Tất cả bài</span><span class="tcount">${count(db.videos.length)}</span></a>
    ${cards.join('')}
    ${loose ? `<a class="tcard" href="#/cd/none"><span class="ticon">📥</span><span class="tname">Chưa xếp chủ đề</span><span class="tcount">${count(loose)}</span></a>` : ''}
    <button class="tcard add" id="add-topic">＋ Thêm chủ đề</button>
  </div>`;
}

function topicList(current) {
  const item = (id, icon, name, n) =>
    `<li><a href="#/cd/${id}" ${id === current ? 'aria-current="page"' : ''}><span class="ticon">${esc(icon)}</span><span class="tname">${esc(name)}</span><span class="tcount">${count(n)}</span></a></li>`;
  const loose = videosIn('none').length;
  return `<div class="side-box"><h2>Chủ đề</h2><ul class="tlist">
    ${item('all', '📚', 'Tất cả bài', db.videos.length)}
    ${db.topics.map((t) => item(t.id, t.icon, t.name, videosIn(t.id).length)).join('')}
    ${loose ? item('none', '📥', 'Chưa xếp chủ đề', loose) : ''}
  </ul>
  <div class="stack"><button class="btn" id="add-topic">＋ Thêm chủ đề</button><a class="btn" href="#/chu-de">✎ Sửa, xếp lại chủ đề</a></div></div>`;
}

function highlight(text, words) {
  let out = esc(text);
  if (!words.length) return out;
  // Tô vàng chữ khớp, kể cả khi ba gõ không dấu.
  const src = text;
  const p = plain(src);
  const marks = new Array(src.length).fill(false);
  words.forEach((w) => {
    let i = p.indexOf(w);
    while (w && i !== -1) { for (let k = i; k < i + w.length; k++) marks[k] = true; i = p.indexOf(w, i + w.length); }
  });
  if (p.length !== src.length) return out; // độ dài lệch thì thôi không tô
  out = '';
  let open = false;
  for (let i = 0; i < src.length; i++) {
    if (marks[i] && !open) { out += '<mark>'; open = true; }
    if (!marks[i] && open) { out += '</mark>'; open = false; }
    out += esc(src[i]);
  }
  return out + (open ? '</mark>' : '');
}

function videoRow(v, { hideTopic, words = [] } = {}) {
  const all = v.topicIds.map(topicById).filter(Boolean);
  const others = all.filter((t) => t.id !== hideTopic);
  const meta = !all.length
    ? (hideTopic === 'none' ? '' : '📥 Chưa xếp chủ đề')
    : others.map((t) => `${esc(t.icon)} ${esc(t.name)}`).join(' · ');
  return `
  <li class="vrow">
    <a class="vlink" href="#/phat/${v.id}">
      <img class="thumb" src="${ytThumb(v.ytId)}" alt="" loading="lazy">
      <span class="vtext">
        <span class="vtitle">${highlight(v.title, words)}</span>
        ${meta ? `<span class="vmeta">${meta}</span>` : ''}
        ${v.note ? `<span class="vnote">📝 ${highlight(v.note, words)}</span>` : ''}
      </span>
    </a>
    <div class="vactions">
      <a class="btn primary" href="#/phat/${v.id}"><span class="icon">▶</span> Phát</a>
      <a class="btn" href="#/sua/${v.id}"><span class="icon">✎</span> Sửa</a>
    </div>
  </li>`;
}

/** Danh sách bài; xếp A→Z thì có tiêu đề chữ cái. */
function videoList(list, { sort = 'az', hideTopic, words } = {}) {
  if (sort === 'new') return `<ul class="vlist">${list.sort(byNewest).map((v) => videoRow(v, { hideTopic, words })).join('')}</ul>`;
  list.sort(byName);
  let html = '';
  let last = null;
  list.forEach((v) => {
    const L = firstLetter(v.title);
    if (L !== last) { html += `<li class="letter" id="L-${encodeURIComponent(L)}">${esc(L)}</li>`; last = L; }
    html += videoRow(v, { hideTopic, words });
  });
  return `<ul class="vlist">${html}</ul>`;
}

function letterBar(list) {
  if (list.length < 12) return '';
  const letters = [...new Set(list.slice().sort(byName).map((v) => firstLetter(v.title)))];
  return `<nav class="letters" aria-label="Nhảy tới chữ cái">${letters.map((L) => `<button data-letter="${esc(L)}">${esc(L)}</button>`).join('')}</nav>`;
}

/* ---------------- màn hình ---------------- */

let query = '';

function searchResults() {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = db.videos.filter((v) => matches(v, words));
  const topics = db.topics.filter((t) => words.every((w) => plain(t.name).includes(w)));
  let html = `<h2 style="margin-bottom:12px">Kết quả cho “${esc(query.trim())}”: ${count(found.length)}</h2>`;
  if (topics.length) {
    html += `<p class="hint" style="margin-bottom:8px">Chủ đề trùng tên:</p><div class="grid" style="margin-bottom:16px">${topics.map((t) =>
      `<a class="tcard" href="#/cd/${t.id}"><span class="ticon">${esc(t.icon)}</span><span class="tname">${highlight(t.name, words)}</span><span class="tcount">${count(videosIn(t.id).length)}</span></a>`).join('')}</div>`;
  }
  if (!found.length) {
    html += `<div class="empty"><b>Không tìm thấy bài nào.</b>Ba thử gõ ít chữ hơn, ví dụ chỉ một chữ trong tên bài.</div>`;
  } else {
    html += videoList(found, { words });
  }
  return html;
}

function topicView(topicId) {
  const isAll = topicId === 'all';
  const isNone = topicId === 'none';
  const t = topicById(topicId);
  if (!isAll && !isNone && !t) return `<div class="empty"><b>Chủ đề này không còn nữa.</b><a class="btn primary" href="#/">Về trang chính</a></div>`;
  const icon = isAll ? '📚' : isNone ? '📥' : t.icon;
  const name = isAll ? 'Tất cả bài' : isNone ? 'Chưa xếp chủ đề' : t.name;
  const list = videosIn(topicId);
  const sort = db.settings.sort;
  const addHref = isAll || isNone ? '#/them' : `#/them?cd=${topicId}`;
  if (!list.length) {
    return `
    <div class="thead"><span class="ticon">${esc(icon)}</span><h1>${esc(name)}<span class="tcount">Chưa có bài nào</span></h1></div>
    <div class="empty"><b>Chủ đề này chưa có bài.</b>Ba bấm nút dưới để dán link YouTube vào.<br>
      <a class="btn primary big" href="${addHref}">＋ Thêm bài vào “${esc(name)}”</a></div>`;
  }
  return `
    <div class="thead">
      <span class="ticon">${esc(icon)}</span>
      <h1>${esc(name)}<span class="tcount">${count(list.length)} · ${sort === 'az' ? 'xếp theo chữ cái A → Z' : 'bài mới thêm ở trên cùng'}</span></h1>
      <a class="btn primary" href="${addHref}">＋ Thêm bài</a>
    </div>
    <div class="tools">
      <input id="tq" class="input" type="search" autocomplete="off" placeholder="🔍 Tìm trong chủ đề này…" aria-label="Tìm trong chủ đề này">
      <div class="seg" role="group" aria-label="Cách xếp">
        <button data-sort="az" aria-pressed="${sort === 'az'}">A → Z</button>
        <button data-sort="new" aria-pressed="${sort === 'new'}">Mới thêm</button>
      </div>
    </div>
    ${sort === 'az' ? letterBar(list) : ''}
    <div id="tlist">${videoList(list, { sort, hideTopic: topicId })}</div>`;
}

function bindTopicView(topicId) {
  $$('[data-sort]').forEach((b) => {
    b.onclick = () => { db.settings.sort = b.dataset.sort; save(); render(); };
  });
  $$('[data-letter]').forEach((b) => {
    b.onclick = () => { const el = document.getElementById('L-' + encodeURIComponent(b.dataset.letter)); if (el) el.scrollIntoView(); };
  });
  const tq = $('#tq');
  if (tq) {
    tq.oninput = () => {
      const words = plain(tq.value).split(/\s+/).filter(Boolean);
      const list = videosIn(topicId).filter((v) => matches(v, words));
      $('#tlist').innerHTML = list.length
        ? videoList(list, { sort: db.settings.sort, hideTopic: topicId, words })
        : `<div class="empty"><b>Không có bài nào khớp.</b>Ba thử gõ ít chữ hơn.</div>`;
    };
  }
}

function bindSearch(onChange) {
  const q = $('#q');
  const clear = $('#q-clear');
  q.oninput = () => { query = q.value; clear.hidden = !query; onChange(); };
  clear.onclick = () => { q.value = ''; query = ''; clear.hidden = true; onChange(); q.focus(); };
}

function bindAddTopic() {
  const b = $('#add-topic');
  if (b) b.onclick = async () => {
    const r = await topicBox(null);
    if (r) { const t = addTopic(r.name, r.icon); toast(`Đã thêm chủ đề “${t.name}”`); location.hash = '#/cd/' + t.id; }
  };
}

/** Trang chính và trang chủ đề. Máy rộng (nằm ngang): cột chủ đề bên trái, bài bên phải. */
function browse(topicId) {
  const app = $('#app');
  const wide = WIDE.matches;
  const sideTop = `${searchBox(query)}<a class="btn primary big" href="${topicId && topicId !== 'all' && topicId !== 'none' ? '#/them?cd=' + topicId : '#/them'}"><span class="icon">＋</span> Thêm bài mới</a><a class="btn big" href="#/dien"><span class="icon">🎤</span> Buổi diễn${db.sets.length ? ` (${db.sets.length} danh sách)` : ''}</a>${backupBanner()}`;

  if (wide) {
    const shown = topicId || 'all';
    app.innerHTML = `<div class="page">${header()}
      <div class="layout wide">
        <aside class="side">${sideTop}${topicList(query.trim() ? null : shown)}</aside>
        <main id="main"></main>
      </div></div>`;
    const fill = () => {
      const main = $('#main');
      if (query.trim()) { main.innerHTML = searchResults(); }
      else { main.innerHTML = topicView(shown); bindTopicView(shown); }
      $$('.tlist a').forEach((a) => {
        const on = !query.trim() && a.getAttribute('href') === '#/cd/' + shown;
        if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
    };
    bindSearch(fill);
    bindAddTopic();
    fill();
    return;
  }

  if (topicId) {
    app.innerHTML = `<div class="page">${header()}<a class="btn back" href="#/">‹ Về trang chính</a><main>${topicView(topicId)}</main></div>`;
    bindTopicView(topicId);
    return;
  }

  app.innerHTML = `<div class="page">${header()}<div class="side">${sideTop}<div id="results"></div></div></div>`;
  const fill = () => {
    const box = $('#results');
    box.innerHTML = query.trim() ? searchResults() : `<h2 style="margin:8px 0 12px">Chọn chủ đề</h2>${topicGrid()}`;
    bindAddTopic();
  };
  bindSearch(fill);
  fill();
}

/* ---------- phát video ngay trong app ---------- */

/** Trình phát nhúng của YouTube cần mạng. Bài đã tải bằng Premium chỉ phát không mạng được trong ứng dụng YouTube,
    nên màn hình này luôn có nút "Mở trong ứng dụng YouTube" để dự phòng. */
function player(videoId, setId) {
  const v = videoById(videoId);
  if (!v) { location.replace('#/'); return; }
  // Đang diễn theo danh sách: hiện "Bài 3 / 8" và nút sang bài kế.
  const set = setId ? setById(setId) : null;
  let setNav = '';
  if (set) {
    const list = setVideos(set);
    const i = list.findIndex((x) => x.id === v.id);
    if (i !== -1) {
      const prev = list[i - 1];
      const next = list[i + 1];
      setNav = `<div class="setbar">
        <p class="setpos">🎤 <b>${esc(set.name)}</b> · Bài ${i + 1} / ${list.length}</p>
        <div class="prow">
          <button class="btn" data-go="${prev ? prev.id : ''}" ${prev ? '' : 'disabled'}>‹ Bài trước</button>
          <button class="btn primary" data-go="${next ? next.id : ''}" ${next ? '' : 'disabled'}>Bài kế tiếp ›</button>
        </div>
        <p class="hint">${next ? `Kế tiếp: <b>${esc(next.title)}</b>` : 'Đây là bài cuối của danh sách.'}</p>
      </div>`;
    }
  }
  const topics = v.topicIds.map(topicById).filter(Boolean).map((t) => `${esc(t.icon)} ${esc(t.name)}`).join(' · ');
  const online = !isOffline();
  const src = `https://www.youtube.com/embed/${v.ytId}?autoplay=1&playsinline=1&rel=0&hl=vi`;
  const openYt = (primary) => primary
    ? `<a class="btn primary big" ${ytAppAttrs(v.ytId)}><span class="icon">▶</span> Phát bản đã tải trong YouTube</a>`
    : `<a class="btn" ${ytAppAttrs(v.ytId)}><span class="icon">↗</span> Mở trong ứng dụng YouTube</a>`;
  $('#app').innerHTML = `<div class="page">
    <button class="btn back" id="b-back">‹ Quay lại danh sách</button>
    <div class="pwrap ${setNav ? 'inset' : ''}">
      <h1 class="ptitle">${esc(v.title)}</h1>
      ${topics || v.note ? `<p class="pmeta">${topics}${v.note ? ` <span class="vnote">📝 ${esc(v.note)}</span>` : ''}</p>` : ''}
      ${online
        ? `<div class="player"><iframe src="${src}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
        : `<div class="banner"><p>📴 Đang không có mạng. Bài ba đã tải về sẽ phát bằng <b>ứng dụng YouTube</b>: bấm nút đỏ bên dưới. Phát xong ba bấm nút <b>Quay lại</b> của máy để về đây.</p></div>
           <div class="stack">${openYt(true)}<button class="btn" id="b-retry">↻ Có mạng rồi, phát ngay trong app</button></div>`}
      ${setNav}
      <div class="prow">
        ${online ? openYt(false) : ''}
        <a class="btn" href="#/sua/${v.id}"><span class="icon">✎</span> Sửa bài này</a>
      </div>
      ${online ? '<p class="hint">Nếu video không chịu phát ở đây, ba bấm “Mở trong ứng dụng YouTube”.</p>' : ''}
    </div></div>`;
  $('#b-back').onclick = () => (history.length > 1 ? history.back() : location.replace('#/'));
  const retry = $('#b-retry');
  if (retry) retry.onclick = () => player(videoId, setId);
  // Sang bài khác trong danh sách: thay trang hiện tại, để nút Quay lại vẫn về thẳng danh sách.
  $$('[data-go]').forEach((b) => (b.onclick = () => {
    if (!b.dataset.go) return;
    location.replace(`#/phat/${b.dataset.go}?ds=${set.id}`);
    // Mất mạng: mở luôn bài kế trong YouTube, khỏi bấm thêm lần nữa.
    if (isOffline()) { const nv = videoById(b.dataset.go); if (nv) setTimeout(() => openInYouTube(nv.ytId), 50); }
  }));
}

/* ---------- buổi diễn: danh sách bài theo thứ tự cho từng buổi ---------- */

/** Hộp gõ một cái tên (tạo / đổi tên danh sách buổi diễn). */
function nameBox({ title, value = '', placeholder = '', okLabel }) {
  return new Promise((resolve) => {
    const dlg = $('#modal');
    dlg.innerHTML = `
      <h2>${esc(title)}</h2>
      <label for="n-name"><b>Tên danh sách</b></label>
      <input id="n-name" class="input" maxlength="80" autocomplete="off" value="${esc(value)}" placeholder="${esc(placeholder)}">
      <p class="msg err" id="n-msg" hidden></p>
      <div class="stack">
        <button class="btn primary big" data-a="ok">${esc(okLabel)}</button>
        <button class="btn" data-a="no">Huỷ</button>
      </div>`;
    const input = $('#n-name', dlg);
    const ok = () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) { const m = $('#n-msg', dlg); m.textContent = 'Ba gõ tên danh sách nha.'; m.hidden = false; input.focus(); return; }
      dlg.close();
      resolve(name);
    };
    $('[data-a="ok"]', dlg).onclick = ok;
    // preventDefault: không thì phím Enter còn bấm luôn nút đang nằm dưới hộp sau khi hộp đóng.
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
    $('[data-a="no"]', dlg).onclick = () => { dlg.close(); resolve(null); };
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
    input.focus();
  });
}

function setsHome() {
  const sets = db.sets.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  $('#app').innerHTML = `<div class="page">${header()}
    <a class="btn back" href="#/">‹ Về trang chính</a>
    <div class="card">
      <h1>🎤 Buổi diễn</h1>
      <p class="hint">Mỗi buổi diễn là một danh sách bài xếp sẵn theo thứ tự ba sẽ chơi. Tới giờ chỉ cần mở ra và bấm “Bài kế tiếp”.</p>
      <div class="stack"><button class="btn primary big" id="new-set">＋ Tạo danh sách mới</button></div>
      ${sets.length ? `<ul class="mlist">${sets.map((x) => `
        <li><a class="srow" href="#/dien/${x.id}">
          <span class="ticon">🎤</span>
          <span class="tname">${esc(x.name)}<span class="tcount">${count(setVideos(x).length)}</span></span>
          <span class="go">Mở ›</span>
        </a></li>`).join('')}</ul>`
      : `<div class="empty" style="margin-top:16px"><b>Chưa có danh sách nào.</b>Ví dụ: “Đám cưới tối thứ Bảy”, “Nhà hàng Giáng sinh”.</div>`}
    </div></div>`;
  $('#new-set').onclick = async () => {
    const name = await nameBox({ title: 'Tạo danh sách buổi diễn', placeholder: 'Ví dụ: Đám cưới tối thứ Bảy', okLabel: '✓ Tạo danh sách' });
    if (!name) return;
    const x = { id: uid(), name, videoIds: [], createdAt: Date.now() };
    db.sets.push(x);
    if (!save()) return;
    // Thay trang "tạo" bằng trang danh sách, rồi mở luôn màn hình chọn bài.
    location.replace('#/dien/' + x.id);
    location.hash = '#/dien/' + x.id + '/them';
  };
}

function setView(setId) {
  const set = setById(setId);
  if (!set) { location.replace('#/dien'); return; }
  const list = setVideos(set);
  const play = (v) => `#/phat/${v.id}?ds=${set.id}`;
  $('#app').innerHTML = `<div class="page">${header()}
    <a class="btn back" href="#/dien">‹ Về các buổi diễn</a>
    <div class="thead"><span class="ticon">🎤</span><h1>${esc(set.name)}<span class="tcount">${list.length ? count(list.length) + ' · theo thứ tự diễn' : 'Chưa có bài nào'}</span></h1></div>
    ${list.length ? `<a class="btn primary big" href="${play(list[0])}"><span class="icon">▶</span> Bắt đầu diễn từ bài 1</a>` : ''}
    <div class="tools" style="margin-top:12px">
      <a class="btn ${list.length ? '' : 'primary big'}" href="#/dien/${set.id}/them">＋ ${list.length ? 'Thêm, bớt bài' : 'Chọn bài cho buổi diễn này'}</a>
      <button class="btn" id="set-rename">✎ Đổi tên</button>
      <button class="btn danger" id="set-del">🗑 Xoá danh sách</button>
    </div>
    <ul class="vlist">${list.map((v, i) => `
      <li class="vrow">
        <a class="vlink" href="${play(v)}">
          <span class="num">${i + 1}</span>
          <img class="thumb small" src="${ytThumb(v.ytId)}" alt="" loading="lazy">
          <span class="vtext"><span class="vtitle">${esc(v.title)}</span>${v.note ? `<span class="vnote">📝 ${esc(v.note)}</span>` : ''}</span>
        </a>
        <div class="vactions">
          <button class="btn small" data-up="${v.id}" ${i === 0 ? 'disabled' : ''} aria-label="Đưa ${esc(v.title)} lên">▲ Lên</button>
          <button class="btn small" data-down="${v.id}" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Đưa ${esc(v.title)} xuống">▼ Xuống</button>
          <button class="btn small" data-out="${v.id}" aria-label="Bỏ ${esc(v.title)} khỏi danh sách">✕ Bỏ</button>
        </div>
      </li>`).join('')}</ul>
  </div>`;

  const keepScroll = (fn) => { const y = window.scrollY; fn(); setView(setId); window.scrollTo(0, y); };
  const move = (id, d) => keepScroll(() => {
    set.videoIds = setVideos(set).map((v) => v.id); // dọn luôn các bài đã bị xoá khỏi kho
    const i = set.videoIds.indexOf(id);
    const j = i + d;
    if (i === -1 || j < 0 || j >= set.videoIds.length) return;
    [set.videoIds[i], set.videoIds[j]] = [set.videoIds[j], set.videoIds[i]];
    save();
  });
  $$('[data-up]').forEach((b) => (b.onclick = () => move(b.dataset.up, -1)));
  $$('[data-down]').forEach((b) => (b.onclick = () => move(b.dataset.down, 1)));
  $$('[data-out]').forEach((b) => (b.onclick = () => {
    const v = videoById(b.dataset.out);
    keepScroll(() => { set.videoIds = set.videoIds.filter((id) => id !== b.dataset.out); save(); });
    toast(`Đã bỏ “${v ? v.title : 'bài'}” khỏi danh sách (bài vẫn còn trong kho)`);
  }));
  $('#set-rename').onclick = async () => {
    const name = await nameBox({ title: 'Đổi tên danh sách', value: set.name, okLabel: '✓ Lưu tên' });
    if (name) { set.name = name; save(); setView(setId); }
  };
  $('#set-del').onclick = async () => {
    const yes = await confirmBox({
      title: `Xoá danh sách “${set.name}”?`,
      body: 'Chỉ xoá danh sách của buổi diễn này. Các bài <b>vẫn còn trong kho</b>.',
      safe: 'Không xoá',
      risky: 'Xoá danh sách',
    });
    if (!yes) return;
    db.sets = db.sets.filter((x) => x.id !== set.id);
    save();
    toast(`Đã xoá danh sách “${set.name}”`);
    location.replace('#/dien');
  };
}

/** Chọn bài cho một buổi diễn: bấm ＋ Chọn / ✓ Đã chọn. Mỗi lần bấm là lưu ngay. */
function setPicker(setId) {
  const set = setById(setId);
  if (!set) { location.replace('#/dien'); return; }
  let topic = 'all';
  const done = () => (history.length > 1 ? history.back() : location.replace('#/dien/' + set.id));
  if (!db.videos.length) {
    $('#app').innerHTML = `<div class="page"><button class="btn back" id="b-back">‹ Quay lại</button>
      <div class="empty"><b>Kho chưa có bài nào.</b>Ba thêm bài vào kho trước, rồi quay lại chọn bài cho buổi diễn.<br>
      <a class="btn primary big" href="#/them">＋ Thêm bài mới</a></div></div>`;
    $('#b-back').onclick = done;
    return;
  }
  $('#app').innerHTML = `<div class="page">
    <button class="btn back" id="b-back">‹ Quay lại danh sách</button>
    <h1>Chọn bài cho “${esc(set.name)}”</h1>
    <p class="hint" style="margin-bottom:12px">Bấm <b>＋ Chọn</b> cạnh bài ba sẽ chơi. Bấm lần nữa để bỏ chọn. Thứ tự diễn xếp sau cũng được.</p>
    <input id="pq" class="input" type="search" autocomplete="off" placeholder="🔍 Tìm bài (gõ không dấu cũng được)…" aria-label="Tìm bài">
    <div class="chips" id="p-topics" style="margin:12px 0"></div>
    <div id="p-list"></div>
    <div class="savebar"><button class="btn primary big" id="p-done"></button></div>
  </div>`;
  const pq = $('#pq');
  const drawChips = () => {
    const chip = (id, label) => `<button type="button" class="chip" data-t="${id}" aria-pressed="${topic === id}">${label}</button>`;
    $('#p-topics').innerHTML = chip('all', '📚 Tất cả') + db.topics.filter((t) => videosIn(t.id).length).map((t) => chip(t.id, `${esc(t.icon)} ${esc(t.name)}`)).join('');
    $$('#p-topics [data-t]').forEach((b) => (b.onclick = () => { topic = b.dataset.t; drawChips(); drawList(); }));
  };
  const drawDone = () => { $('#p-done').textContent = `✓ Xong (đã chọn ${setVideos(set).length} bài)`; };
  const drawList = () => {
    const words = plain(pq.value).split(/\s+/).filter(Boolean);
    const list = videosIn(topic).filter((v) => matches(v, words)).sort(byName);
    $('#p-list').innerHTML = list.length ? `<ul class="vlist">${list.map((v) => {
      const on = set.videoIds.includes(v.id);
      const names = v.topicIds.map(topicById).filter(Boolean).map((t) => `${esc(t.icon)} ${esc(t.name)}`).join(' · ');
      return `<li class="vrow">
        <span class="vlink">
          <img class="thumb small" src="${ytThumb(v.ytId)}" alt="" loading="lazy">
          <span class="vtext"><span class="vtitle">${highlight(v.title, words)}</span>${names ? `<span class="vmeta">${names}</span>` : ''}</span>
        </span>
        <div class="vactions"><button class="btn pick ${on ? 'primary' : ''}" data-pick="${v.id}" aria-pressed="${on}">${on ? '✓ Đã chọn' : '＋ Chọn'}</button></div>
      </li>`;
    }).join('')}</ul>` : `<div class="empty"><b>Không có bài nào khớp.</b>Ba thử gõ ít chữ hơn hoặc chọn “Tất cả”.</div>`;
  };
  $('#p-list').onclick = (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const id = b.dataset.pick;
    const on = set.videoIds.includes(id);
    set.videoIds = on ? set.videoIds.filter((x) => x !== id) : [...set.videoIds, id];
    save();
    b.classList.toggle('primary', !on);
    b.setAttribute('aria-pressed', !on);
    b.textContent = on ? '＋ Chọn' : '✓ Đã chọn';
    drawDone();
  };
  pq.oninput = drawList;
  $('#b-back').onclick = done;
  $('#p-done').onclick = done;
  drawChips();
  drawList();
  drawDone();
}

/* ---------- thêm / sửa bài ---------- */

let pendingShare = null; // link nhận từ nút "Chia sẻ" của YouTube

function editor(videoId, presetTopic) {
  const editing = videoId ? videoById(videoId) : null;
  if (videoId && !editing) { location.replace('#/'); return; }
  const app = $('#app');
  const st = {
    ytId: editing ? editing.ytId : null,
    title: editing ? editing.title : '',
    titleTouched: !!editing,
    topics: new Set(editing ? editing.topicIds.filter(topicById) : presetTopic && topicById(presetTopic) ? [presetTopic] : []),
    note: editing ? editing.note || '' : '',
  };
  const share = pendingShare;
  pendingShare = null;

  app.innerHTML = `<div class="page">
    <button class="btn back" id="b-back">‹ Quay lại</button>
    <h1 style="margin-bottom:16px">${editing ? 'Sửa bài' : 'Thêm bài mới'}</h1>
    <div class="form">
      <section>
        <h2>1. Link YouTube</h2>
        <div class="row">
          <input id="f-url" class="input" inputmode="url" autocomplete="off" placeholder="Dán link YouTube vào đây" value="${editing ? esc(ytUrl(editing.ytId)) : ''}">
          <button class="btn" id="b-paste"><span class="icon">📋</span> Dán link</button>
        </div>
        <p class="hint">Trong YouTube, bấm <b>Chia sẻ</b> → <b>Sao chép đường liên kết</b>, rồi quay lại đây bấm <b>Dán link</b>.</p>
        <p class="msg" id="url-msg" hidden></p>
        <div id="preview"></div>
      </section>
      <section>
        <h2>2. Tên bài</h2>
        <input id="f-title" class="input" maxlength="200" autocomplete="off" value="${esc(st.title)}" placeholder="Tên bài sẽ tự hiện khi dán link">
        <p class="hint">Bài được xếp theo chữ cái đầu của tên này. Ba có thể sửa cho ngắn gọn, ví dụ “Đêm Thánh Vô Cùng”.</p>
      </section>
      <section>
        <h2>3. Chọn chủ đề <small>(chọn được nhiều chủ đề)</small></h2>
        <div class="chips" id="f-topics"></div>
      </section>
      <section>
        <h2>Ghi chú <small>(không bắt buộc)</small></h2>
        <input id="f-note" class="input" maxlength="200" autocomplete="off" value="${esc(st.note)}" placeholder="Ví dụ: tông Rê, kèn Sax, đệm cho ca sĩ">
      </section>
      <p class="msg err" id="save-msg" hidden></p>
      <div class="savebar"><button class="btn primary big" id="b-save">✓ Lưu bài</button></div>
      ${editing ? `<div class="stack"><button class="btn danger" id="b-del">🗑 Xoá bài này khỏi kho</button></div>` : ''}
    </div></div>`;

  const urlIn = $('#f-url');
  const titleIn = $('#f-title');
  const msg = $('#url-msg');
  const say = (text, kind) => { msg.innerHTML = text; msg.className = 'msg ' + kind; msg.hidden = !text; };

  function drawTopics() {
    $('#f-topics').innerHTML =
      db.topics.map((t) => `<button type="button" class="chip" data-id="${t.id}" aria-pressed="${st.topics.has(t.id)}">${esc(t.icon)} ${esc(t.name)}</button>`).join('') +
      `<button type="button" class="chip add" id="b-newtopic">＋ Chủ đề mới</button>`;
    $$('#f-topics [data-id]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.id;
        if (st.topics.has(id)) st.topics.delete(id); else st.topics.add(id);
        b.setAttribute('aria-pressed', st.topics.has(id));
      };
    });
    $('#b-newtopic').onclick = async () => {
      const r = await topicBox(null);
      if (r) { const t = addTopic(r.name, r.icon); st.topics.add(t.id); drawTopics(); toast(`Đã thêm chủ đề “${t.name}”`); }
    };
  }
  drawTopics();

  let lookup = 0;
  async function readLink() {
    const id = parseYouTubeId(urlIn.value);
    $('#preview').innerHTML = '';
    if (!urlIn.value.trim()) { st.ytId = null; say('', 'info'); return; }
    if (!id) {
      st.ytId = null;
      say(/list=/.test(urlIn.value) ? '⚠️ Đây là link danh sách phát. Ba mở từng bài rồi chép link của bài đó nha.' : '⚠️ Link này không phải link video YouTube. Ba kiểm tra lại nha.', 'err');
      return;
    }
    st.ytId = id;
    const dup = videoByYt(id);
    if (dup && (!editing || dup.id !== editing.id)) {
      const where = dup.topicIds.map(topicById).filter(Boolean).map((t) => t.name).join(', ') || 'Chưa xếp chủ đề';
      say(`ℹ️ Bài này đã có trong kho rồi: “${esc(dup.title)}” (${esc(where)}). <a href="#/sua/${dup.id}">Mở bài đó để sửa</a>`, 'err');
      return;
    }
    $('#preview').innerHTML = `<div class="preview"><img src="${ytThumb(id)}" alt=""><span>✓ Đã nhận link video.</span></div>`;
    if (st.titleTouched && titleIn.value.trim()) { say('', 'info'); return; }
    say('⏳ Đang lấy tên bài…', 'info');
    const mine = ++lookup;
    const info = await fetchTitle(id);
    if (mine !== lookup) return;
    if (info) {
      if (!st.titleTouched || !titleIn.value.trim()) { titleIn.value = info.title; st.titleTouched = false; }
      say(`✓ Đã lấy tên bài${info.author ? ` (kênh ${esc(info.author)})` : ''}. Ba sửa tên ở mục 2 nếu muốn.`, 'ok');
    } else {
      say('Không tự lấy được tên bài (có thể đang mất mạng). Ba gõ tên bài ở mục 2 nha.', 'info');
      titleIn.focus();
    }
  }

  urlIn.addEventListener('input', readLink);
  titleIn.addEventListener('input', () => { st.titleTouched = true; });
  $('#b-paste').onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) throw new Error('empty');
      urlIn.value = text.trim();
      readLink();
    } catch (e) {
      say('Máy chưa cho dán tự động. Ba nhấn giữ vào ô link, rồi chọn <b>Dán</b>.', 'info');
      urlIn.focus();
    }
  };
  $('#b-back').onclick = () => (history.length > 1 ? history.back() : location.replace('#/'));

  $('#b-save').onclick = () => {
    const err = $('#save-msg');
    const fail = (t, el) => { err.textContent = t; err.hidden = false; if (el) el.focus(); };
    if (!st.ytId) return fail('Ba dán link YouTube ở mục 1 trước nha.', urlIn);
    const dup = videoByYt(st.ytId);
    if (dup && (!editing || dup.id !== editing.id)) return fail('Bài này đã có trong kho rồi. Ba mở bài đó để sửa nha.', urlIn);
    const title = titleIn.value.trim().replace(/\s+/g, ' ');
    if (!title) return fail('Ba gõ tên bài ở mục 2 nha.', titleIn);
    const note = $('#f-note').value.trim();
    const topicIds = [...st.topics];
    if (editing) {
      Object.assign(editing, { ytId: st.ytId, title, note, topicIds });
    } else {
      db.videos.push({ id: uid(), ytId: st.ytId, title, note, topicIds, addedAt: Date.now() });
    }
    if (!save()) return;
    const names = topicIds.map(topicById).map((t) => t.name);
    toast(`✓ Đã lưu “${title}”${names.length ? ' vào ' + names.join(', ') : ''}`);
    location.replace(topicIds.length ? '#/cd/' + (presetTopic && topicIds.includes(presetTopic) ? presetTopic : topicIds[0]) : '#/cd/none');
  };

  if (editing) {
    $('#preview').innerHTML = `<div class="preview"><img src="${ytThumb(editing.ytId)}" alt=""><span>✓ Link video đang dùng.</span></div>`;
    $('#b-del').onclick = async () => {
      const yes = await confirmBox({
        title: 'Xoá bài này khỏi kho?',
        body: `“${esc(editing.title)}” sẽ bị bỏ khỏi danh sách. Video trên YouTube và bản ba đã tải về <b>không</b> bị ảnh hưởng.`,
        safe: 'Không xoá',
        risky: 'Xoá bài',
      });
      if (!yes) return;
      db.videos = db.videos.filter((v) => v.id !== editing.id);
      db.sets.forEach((x) => { x.videoIds = x.videoIds.filter((id) => id !== editing.id); });
      save();
      toast(`Đã xoá “${editing.title}”`);
      history.length > 1 ? history.back() : location.replace('#/');
    };
  }

  if (share) {
    urlIn.value = share.link || '';
    if (share.title && !parseYouTubeId(share.title)) { titleIn.value = share.title; }
    readLink();
  } else if (!editing) {
    urlIn.focus();
  }
}

/* ---------- quản lý chủ đề ---------- */

function manageTopics() {
  const app = $('#app');
  app.innerHTML = `<div class="page">${header()}
    <a class="btn back" href="#/cai-dat">‹ Về Cài đặt</a>
    <div class="card">
      <h1>Sửa, xếp lại chủ đề</h1>
      <p class="hint">Bấm ▲ ▼ để đổi thứ tự hiện trên trang chính. Xoá chủ đề thì các bài vẫn còn trong kho.</p>
      <div class="stack"><button class="btn primary" id="add-topic">＋ Thêm chủ đề mới</button></div>
      <ul class="mlist">${db.topics.map((t, i) => `
        <li class="mrow">
          <span class="ticon">${esc(t.icon)}</span>
          <span class="tname">${esc(t.name)}<span class="tcount">${count(videosIn(t.id).length)}</span></span>
          <span class="btns">
            <button class="btn small" data-up="${t.id}" ${i === 0 ? 'disabled' : ''} aria-label="Đưa ${esc(t.name)} lên">▲ Lên</button>
            <button class="btn small" data-down="${t.id}" ${i === db.topics.length - 1 ? 'disabled' : ''} aria-label="Đưa ${esc(t.name)} xuống">▼ Xuống</button>
            <button class="btn small" data-edit="${t.id}">✎ Đổi tên</button>
            <button class="btn small danger" data-del="${t.id}">🗑 Xoá</button>
          </span>
        </li>`).join('')}
      </ul>
    </div></div>`;
  const move = (id, d) => {
    const i = db.topics.findIndex((t) => t.id === id);
    const j = i + d;
    if (j < 0 || j >= db.topics.length) return;
    [db.topics[i], db.topics[j]] = [db.topics[j], db.topics[i]];
    save();
    manageTopics();
    const again = $(`[data-${d < 0 ? 'up' : 'down'}="${id}"]`);
    (again && !again.disabled ? again : $(`[data-edit="${id}"]`)).focus();
  };
  $$('[data-up]').forEach((b) => (b.onclick = () => move(b.dataset.up, -1)));
  $$('[data-down]').forEach((b) => (b.onclick = () => move(b.dataset.down, 1)));
  $$('[data-edit]').forEach((b) => (b.onclick = async () => {
    const t = topicById(b.dataset.edit);
    const r = await topicBox(t);
    if (r) { Object.assign(t, r); save(); manageTopics(); toast('Đã đổi tên chủ đề'); }
  }));
  $$('[data-del]').forEach((b) => (b.onclick = async () => {
    const t = topicById(b.dataset.del);
    const n = videosIn(t.id).length;
    const yes = await confirmBox({
      title: `Xoá chủ đề “${t.name}”?`,
      body: n ? `${n} bài trong chủ đề này <b>vẫn còn trong kho</b>, chỉ không nằm trong chủ đề này nữa. Bài nào không còn chủ đề nào sẽ hiện ở “Chưa xếp chủ đề”.` : 'Chủ đề này chưa có bài nào.',
      safe: 'Không xoá',
      risky: 'Xoá chủ đề',
    });
    if (!yes) return;
    db.topics = db.topics.filter((x) => x.id !== t.id);
    db.videos.forEach((v) => { v.topicIds = v.topicIds.filter((id) => id !== t.id); });
    save();
    manageTopics();
    toast(`Đã xoá chủ đề “${t.name}”`);
  }));
  $('#add-topic').onclick = async () => {
    const r = await topicBox(null);
    if (r) { addTopic(r.name, r.icon); manageTopics(); toast(`Đã thêm chủ đề “${r.name}”`); }
  };
}

/* ---------- cài đặt & sao lưu ---------- */

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

function backupFile() {
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const body = JSON.stringify({ app: APP_ID, version: 1, savedAt: d.toISOString(), topics: db.topics, videos: db.videos, sets: db.sets }, null, 1);
  return new File([body], `bao-saxophone-${stamp}.json`, { type: 'application/json' });
}

/** Khôi phục là CHỈ THÊM: bài và chủ đề đang có không bị xoá hay ghi đè. */
function mergeBackup(data) {
  if (!data || data.app !== APP_ID || !Array.isArray(data.topics) || !Array.isArray(data.videos)) throw new Error('not-ours');
  const idMap = {};
  let newTopics = 0;
  let newVideos = 0;
  let newSets = 0;
  const vidMap = {};
  data.topics.forEach((t) => {
    if (!t || !t.name) return;
    const same = db.topics.find((x) => plain(x.name) === plain(t.name));
    if (same) idMap[t.id] = same.id;
    else { const nt = { id: uid(), name: String(t.name), icon: t.icon || '🎵' }; db.topics.push(nt); idMap[t.id] = nt.id; newTopics++; }
  });
  data.videos.forEach((v) => {
    if (!v || !/^[A-Za-z0-9_-]{11}$/.test(v.ytId || '')) return;
    const ids = (v.topicIds || []).map((id) => idMap[id]).filter(Boolean);
    const have = videoByYt(v.ytId);
    if (have) { have.topicIds = [...new Set([...have.topicIds, ...ids])]; vidMap[v.id] = have.id; return; }
    const nid = uid();
    vidMap[v.id] = nid;
    db.videos.push({ id: nid, ytId: v.ytId, title: String(v.title || 'Bài chưa đặt tên'), note: String(v.note || ''), topicIds: ids, addedAt: v.addedAt || Date.now() });
    newVideos++;
  });
  // Buổi diễn: chỉ thêm danh sách chưa có (so theo tên), không đụng danh sách đang có.
  (Array.isArray(data.sets) ? data.sets : []).forEach((x) => {
    if (!x || !x.name || db.sets.some((y) => plain(y.name) === plain(x.name))) return;
    db.sets.push({ id: uid(), name: String(x.name), videoIds: [...new Set((x.videoIds || []).map((id) => vidMap[id]).filter(Boolean))], createdAt: x.createdAt || Date.now() });
    newSets++;
  });
  return { newTopics, newVideos, newSets };
}

function settings() {
  const app = $('#app');
  const sizes = [['lg', 'Lớn'], ['xl', 'Rất lớn'], ['xxl', 'Cực lớn']];
  const last = db.lastBackup ? new Date(db.lastBackup).toLocaleDateString('vi-VN') : 'chưa sao lưu lần nào';
  const canShareFile = navigator.canShare && (() => { try { return navigator.canShare({ files: [backupFile()] }); } catch (e) { return false; } })();
  app.innerHTML = `<div class="page">${header()}
    <a class="btn back" href="#/">‹ Về trang chính</a>
    <h1 style="margin-bottom:16px">Cài đặt</h1>
    <div class="card">
      <h2>Cỡ chữ</h2>
      <div class="seg" role="group" aria-label="Cỡ chữ">${sizes.map(([k, n]) => `<button data-size="${k}" aria-pressed="${db.settings.size === k}">${n}</button>`).join('')}</div>
    </div>
    <div class="card">
      <h2>Chủ đề</h2>
      <p>Đang có ${db.topics.length} chủ đề.</p>
      <div class="stack"><a class="btn" href="#/chu-de">✎ Thêm, đổi tên, xếp lại, xoá chủ đề</a></div>
    </div>
    <div class="card">
      <h2>Sao lưu danh sách</h2>
      <p>Danh sách bài chỉ nằm trên máy này (${count(db.videos.length)}). Nên lưu một file sao lưu mỗi tháng, gửi qua Zalo cho con giữ giùm.</p>
      <p><b>Lần sao lưu gần nhất:</b> ${esc(last)}</p>
      <div class="stack">
        ${canShareFile ? '<button class="btn primary" id="b-share">📤 Gửi file sao lưu (Zalo, Gmail…)</button>' : ''}
        <button class="btn ${canShareFile ? '' : 'primary'}" id="b-export">💾 Lưu file sao lưu vào máy</button>
        <label class="btn" for="f-import">📂 Khôi phục từ file sao lưu</label>
        <input type="file" id="f-import" accept=".json,application/json" hidden>
      </div>
      <p class="hint">Khôi phục chỉ <b>thêm</b> bài còn thiếu, không xoá bài đang có.</p>
    </div>
    <div class="card" id="install-card" ${installPrompt ? '' : 'hidden'}>
      <h2>Đưa app ra màn hình chính</h2>
      <p>Để lần sau chỉ cần bấm biểu tượng là mở, như các app khác.</p>
      <div class="stack"><button class="btn primary" id="b-install">📲 Cài vào màn hình chính</button></div>
    </div>
    ${storageBroken ? '<div class="banner"><p>⚠️ Lần lưu gần nhất bị lỗi. Ba nên sao lưu ngay.</p></div>' : ''}
  </div>`;

  $$('[data-size]').forEach((b) => (b.onclick = () => { db.settings.size = b.dataset.size; save(); applySize(); settings(); }));
  const markSaved = () => { db.lastBackup = Date.now(); save(); };
  $('#b-export').onclick = () => {
    const f = backupFile();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    markSaved();
    toast(`Đã lưu file “${f.name}” vào mục Tải về`);
    settings();
  };
  const share = $('#b-share');
  if (share) share.onclick = async () => {
    try {
      await navigator.share({ files: [backupFile()], title: 'Sao lưu Bảo Saxophone' });
      markSaved();
      toast('Đã gửi file sao lưu');
      settings();
    } catch (e) { /* ba bấm huỷ */ }
  };
  $('#f-import').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const r = mergeBackup(JSON.parse(await file.text()));
      save();
      toast(`✓ Đã khôi phục: thêm ${r.newVideos} bài, ${r.newTopics} chủ đề, ${r.newSets} danh sách buổi diễn`);
      settings();
    } catch (err) {
      toast('⚠️ File này không phải file sao lưu của Bảo Saxophone.');
    }
  };
  const inst = $('#b-install');
  if (inst) inst.onclick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    $('#install-card').hidden = true;
  };
}

function guide() {
  $('#app').innerHTML = `<div class="page">${header()}
    <a class="btn back" href="#/">‹ Về trang chính</a>
    <h1 style="margin-bottom:16px">Cách dùng</h1>
    <div class="card guide">
      <h2>🎵 Lưu một bài mới</h2>
      <ol>
        <li>Mở bài đó trong <b>YouTube</b>, bấm <b>Chia sẻ</b>.</li>
        <li><b>Cách nhanh:</b> chọn biểu tượng <b>Bảo Saxophone</b> trong danh sách chia sẻ, app sẽ tự mở với link đã dán sẵn.<br>
            <b>Cách khác:</b> bấm <b>Sao chép đường liên kết</b>, mở app này, bấm <b>＋ Thêm bài mới</b> rồi bấm <b>📋 Dán link</b>.</li>
        <li>Tên bài tự hiện ra. Ba sửa cho ngắn gọn nếu muốn.</li>
        <li>Chọn chủ đề (chọn được nhiều chủ đề), rồi bấm <b>✓ Lưu bài</b>.</li>
      </ol>
    </div>
    <div class="card guide">
      <h2>🔎 Tìm bài khi đi diễn</h2>
      <ol>
        <li>Bấm vào chủ đề (ví dụ <b>Giáng sinh</b>): các bài xếp theo chữ cái A → Z. Bấm chữ cái ở trên để nhảy nhanh.</li>
        <li>Hoặc gõ vào ô <b>Tìm bài</b>: gõ không dấu cũng ra, ví dụ “dem thanh” ra “Đêm Thánh Vô Cùng”.</li>
        <li>Bấm <b>▶ Phát</b> để xem bài ngay trong app (cần có mạng). Bấm nút ⛶ ở góc video để phóng to toàn màn hình.</li>
        <li>Chỗ diễn không có mạng? Cứ bấm <b>▶ Phát</b> như thường: app tự mở <b>ứng dụng YouTube</b> để phát bản ba đã tải bằng YouTube Premium. Phát xong bấm nút <b>Quay lại</b> của máy để về app. Bài nào <b>chưa tải</b> thì không phát được khi mất mạng, nên trước buổi diễn ba nhớ tải đủ các bài.</li>
      </ol>
    </div>
    <div class="card guide">
      <h2>🎤 Soạn bài cho một buổi diễn</h2>
      <ol>
        <li>Ở trang chính bấm <b>🎤 Buổi diễn</b>, rồi <b>＋ Tạo danh sách mới</b>, đặt tên, ví dụ “Đám cưới tối thứ Bảy”.</li>
        <li>Bấm <b>＋ Chọn</b> cạnh những bài sẽ chơi. Xong thì dùng <b>▲ Lên</b>, <b>▼ Xuống</b> để xếp đúng thứ tự diễn.</li>
        <li>Tới giờ diễn: mở danh sách, bấm <b>▶ Bắt đầu diễn</b>. Hết bài thì bấm <b>Bài kế tiếp ›</b>, không phải quay ra tìm.</li>
        <li>Danh sách được giữ lại, lần sau có buổi tương tự ba mở ra dùng tiếp.</li>
      </ol>
    </div>
    <div class="card guide">
      <h2>✎ Sửa hoặc xoá</h2>
      <p>Bấm <b>Sửa</b> cạnh bài để đổi tên, đổi chủ đề, thêm ghi chú (tông, kiểu kèn…) hoặc xoá bài khỏi kho. Xoá ở đây không đụng tới video trên YouTube.</p>
    </div>
    <div class="card guide">
      <h2>💾 Giữ danh sách an toàn</h2>
      <p>Danh sách chỉ nằm trên máy này. Mỗi tháng vào <b>Cài đặt → Gửi file sao lưu</b>, gửi qua Zalo cho con. Đổi máy thì mở app trên máy mới, vào <b>Cài đặt → Khôi phục từ file sao lưu</b>.</p>
    </div>
  </div>`;
}

/* ---------------- điều hướng ---------------- */

function applySize() {
  document.documentElement.className = 'size-' + (db.settings.size || 'lg');
}

function render() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(qs || '');
  window.scrollTo(0, 0);
  switch (parts[0]) {
    case undefined: return browse(null);
    case 'cd': return browse(parts[1] || 'all');
    case 'them': return editor(null, params.get('cd'));
    case 'sua': return editor(parts[1]);
    case 'phat': return player(parts[1], params.get('ds'));
    case 'dien': return !parts[1] ? setsHome() : parts[2] === 'them' ? setPicker(parts[1]) : setView(parts[1]);
    case 'chu-de': return manageTopics();
    case 'cai-dat': return settings();
    case 'huong-dan': return guide();
    default: location.replace('#/');
  }
}

/** Mở từ nút "Chia sẻ" của YouTube: ?text=… hoặc ?url=… */
function takeShare() {
  const p = new URLSearchParams(location.search);
  if (!p.has('text') && !p.has('url') && !p.has('title')) return false;
  const all = [p.get('url'), p.get('text'), p.get('title')].filter(Boolean).join(' ');
  const id = parseYouTubeId(all);
  pendingShare = { link: id ? ytUrl(id) : (p.get('url') || p.get('text') || ''), title: p.get('title') || '' };
  history.replaceState(null, '', location.pathname + '#/them');
  return true;
}

// Ảnh bìa video không tải được (mất mạng, video bị gỡ): ẩn đi thay vì hiện ảnh vỡ.
document.addEventListener('error', (e) => {
  if (e.target instanceof HTMLImageElement && e.target.classList.contains('thumb')) e.target.classList.add('noimg');
}, true);

window.addEventListener('hashchange', render);
// Mất mạng mà bấm Phát: vẫn sang màn hình phát (để lúc quay lại thấy đúng bài, "Bài 3 / 8"),
// đồng thời mở luôn bản đã tải trong ứng dụng YouTube. Trong app không thể phát bản đã tải.
document.addEventListener('click', (e) => {
  if (!isOffline() || e.defaultPrevented || e.button !== 0) return;
  const a = e.target.closest && e.target.closest('a[href^="#/phat/"]');
  if (!a) return;
  const v = videoById(a.getAttribute('href').slice('#/phat/'.length).split('?')[0]);
  if (v) setTimeout(() => openInYouTube(v.ytId), 50);
});
// Có mạng trở lại khi đang ở màn hình "không có mạng": tự phát lại trong app.
window.addEventListener('online', () => { if ($('#b-retry')) render(); });
// Xoay máy: chỉ vẽ lại trang chính và trang chủ đề (các trang khác không đổi bố cục, và vẽ lại sẽ làm video phát lại từ đầu).
WIDE.addEventListener('change', () => { if (/^(#\/?)?$|^#\/cd/.test(location.hash)) render(); });
window.addEventListener('storage', (e) => { if (e.key === STORE_KEY) { db = load(); render(); } });

applySize();
try { if (!localStorage.getItem(STORE_KEY)) save(); } catch (e) { storageBroken = true; }
takeShare();
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
