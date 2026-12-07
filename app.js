import {
  AI_PRESETS,
  getAiConfig,
  saveAiConfig,
  isAiConfigured,
  getSavedChat,
  saveChat,
  getNoteReply,
  saveNoteReply,
  buildChatSystemPrompt,
  buildSpecialReportPrompt,
  buildNoteReplyPrompt,
  streamAiCompletion,
  testAiConnection,
  renderAiMarkdown,
} from './ai.js';
import {
  getPhotoRepoConfig,
  savePhotoRepoConfig,
  isPhotoRepoConfigured,
  resolvePhotoUrl,
  uploadDiaryPhoto,
  deleteDiaryPhoto,
  testPhotoRepoConnection,
  clearPhotoCache,
} from './storage.js';

const STORAGE_KEYS = {
  CONFIG: 'my_ai_diary_gh_config_v1',
  INDEX: 'my_ai_diary_index_cache_v1',
  DAY_PREFIX: 'my_ai_diary_day_v1_',
  NOTE_PREFIX: 'my_ai_diary_note_v1_',
  NOTE_MOOD_PREFIX: 'my_ai_diary_note_mood_v1_',
  PHOTO_PREFIX: 'my_ai_diary_photos_v1_',
  STAR_PREFIX: 'my_ai_diary_star_v1_',
  NOTE_META: 'my_ai_diary_note_meta_v1',
  THEME: 'my_ai_diary_theme_v1',
};

const LIFE_MOODS = [
  { label: '开心' },
  { label: '松弛' },
  { label: '好吃' },
  { label: '小确幸' },
  { label: '放空' },
  { label: '累了' },
];

const MONTH_META = {
  '01': { en: 'JAN', full: 'JANUARY', cn: '一月', bg: '#1D2432', ink: '#F4F7FC', accent: '#93C5FD', sub: 'rgba(244,247,252,0.58)', layout: 'band' },
  '02': { en: 'FEB', full: 'FEBRUARY', cn: '二月', bg: '#7A1F33', ink: '#FBE8EE', accent: '#F4B8C8', sub: 'rgba(251,232,238,0.62)', layout: 'frame' },
  '03': { en: 'MAR', full: 'MARCH', cn: '三月', bg: '#16555E', ink: '#EFFAF6', accent: '#B6E5B2', sub: 'rgba(239,250,246,0.6)', layout: 'swiss' },
  '04': { en: 'APR', full: 'APRIL', cn: '四月', bg: '#C84E45', ink: '#FDF4EC', accent: '#F7D2A8', sub: 'rgba(253,244,236,0.62)', layout: 'band' },
  '05': { en: 'MAY', full: 'MAY', cn: '五月', bg: '#3E2457', ink: '#FAF2F8', accent: '#F5B8D0', sub: 'rgba(250,242,248,0.6)', layout: 'orb' },
  '06': { en: 'JUN', full: 'JUNE', cn: '六月', bg: '#1F56A6', ink: '#F4F8FF', accent: '#F8DF83', sub: 'rgba(244,248,255,0.62)', layout: 'swiss' },
  '07': { en: 'JUL', full: 'JULY', cn: '七月', bg: '#1A4B3E', ink: '#F7F3E6', accent: '#F2CE74', sub: 'rgba(247,243,230,0.6)', layout: 'frame' },
  '08': { en: 'AUG', full: 'AUGUST', cn: '八月', bg: '#F4EFE4', ink: '#1B1918', accent: '#D13B2E', sub: 'rgba(27,25,24,0.52)', layout: 'classic' },
  '09': { en: 'SEP', full: 'SEPTEMBER', cn: '九月', bg: '#5B6A49', ink: '#FAF6EE', accent: '#F3B8C8', sub: 'rgba(250,246,238,0.64)', layout: 'orb' },
  '10': { en: 'OCT', full: 'OCTOBER', cn: '十月', bg: '#E6B325', ink: '#171717', accent: '#171717', sub: 'rgba(23,23,23,0.58)', layout: 'swiss' },
  '11': { en: 'NOV', full: 'NOVEMBER', cn: '十一月', bg: '#2644C4', ink: '#F7F8FC', accent: '#F4BBD4', sub: 'rgba(247,248,252,0.62)', layout: 'band' },
  '12': { en: 'DEC', full: 'DECEMBER', cn: '十二月', bg: '#E84C22', ink: '#141414', accent: '#FFF7F2', sub: 'rgba(20,20,20,0.62)', layout: 'swiss' },
};

const state = {
  mode: 'local',
  activeView: 'feed',
  index: null,
  dayCache: new Map(),
  currentDate: null,
  calYear: 2026,
  calMonth: 11,
  openBookYm: null,
  selectedCalDate: null,
  aiChat: getSavedChat(),
  aiDraft: '',
  aiBusy: false,
  aiAbort: null,
  aiKbSettled: false,
  statsTab: 'data',
  statsThemeDirty: false,
  settingsOrigin: null,
  selectedDonutCat: null,
  swipeEnterDir: 0,
  returnTarget: null,
  scrollPositions: {},
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}月${Number(d)}日`;
}

function getWeekdayLabel(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return names[new Date(y, m - 1, d).getDay()] || '';
}

function getTodayDateStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function shiftDateStr(dateStr, deltaDays) {
  const [y, m, d] = String(dateStr || getTodayDateStr()).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function setNoteEditingMode(active) {
  document.body.classList.toggle('note-editing', Boolean(active));
}

function bringNoteCardIntoView(cardEl) {
  if (!cardEl) return;
  const doScroll = () => {
    const rect = cardEl.getBoundingClientRect();
    const targetY = Math.max(0, Math.round(rect.top + window.scrollY - 76));
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  };
  setTimeout(doScroll, 60);
  setTimeout(doScroll, 280);
}

function formatTokens(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return { val: (num / 1_000_000_000).toFixed(2), unit: 'B' };
  if (num >= 10_000_000) return { val: (num / 1_000_000).toFixed(1), unit: 'M' };
  if (num >= 1_000_000) return { val: (num / 1_000_000).toFixed(2), unit: 'M' };
  if (num >= 100_000) return { val: String(Math.round(num / 1_000)), unit: 'K' };
  if (num >= 1_000) return { val: (num / 1_000).toFixed(1), unit: 'K' };
  return { val: String(num), unit: '' };
}

function formatTokenStr(n) {
  const t = formatTokens(n);
  return `${t.val}${t.unit}`;
}

function showToast(msg, duration = 2400) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('visible'), duration);
}

function getGithubConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
    if (!raw) return { repo: 'yexiuy/my-ai-diary', branch: 'main', token: '' };
    return { repo: 'yexiuy/my-ai-diary', branch: 'main', token: '', ...JSON.parse(raw) };
  } catch {
    return { repo: 'yexiuy/my-ai-diary', branch: 'main', token: '' };
  }
}

function saveGithubConfig(cfg) {
  localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(cfg));
}

function getNoteMetaMap() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTE_META) || '{}') || {};
  } catch {
    return {};
  }
}

function setNoteUpdatedAt(dateStr, isoStr = new Date().toISOString()) {
  const meta = getNoteMetaMap();
  meta[dateStr] = isoStr;
  localStorage.setItem(STORAGE_KEYS.NOTE_META, JSON.stringify(meta));
}

function getUserNote(dateStr) {
  return localStorage.getItem(STORAGE_KEYS.NOTE_PREFIX + dateStr) || '';
}

function saveUserNote(dateStr, text) {
  const trimmed = text.trim();
  if (trimmed) localStorage.setItem(STORAGE_KEYS.NOTE_PREFIX + dateStr, trimmed);
  else localStorage.removeItem(STORAGE_KEYS.NOTE_PREFIX + dateStr);
  setNoteUpdatedAt(dateStr);
}

function getNoteMood(dateStr) {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.NOTE_MOOD_PREFIX + dateStr);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveNoteMood(dateStr, moodObj) {
  if (moodObj && moodObj.emoji) {
    localStorage.setItem(STORAGE_KEYS.NOTE_MOOD_PREFIX + dateStr, JSON.stringify(moodObj));
  } else {
    localStorage.removeItem(STORAGE_KEYS.NOTE_MOOD_PREFIX + dateStr);
  }
}

function isDayStarred(dateStr) {
  return localStorage.getItem(STORAGE_KEYS.STAR_PREFIX + dateStr) === '1';
}

function setDayStar(dateStr, starred) {
  if (starred) localStorage.setItem(STORAGE_KEYS.STAR_PREFIX + dateStr, '1');
  else localStorage.removeItem(STORAGE_KEYS.STAR_PREFIX + dateStr);
  setNoteUpdatedAt(dateStr);
}

function getStarredDatesSet() {
  const set = new Set();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(STORAGE_KEYS.STAR_PREFIX) && localStorage.getItem(k) === '1') {
      set.add(k.slice(STORAGE_KEYS.STAR_PREFIX.length));
    }
  }
  return set;
}

function getDayPhotos(dateStr) {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PHOTO_PREFIX + dateStr);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveDayPhotos(dateStr, photos) {
  if (Array.isArray(photos) && photos.length) {
    localStorage.setItem(STORAGE_KEYS.PHOTO_PREFIX + dateStr, JSON.stringify(photos));
  } else {
    localStorage.removeItem(STORAGE_KEYS.PHOTO_PREFIX + dateStr);
  }
  setNoteUpdatedAt(dateStr);
}

function getNotedDatesSet() {
  const set = new Set();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(STORAGE_KEYS.NOTE_PREFIX) && (localStorage.getItem(k) || '').trim()) {
      set.add(k.slice(STORAGE_KEYS.NOTE_PREFIX.length));
    }
    if (k && k.startsWith(STORAGE_KEYS.PHOTO_PREFIX)) {
      const dt = k.slice(STORAGE_KEYS.PHOTO_PREFIX.length);
      if (getDayPhotos(dt).length) set.add(dt);
    }
  }
  return set;
}

function openPhotoLightbox(url) {
  const dialog = $('photo-lightbox');
  if (!dialog || !url) return;
  const closeBox = () => {
    if (dialog.open) {
      dialog.classList.remove('open');
      setTimeout(() => {
        if (dialog.open) dialog.close();
      }, 170);
    }
  };
  dialog.innerHTML = `
    <div class="photo-lightbox-inner">
      <button type="button" class="photo-lightbox-close" id="photo-lightbox-close" aria-label="关闭大图">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
      </button>
      <img class="photo-lightbox-img" src="${escapeHtml(url)}" alt="手记大图" />
    </div>
  `;
  dialog.querySelector('#photo-lightbox-close')?.addEventListener('click', closeBox);
  dialog.querySelector('.photo-lightbox-inner')?.addEventListener('click', (e) => {
    if (e.target.classList.contains('photo-lightbox-inner') || e.target.classList.contains('photo-lightbox-img')) {
      closeBox();
    }
  });
  dialog.oncancel = (e) => {
    e.preventDefault();
    closeBox();
  };
  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => dialog.classList.add('open'));
}

function renderPhotoGridHtml(photos, { editable = false } = {}) {
  if (!Array.isArray(photos) || !photos.length) return '';
  const gridCls = photos.length === 1 ? 'single' : photos.length === 3 ? 'triple' : '';
  return `
    <div class="note-photo-grid ${gridCls}">
      ${photos
        .map(
          (p, i) => `
          <div class="note-photo-tile" data-photo-idx="${i}">
            <img class="note-photo-img" data-photo-key="${escapeHtml(p.key || '')}" alt="手记配图 ${i + 1}" loading="lazy" decoding="async" />
            ${editable ? `<button type="button" class="note-photo-del" data-photo-del="${i}" aria-label="删除照片">×</button>` : ''}
          </div>
        `
        )
        .join('')}
    </div>
  `;
}

function hydratePhotoGrid(container, dateStr, { editable = false, onChanged } = {}) {
  if (!container) return;
  const photos = getDayPhotos(dateStr);
  if (!photos.length) return;
  const fallbackToken = getGithubConfig().token || '';

  container.querySelectorAll('.note-photo-img').forEach(async (img, idx) => {
    const p = photos[idx];
    if (!p) return;
    try {
      const url = await resolvePhotoUrl(p, { fallbackToken });
      if (url) {
        img.src = url;
        img.dataset.resolvedUrl = url;
      }
    } catch {
      // ignore resolve error
    }
  });

  container.querySelectorAll('.note-photo-tile').forEach((tile) => {
    tile.addEventListener('click', (e) => {
      if (e.target.closest('.note-photo-del')) return;
      const img = tile.querySelector('.note-photo-img');
      const url = img?.dataset.resolvedUrl || img?.src;
      if (url) openPhotoLightbox(url);
    });
  });

  if (editable) {
    container.querySelectorAll('.note-photo-del').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.photoDel);
        const list = getDayPhotos(dateStr);
        const [removed] = list.splice(idx, 1);
        saveDayPhotos(dateStr, list);
        updateArchiveBadge();
        if (onChanged) onChanged();
        if (removed?.key) deleteDiaryPhoto(removed.key, { fallbackToken });
        pushNoteToGithub(dateStr, { silent: true });
        showToast('已删除配图');
      });
    });
  }
}

async function handlePhotoFilesUpload(dateStr, files, { onDone } = {}) {
  const arr = Array.from(files || []).filter((f) => f && f.type.startsWith('image/'));
  if (!arr.length) return;
  const fallbackToken = getGithubConfig().token || '';
  if (!isPhotoRepoConfigured(getPhotoRepoConfig(), fallbackToken)) {
    showToast('请先在「设置 → 独立照片仓库」填好照片库名', 3000);
    state.settingsOrigin = {
      view: state.activeView,
      bookYm: state.openBookYm,
      label: '手记',
    };
    switchView('settings', { preserveSettingsOrigin: true });
    return;
  }

  const existing = getDayPhotos(dateStr);
  const remain = Math.max(0, 4 - existing.length);
  if (remain <= 0) {
    showToast('每天最多配 4 张图');
    return;
  }
  const batch = arr.slice(0, remain);
  let uploaded = 0;

  for (let i = 0; i < batch.length; i++) {
    showToast(`正在压缩并上传第 ${i + 1}/${batch.length} 张…`, 4000);
    try {
      const meta = await uploadDiaryPhoto(dateStr, batch[i], { fallbackToken });
      existing.push(meta);
      saveDayPhotos(dateStr, existing);
      uploaded++;
    } catch (err) {
      showToast(err.message || '图片上传失败', 3600);
      break;
    }
  }

  if (uploaded > 0) {
    updateArchiveBadge();
    if (onDone) onDone();
    const res = await pushNoteToGithub(dateStr, { silent: true });
    if (res.ok) {
      showToast(`已上传 ${uploaded} 张配图并同步索引`);
    } else {
      showToast(`已上传 ${uploaded} 张配图到照片库`);
    }
  }
}

function renderUiIcon(name, size = 13) {
  const base = `class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  if (name === 'camera') {
    return `<svg ${base}><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/></svg>`;
  }
  if (name === 'calendar') {
    return `<svg ${base}><rect width="18" height="18" x="3" y="4" rx="2.5"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>`;
  }
  if (name === 'star') {
    return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  }
  if (name === 'pen') {
    return `<svg ${base}><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  }
  if (name === 'image') {
    return `<svg ${base}><rect width="18" height="18" x="3" y="3" rx="2.5"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/></svg>`;
  }
  if (name === 'sparkle') {
    return `<svg ${base}><path d="M12 3c.7 4.7 4.3 8.3 9 9-4.7.7-8.3 4.3-9 9-.7-4.7-4.3-8.3-9-9 4.7-.7 8.3-4.3 9-9Z"/></svg>`;
  }
  return '';
}

function updateArchiveBadge() {
  const btn = $('btn-open-archive');
  if (!btn) return;
  const union = new Set([...getStarredDatesSet(), ...getNotedDatesSet()]);
  btn.innerHTML = `${renderUiIcon('star', 12)}<span>${union.size ? `收藏与补记 · ${union.size}` : '收藏与补记'}</span>`;
}

function renderStarSvg(filled) {
  return filled
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const binary = atob(String(b64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function parseCleanGithubRepo(cfg) {
  return {
    cleanRepo: (cfg.repo || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, ''),
    branch: (cfg.branch || 'main').trim(),
    token: (cfg.token || '').trim(),
  };
}

async function fetchGithubNotesFile(cfg) {
  const { cleanRepo, branch, token } = parseCleanGithubRepo(cfg);
  if (!cleanRepo || !token) return null;
  const url = `https://api.github.com/repos/${cleanRepo}/contents/data/notes.json?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    cache: 'no-store',
  });
  if (res.status === 404) return { sha: null, payload: { updatedAt: null, notes: {} } };
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const meta = await res.json();
  const decoded = meta?.content ? JSON.parse(base64ToUtf8(meta.content)) : { updatedAt: null, notes: {} };
  return {
    sha: meta.sha || null,
    payload: {
      updatedAt: decoded?.updatedAt || null,
      notes: decoded?.notes && typeof decoded.notes === 'object' ? decoded.notes : {},
    },
  };
}

async function syncNotesFromRemote() {
  const cfg = getGithubConfig();
  try {
    let remoteNotes = null;
    if (state.mode === 'github' && cfg.token && cfg.repo) {
      const remote = await fetchGithubNotesFile(cfg);
      remoteNotes = remote?.payload?.notes || null;
    } else if (state.mode === 'local') {
      const localObj = await fetchLocalJson('data/notes.json').catch(() => null);
      remoteNotes = localObj?.notes || null;
    }
    if (!remoteNotes) return;

    const metaMap = getNoteMetaMap();
    let changedCurrent = false;
    for (const [dt, item] of Object.entries(remoteNotes)) {
      if (!item || typeof item !== 'object') continue;
      const localTs = metaMap[dt] ? Date.parse(metaMap[dt]) : 0;
      const remoteTs = item.updatedAt ? Date.parse(item.updatedAt) : 0;
      const hasLocal = Boolean(getUserNote(dt) || isDayStarred(dt) || getDayPhotos(dt).length);
      const shouldTake = !hasLocal || (remoteTs && remoteTs > localTs);
      if (shouldTake) {
        if (item.text) localStorage.setItem(STORAGE_KEYS.NOTE_PREFIX + dt, item.text);
        if (item.mood) saveNoteMood(dt, item.mood);
        if (Array.isArray(item.photos)) {
          if (item.photos.length) localStorage.setItem(STORAGE_KEYS.PHOTO_PREFIX + dt, JSON.stringify(item.photos));
          else localStorage.removeItem(STORAGE_KEYS.PHOTO_PREFIX + dt);
        }
        if (item.reply) saveNoteReply(dt, item.reply);
        if (typeof item.starred === 'boolean') {
          if (item.starred) localStorage.setItem(STORAGE_KEYS.STAR_PREFIX + dt, '1');
          else localStorage.removeItem(STORAGE_KEYS.STAR_PREFIX + dt);
        }
        if (item.updatedAt) setNoteUpdatedAt(dt, item.updatedAt);
        if (dt === state.currentDate) changedCurrent = true;
      }
    }
    updateArchiveBadge();
    if (state.activeView === 'calendar' && !state.openBookYm) renderTopCalendar();
    if (changedCurrent) renderTodayView();
  } catch {
    // Silent: remote notes sync is best-effort
  }
}

async function pushNoteToGithub(dateStr, { silent = false } = {}) {
  const cfg = getGithubConfig();
  const { cleanRepo, branch, token } = parseCleanGithubRepo(cfg);
  if (!cleanRepo || !token) return { ok: false, reason: 'no_token' };

  const attemptPut = async () => {
    const remote = await fetchGithubNotesFile(cfg);
    const notes = { ...(remote?.payload?.notes || {}) };
    const text = getUserNote(dateStr);
    const mood = getNoteMood(dateStr);
    const photos = getDayPhotos(dateStr);
    const reply = getNoteReply(dateStr);
    const starred = isDayStarred(dateStr);
    const nowIso = new Date().toISOString();

    if (text || reply || starred || photos.length) {
      notes[dateStr] = {
        text,
        ...(mood ? { mood } : {}),
        ...(photos.length ? { photos } : {}),
        reply,
        ...(starred ? { starred: true } : {}),
        updatedAt: nowIso,
      };
    } else {
      delete notes[dateStr];
    }

    const nextPayload = { updatedAt: nowIso, notes };
    const url = `https://api.github.com/repos/${cleanRepo}/contents/data/notes.json`;
    const body = {
      message: `note: update ${dateStr}`,
      content: utf8ToBase64(JSON.stringify(nextPayload, null, 2) + '\n'),
      branch,
      ...(remote?.sha ? { sha: remote.sha } : {}),
    };
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify(body),
    });
    return res;
  };

  try {
    let res = await attemptPut();
    if (res.status === 409) {
      res = await attemptPut();
    }
    if (res.ok) {
      if (!silent) showToast('已保存并同步到 GitHub');
      return { ok: true };
    }
    if (res.status === 403 || res.status === 404) {
      if (!silent) showToast('已存本地 · 写回 GitHub 需 Token 开启 Contents 读写权限', 3400);
      return { ok: false, reason: 'readonly' };
    }
    if (!silent) showToast(`已存本地 · GitHub 同步返回 ${res.status}`);
    return { ok: false, reason: `http_${res.status}` };
  } catch {
    if (!silent) showToast('已存本地（当前离线，联网后可再点保存同步）');
    return { ok: false, reason: 'network' };
  }
}

async function fetchFromGithub(repoPath, cfg) {
  const cleanRepo = cfg.repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
  const branch = (cfg.branch || 'main').trim();
  const url = `https://api.github.com/repos/${cleanRepo}/contents/${repoPath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github.raw+json',
      Authorization: `Bearer ${cfg.token.trim()}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub ${res.status}: ${errText.slice(0, 100)}`);
  }
  return res.json();
}

async function fetchLocalJson(relPath) {
  const res = await fetch(`../${relPath}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Local ${res.status}`);
  return res.json();
}

function getModeLabel() {
  if (state.mode === 'github') return '已连接私有库';
  if (state.mode === 'local') return '本地预览';
  if (state.mode === 'cache') return '离线缓存';
  return '未连接';
}

function updateTopbar() {
  const titleEl = $('topbar-title');
  const subEl = $('topbar-sub');
  const backShelfBtn = $('btn-shelf-back');
  const backLabelEl = $('topbar-back-label');
  const backLatestBtn = $('btn-back-latest');
  const s = state.index?.summary;

  backShelfBtn.classList.add('hidden');
  backLatestBtn.classList.add('hidden');
  titleEl.classList.remove('hidden');
  $('btn-settings')?.classList.toggle('active', state.activeView === 'settings');

  if (state.activeView === 'feed') {
    if (state.returnTarget) {
      titleEl.classList.add('hidden');
      backShelfBtn.classList.remove('hidden');
      if (backLabelEl) backLabelEl.textContent = state.returnTarget.label || '返回';
      subEl.textContent = state.currentDate ? formatShortDate(state.currentDate) : '';
    } else {
      titleEl.textContent = '手记';
      subEl.textContent = '';
    }
    const days = state.index?.days || [];
    const isLatest = !days.length || days[0].date === state.currentDate;
    backLatestBtn.classList.toggle('hidden', isLatest);
  } else if (state.activeView === 'calendar') {
    if (state.openBookYm) {
      titleEl.classList.add('hidden');
      backShelfBtn.classList.remove('hidden');
      if (backLabelEl) backLabelEl.textContent = '日历';
      const [y, m] = state.openBookYm.split('-');
      subEl.textContent = `${y}年${Number(m)}月`;
    } else {
      titleEl.textContent = '日历';
      subEl.textContent = s ? `${s.totalDays} 天有记录` : '';
    }
  } else if (state.activeView === 'ai') {
    titleEl.textContent = '搭档';
    const aiCfg = getAiConfig();
    subEl.textContent = isAiConfigured(aiCfg) ? aiCfg.model : '';
  } else if (state.activeView === 'stats') {
    titleEl.textContent = '回顾';
    subEl.textContent = s?.firstDate ? `${formatShortDate(s.firstDate)} – 至今` : '';
  } else if (state.activeView === 'settings') {
    titleEl.classList.add('hidden');
    backShelfBtn.classList.remove('hidden');
    if (backLabelEl) backLabelEl.textContent = state.settingsOrigin?.label || '返回';
    subEl.textContent = `设置 · ${getModeLabel()}`;
  }
}

async function loadIndex({ forceRemote = false } = {}) {
  const cfg = getGithubConfig();
  $('btn-refresh').classList.add('spinning');

  try {
    if (cfg.token && cfg.repo) {
      try {
        const data = await fetchFromGithub('data/index.json', cfg);
        state.index = data;
        state.mode = 'github';
        localStorage.setItem(STORAGE_KEYS.INDEX, JSON.stringify(data));
        await onIndexLoaded();
        if (forceRemote) showToast('已同步最新手记');
        return;
      } catch (err) {
        if (forceRemote) showToast(`同步失败：${err.message}`);
      }
    }

    try {
      const data = await fetchLocalJson('data/index.json');
      state.index = data;
      state.mode = 'local';
      localStorage.setItem(STORAGE_KEYS.INDEX, JSON.stringify(data));
      await onIndexLoaded();
      if (forceRemote) showToast('已刷新');
      return;
    } catch {
      // fallback
    }

    const cached = localStorage.getItem(STORAGE_KEYS.INDEX);
    if (cached) {
      state.index = JSON.parse(cached);
      state.mode = 'cache';
      await onIndexLoaded();
      return;
    }

    state.mode = 'unconfigured';
    updateTopbar();
    renderUnconfigured();
  } finally {
    $('btn-refresh').classList.remove('spinning');
  }
}

/* ===========================
   LOCAL INDEXEDDB CACHE (SQLite-like Persistent Store)
   =========================== */
const IDB_NAME = 'my-ai-diary-idb';
const IDB_STORE = 'days';
let idbPromise = null;

function openDiaryDb() {
  if (idbPromise) return idbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'date' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

const diaryDb = {
  async get(dateStr) {
    const db = await openDiaryDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(dateStr);
        req.onsuccess = () => resolve(req.result?.data || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },
  async put(dateStr, data) {
    const db = await openDiaryDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put({ date: dateStr, data, cachedAt: Date.now() });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },
  async getAllKeys() {
    const db = await openDiaryDb();
    if (!db) return new Set();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAllKeys();
        req.onsuccess = () => resolve(new Set(req.result || []));
        req.onerror = () => resolve(new Set());
      } catch {
        resolve(new Set());
      }
    });
  },
  async clear() {
    const db = await openDiaryDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },
};

const pendingDayFetches = new Map();
let todayRenderSeq = 0;

async function loadDayEntry(dateStr, { forceRemote = false } = {}) {
  if (!forceRemote && state.dayCache.has(dateStr)) {
    return state.dayCache.get(dateStr);
  }

  // 1. Fast local IndexedDB read (~0.3ms, zero network wait!)
  if (!forceRemote) {
    const fromIdb = await diaryDb.get(dateStr);
    if (fromIdb) {
      state.dayCache.set(dateStr, fromIdb);
      return fromIdb;
    }
    // Migrate legacy localStorage entry if present
    const legacyRaw = localStorage.getItem(STORAGE_KEYS.DAY_PREFIX + dateStr);
    if (legacyRaw) {
      try {
        const parsed = JSON.parse(legacyRaw);
        state.dayCache.set(dateStr, parsed);
        diaryDb.put(dateStr, parsed);
        return parsed;
      } catch {
        // ignore corrupt cache
      }
    }
  }

  // 2. Deduplicate concurrent fetches for the same date
  if (!forceRemote && pendingDayFetches.has(dateStr)) {
    return pendingDayFetches.get(dateStr);
  }

  const meta = state.index?.days?.find((d) => d.date === dateStr);
  const relPath = meta?.path || `data/${dateStr.slice(0, 4)}/${dateStr.slice(5, 7)}/${dateStr}.json`;
  const cfg = getGithubConfig();

  const fetchPromise = (async () => {
    try {
      const data =
        state.mode === 'github' && cfg.token
          ? await fetchFromGithub(relPath, cfg)
          : await fetchLocalJson(relPath);
      state.dayCache.set(dateStr, data);
      diaryDb.put(dateStr, data);
      return data;
    } catch (err) {
      const fallback = (await diaryDb.get(dateStr)) || (() => {
        const raw = localStorage.getItem(STORAGE_KEYS.DAY_PREFIX + dateStr);
        return raw ? JSON.parse(raw) : null;
      })();
      if (fallback) {
        state.dayCache.set(dateStr, fallback);
        return fallback;
      }
      throw err;
    } finally {
      pendingDayFetches.delete(dateStr);
    }
  })();

  pendingDayFetches.set(dateStr, fetchPromise);
  return fetchPromise;
}

// Gentle background prefetcher so switching dates feels 0ms instant
let prefetchRunning = false;
const prefetchQueue = [];
const prefetchQueuedSet = new Set();

function enqueuePrefetch(dates) {
  for (const dt of dates) {
    if (!dt || state.dayCache.has(dt) || prefetchQueuedSet.has(dt)) continue;
    prefetchQueuedSet.add(dt);
    prefetchQueue.push(dt);
  }
  if (!prefetchRunning) runPrefetchQueue();
}

async function runPrefetchQueue() {
  if (prefetchRunning) return;
  prefetchRunning = true;
  try {
    const cachedKeys = await diaryDb.getAllKeys();
    const workers = [0, 1].map(async () => {
      while (prefetchQueue.length) {
        const dt = prefetchQueue.shift();
        prefetchQueuedSet.delete(dt);
        if (!dt || state.dayCache.has(dt)) continue;
        if (cachedKeys.has(dt)) {
          // Warm memory cache quietly from IndexedDB without network
          const cached = await diaryDb.get(dt);
          if (cached) state.dayCache.set(dt, cached);
          continue;
        }
        try {
          await loadDayEntry(dt);
          cachedKeys.add(dt);
        } catch {
          // Silent background failure
        }
      }
    });
    await Promise.all(workers);
  } finally {
    prefetchRunning = false;
  }
}

function prefetchAroundDate(dateStr, radius = 4) {
  const days = state.index?.days || [];
  if (!days.length) return;
  const idx = days.findIndex((d) => d.date === dateStr);
  if (idx < 0) return;
  const targets = [];
  for (let offset = 1; offset <= radius; offset++) {
    if (days[idx - offset]) targets.push(days[idx - offset].date);
    if (days[idx + offset]) targets.push(days[idx + offset].date);
  }
  enqueuePrefetch(targets);
}

async function onIndexLoaded() {
  const days = state.index.days || [];
  if (days.length) {
    const latest = days[0].date;
    if (!state.currentDate || !days.some((d) => d.date === state.currentDate)) {
      state.currentDate = latest;
    }
    state.calYear = Number(state.currentDate.slice(0, 4));
    state.calMonth = Number(state.currentDate.slice(5, 7)) - 1;
    state.selectedCalDate = state.currentDate;
  }

  updateTopbar();
  await renderTodayView();
  renderBookshelfArea();
  renderAiHub();
  renderStats();

  // Quietly sync handwritten notes from remote notes.json & pre-warm latest 14 days
  syncNotesFromRemote();
  if (days.length) {
    const recent14 = days.slice(0, 14).map((d) => d.date);
    setTimeout(() => enqueuePrefetch(recent14), 250);
  }
}

function renderAiWaveLoader(label = '正在加载今日手记…', compact = false) {
  const uid = Math.random().toString(36).slice(2, 6);
  return `
    <div class="ai-wave-loader ${compact ? 'compact' : ''}" role="status" aria-live="polite">
      <div class="ai-wave-row" aria-hidden="true">
        <div class="ai-wave-tile t-gemini">
          <svg viewBox="0 0 64 64" width="33" height="33">
            <defs>
              <clipPath id="ld-gc-${uid}"><path d="M32 6 C35.8 22.8 41.2 28.2 58 32 C41.2 35.8 35.8 41.2 32 58 C28.2 41.2 22.8 35.8 6 32 C22.8 28.2 28.2 22.8 32 6 Z"/></clipPath>
              <linearGradient id="ld-gs-${uid}" x1="0.22" y1="0.06" x2="0.22" y2="0.94">
                <stop offset="0%" stop-color="#EA4335"/><stop offset="28%" stop-color="#F76424"/><stop offset="50%" stop-color="#FBBC04"/><stop offset="74%" stop-color="#48B849"/><stop offset="100%" stop-color="#1EA84C"/>
              </linearGradient>
              <radialGradient id="ld-gb-${uid}" cx="0.74" cy="0.52" r="0.54">
                <stop offset="0%" stop-color="#3186FF"/><stop offset="52%" stop-color="#3B82F6" stop-opacity="0.95"/><stop offset="100%" stop-color="#4285F4" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <g clip-path="url(#ld-gc-${uid})">
              <rect x="6" y="6" width="52" height="52" fill="url(#ld-gs-${uid})"/>
              <rect x="6" y="6" width="52" height="52" fill="url(#ld-gb-${uid})"/>
            </g>
          </svg>
        </div>
        <div class="ai-wave-tile t-claude">
          <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
            <path d="m4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z"/>
          </svg>
        </div>
        <div class="ai-wave-tile t-gpt">
          <svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor">
            <path d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z"/>
          </svg>
        </div>
        <div class="ai-wave-tile t-grok">
          <svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" fill-rule="evenodd">
            <path d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815"/>
          </svg>
        </div>
      </div>
      <div class="ai-wave-meta">
        <div class="ai-wave-bar"><div class="ai-wave-fill"></div></div>
        <div class="ai-wave-label">${escapeHtml(label)}</div>
      </div>
    </div>
  `;
}

function renderUnconfigured() {
  $('today-canvas').innerHTML = `
    <div class="empty-card">
      <div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:14px;background:var(--accent-soft);color:var(--accent);margin-bottom:10px">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      </div>
      <div style="font-size:16px;font-weight:700;color:var(--ink);margin-bottom:6px">连接 GitHub 私有仓库</div>
      <p style="margin:0 0 16px;font-size:13.5px">点右上角「设置」填入 GitHub Token，即可同步你的每日手记。</p>
      <button class="pill-back-latest" id="goto-settings" style="padding:8px 18px;font-size:13.5px">前往设置</button>
    </div>
  `;
  $('goto-settings')?.addEventListener('click', () => switchView('settings'));
}

/* ===========================
   VIEW 1: TODAY OVERVIEW
   =========================== */
function renderModelMark(modelName) {
  const lower = String(modelName || '').toLowerCase();
  if (lower.includes('gemini')) {
    return `
      <span class="model-mark gemini" title="Gemini 对话">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C12.8 7.5 16.5 11.2 22 12C16.5 12.8 12.8 16.5 12 22C11.2 16.5 7.5 12.8 2 12C7.5 11.2 11.2 7.5 12 2Z"/>
        </svg>
        <span>Gemini</span>
      </span>
    `;
  }
  if (lower.includes('claude')) {
    return `
      <span class="model-mark claude" title="Claude 对话">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="m4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z"/>
        </svg>
        <span>Claude</span>
      </span>
    `;
  }
  if (lower.includes('codex') || lower.includes('gpt')) {
    return `
      <span class="model-mark codex" title="GPT 对话">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z"/>
        </svg>
        <span>GPT</span>
      </span>
    `;
  }
  return `<span class="model-mark other">${escapeHtml(modelName)}</span>`;
}

function renderModelPill(modelName) {
  const lower = String(modelName || '').toLowerCase();
  if (lower.includes('gemini')) {
    return `
      <span class="model-pill gemini" title="Gemini 对话">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C12.8 7.5 16.5 11.2 22 12C16.5 12.8 12.8 16.5 12 22C11.2 16.5 7.5 12.8 2 12C7.5 11.2 11.2 7.5 12 2Z"/>
        </svg>
        <span>Gemini</span>
      </span>
    `;
  }
  if (lower.includes('claude')) {
    return `
      <span class="model-pill claude" title="Claude 对话">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="m4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z"/>
        </svg>
        <span>Claude</span>
      </span>
    `;
  }
  if (lower.includes('codex') || lower.includes('gpt')) {
    return `
      <span class="model-pill codex" title="GPT 对话">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z"/>
        </svg>
        <span>GPT</span>
      </span>
    `;
  }
  return `<span class="model-pill other">${escapeHtml(modelName)}</span>`;
}

function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function getThemeCharts() {
  if (isDarkTheme()) {
    // Dark Mode: #5BE4AC Mint x #FFCC43 Butter x #61BFF3 Sky x Pitch Obsidian
    return {
      waveStroke: '#14181F',
      waveFill: '#14181F',
      waveFillOpacity: '0.18',
      wavePeakFill: '#FFCC43',
      wavePeakStroke: '#14181F',
      ringStart: '#14181F',
      ringEnd: '#14181F',
      ringTrack: 'rgba(20,24,31,0.18)',
      lineStops: ['#5BE4AC', '#61BFF3', '#FFCC43'],
      areaTop: '#5BE4AC',
      areaBot: '#61BFF3',
      dotStroke: '#61BFF3',
      dotActFill: '#FFCC43',
      dotActStroke: '#0A0C0F',
      dotActHalo: '#FFCC43',
      donut: ['#5BE4AC', '#61BFF3', '#FFCC43', '#A4B1C4', '#2EC98C', '#38A2E0'],
      skillBranches: {
        agent: { color: '#5BE4AC', text: '#5BE4AC', onSolid: '#0B0F15' },
        commerce: { color: '#FFCC43', text: '#FFCC43', onSolid: '#0B0F15' },
        data: { color: '#61BFF3', text: '#61BFF3', onSolid: '#0B0F15' },
        builder: { color: '#B8A9FF', text: '#C5B8FF', onSolid: '#120E29' },
      },
    };
  }
  // Light Mode: Pure White Canvas + Klein Blue #002CB0 x Tiffany Blue #66D4C8 x Aura Yingbai #E3F9FD
  // Skill Tree Light Mode: Scheme 1A Klein x Tiffany Luminous Quartet
  return {
    waveStroke: '#66D4C8',
    waveFill: '#66D4C8',
    waveFillOpacity: '0.28',
    wavePeakFill: '#E3F9FD',
    wavePeakStroke: '#002CB0',
    ringStart: '#66D4C8',
    ringEnd: '#E3F9FD',
    ringTrack: 'rgba(227,249,253,0.22)',
    lineStops: ['#002CB0', '#0B7EC2', '#66D4C8'],
    areaTop: '#66D4C8',
    areaBot: '#002CB0',
    dotStroke: '#002CB0',
    dotActFill: '#66D4C8',
    dotActStroke: '#002CB0',
    dotActHalo: '#E3F9FD',
    donut: ['#002CB0', '#66D4C8', '#3B82C4', '#0B3289', '#9BE5DC', '#1E3A8A'],
    skillBranches: {
      agent: { color: '#002CB0', text: '#002CB0', onSolid: '#FFFFFF' },
      commerce: { color: '#1D6BFF', text: '#1256DB', onSolid: '#FFFFFF' },
      data: { color: '#49CFC2', text: '#077A70', onSolid: '#00248F' },
      builder: { color: '#36B5F5', text: '#0A6EB0', onSolid: '#062952' },
    },
  };
}

function renderSkillIconSvg(nodeId, size = 19) {
  const paths = {
    env_cli: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
    mcp_proto: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    skill_mem: '<path d="M12 2a7 7 0 0 0-7 7c0 2.6 1.5 4.8 3.6 6 .4.3.7.8.7 1.3V18h5.4v-1.7c0-.5.3-1 .7-1.3C17.5 13.8 19 11.6 19 9a7 7 0 0 0-7-7Z"/><line x1="9.5" y1="21" x2="14.5" y2="21"/>',
    multi_agent: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M10.7 7.2 6.3 15.8M13.3 7.2l4.4 8.6M7.5 18h9"/>',
    asin_research: '<polygon points="6 3 18 3 22 9 12 21 2 9 6 3"/><line x1="2" y1="9" x2="22" y2="9"/>',
    wipo_brand: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    tiktok_trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    auto_radar: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4"/><path d="M19.1 4.9a10 10 0 0 1 0 14.2"/><path d="M4.9 19.1a10 10 0 0 1 0-14.2"/>',
    excel_clean: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    bitable_sync: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/>',
    bi_dashboard: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    stream_arch: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    doc_visual: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>',
    web_game: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    pwa_ship: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
    ai_native: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>',
  };
  const body = paths[nodeId] || '<circle cx="12" cy="12" r="5"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function haptic(ms = 8) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported browsers
  }
}

function bindSheetDragDismiss(dialog, closeFn) {
  const sheet = dialog?.querySelector('.cat-modal-sheet');
  if (!sheet || sheet.dataset.dragBound === '1') return;
  sheet.dataset.dragBound = '1';
  const body = sheet.querySelector('.cat-modal-body');

  let dragging = false;
  let startY = 0;
  let startTime = 0;
  let lastDy = 0;

  sheet.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      const inHead = Boolean(e.target.closest('.cat-modal-head'));
      if (!inHead && body && body.scrollTop > 2) return;
      dragging = true;
      startY = e.touches[0].clientY;
      startTime = Date.now();
      lastDy = 0;
      sheet.style.transition = 'none';
    },
    { passive: true }
  );

  sheet.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      if (dy < 0) {
        if (!e.target.closest('.cat-modal-head')) {
          dragging = false;
          sheet.style.transition = '';
          sheet.style.transform = '';
          return;
        }
        // Subtle rubber-band resistance upward when pulling header
        const resist = Math.max(-24, dy * 0.16);
        sheet.style.transform = `translate3d(0, ${resist.toFixed(1)}px, 0)`;
        lastDy = 0;
        return;
      }
      lastDy = dy;
      sheet.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
    },
    { passive: true }
  );

  const finish = () => {
    if (!dragging) return;
    dragging = false;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = lastDy / elapsed;
    const shouldClose = lastDy > 96 || (lastDy > 42 && velocity > 0.45);
    if (shouldClose) {
      haptic(6);
      sheet.style.transition = 'transform 200ms cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transform = 'translate3d(0, 100%, 0)';
      setTimeout(() => {
        closeFn(true);
        sheet.style.transition = '';
        sheet.style.transform = '';
      }, 190);
    } else {
      sheet.style.transition = 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transform = 'translate3d(0, 0, 0)';
      setTimeout(() => {
        sheet.style.transition = '';
        sheet.style.transform = '';
      }, 310);
    }
  };

  sheet.addEventListener('touchend', finish, { passive: true });
  sheet.addEventListener('touchcancel', finish, { passive: true });
}

function renderActivityCurveSvg(hourly = [], peakHour = null) {
  const arr = Array.isArray(hourly) && hourly.length === 24 ? hourly : new Array(24).fill(0);
  const maxVal = Math.max(1, ...arr);
  const W = 320;
  const H = 50;
  const padTop = 7;
  const padBottom = 4;
  const usableH = H - padTop - padBottom;

  const pts = arr.map((v, i) => {
    const x = (i / 23) * W;
    const norm = v > 0 ? Math.pow(v / maxVal, 0.72) : 0;
    const y = H - padBottom - norm * usableH;
    return { x, y, v, i };
  });

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  const areaD = `${d} L ${W} ${H} L 0 ${H} Z`;
  const peakPt = pts.reduce((best, p) => (p.v > best.v ? p : best), pts[0]);
  const gradId = `curveGrad_${Math.random().toString(36).slice(2, 7)}`;

  return `
    <div class="curve-box" data-hourly="${escapeHtml(JSON.stringify(arr))}">
      <div class="curve-head">
        <span>活跃曲线</span>
        <span class="curve-peak">${peakHour ? `高峰 ${escapeHtml(peakHour)}` : '平静的一天'}</span>
      </div>
      <div class="curve-scrub-tip" aria-hidden="true"></div>
      <svg class="curve-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style="stop-color:var(--curve-fill);stop-opacity:var(--curve-fill-op)"/>
            <stop offset="100%" style="stop-color:var(--curve-fill);stop-opacity:0.01"/>
          </linearGradient>
        </defs>
        <path d="${areaD}" fill="url(#${gradId})"/>
        <path class="curve-stroke-path" pathLength="100" d="${d}" fill="none" style="stroke:var(--curve-stroke)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        ${
          peakPt.v > 0
            ? `<circle cx="${peakPt.x.toFixed(1)}" cy="${peakPt.y.toFixed(1)}" r="6" style="fill:var(--curve-peak-fill)" opacity="0.45"/>
               <circle cx="${peakPt.x.toFixed(1)}" cy="${peakPt.y.toFixed(1)}" r="3.2" style="fill:var(--curve-peak-fill);stroke:var(--curve-peak-stroke)" stroke-width="1.5"/>`
            : ''
        }
        <line class="curve-scrub-line" x1="0" y1="4" x2="0" y2="${H}" style="stroke:var(--curve-peak-fill)" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
        <circle class="curve-scrub-dot" cx="0" cy="${H}" r="4" style="fill:var(--curve-peak-fill);stroke:var(--curve-peak-stroke)" stroke-width="1.6"/>
      </svg>
      <div class="curve-axis">
        <span>00:00</span>
        <span>08:00</span>
        <span>16:00</span>
        <span>24:00</span>
      </div>
    </div>
  `;
}

function bindActivityCurveScrub(container) {
  const box = container?.querySelector('.curve-box');
  if (!box) return;
  let arr;
  try {
    arr = JSON.parse(box.dataset.hourly || '[]');
  } catch {
    return;
  }
  if (!Array.isArray(arr) || arr.length !== 24) return;
  const maxVal = Math.max(1, ...arr);
  const svg = box.querySelector('.curve-svg');
  const tip = box.querySelector('.curve-scrub-tip');
  const line = box.querySelector('.curve-scrub-line');
  const dot = box.querySelector('.curve-scrub-dot');
  if (!svg || !tip || !line || !dot) return;

  const W = 320;
  const H = 50;
  const padTop = 7;
  const padBottom = 4;
  const usableH = H - padTop - padBottom;
  let active = false;
  let lastHour = -1;

  const updateAt = (clientX) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const hr = Math.round(ratio * 23);
    const val = arr[hr] || 0;
    const x = (hr / 23) * W;
    const norm = val > 0 ? Math.pow(val / maxVal, 0.72) : 0;
    const y = H - padBottom - norm * usableH;

    line.setAttribute('x1', x.toFixed(1));
    line.setAttribute('x2', x.toFixed(1));
    dot.setAttribute('cx', x.toFixed(1));
    dot.setAttribute('cy', y.toFixed(1));

    const pctX = Math.max(16, Math.min(84, (hr / 23) * 100));
    tip.style.left = `${pctX.toFixed(1)}%`;
    const hh = String(hr).padStart(2, '0');
    tip.textContent = val > 0 ? `${hh}:00 · ${val} 次协作` : `${hh}:00 · 安静时段`;

    if (hr !== lastHour) {
      lastHour = hr;
      if (val > 0) haptic(5);
    }
  };

  box.addEventListener('pointerdown', (e) => {
    active = true;
    lastHour = -1;
    box.classList.add('scrubbing');
    try { box.setPointerCapture(e.pointerId); } catch {}
    updateAt(e.clientX);
  });
  box.addEventListener('pointermove', (e) => {
    if (!active) return;
    updateAt(e.clientX);
  });
  const endScrub = () => {
    if (!active) return;
    active = false;
    box.classList.remove('scrubbing');
  };
  box.addEventListener('pointerup', endScrub);
  box.addEventListener('pointercancel', endScrub);
  box.addEventListener('pointerleave', endScrub);
}

function getDateStripInfo() {
  const days = state.index?.days || [];
  const todayStr = getTodayDateStr();
  const latestRecorded = days[0]?.date || todayStr;
  const maxDate = latestRecorded > todayStr ? latestRecorded : todayStr;
  const anchorDate = state.currentDate || latestRecorded;

  const entrySet = new Set(days.map((d) => d.date));
  const notedSet = getNotedDatesSet();

  // Continuous 7 real calendar days centered on anchorDate, clamped at maxDate (today)
  let endDate = shiftDateStr(anchorDate, 3);
  if (endDate > maxDate) endDate = maxDate;
  const startDate = shiftDateStr(endDate, -6);

  const slice = [];
  for (let i = 0; i < 7; i++) {
    const dt = shiftDateStr(startDate, i);
    slice.push({
      date: dt,
      weekday: getWeekdayLabel(dt),
      hasEntry: entrySet.has(dt),
      hasNote: notedSet.has(dt),
    });
  }

  const activeIdx = slice.findIndex((d) => d.date === state.currentDate);
  const posClass =
    activeIdx === 0
      ? 'active-first'
      : activeIdx === slice.length - 1
        ? 'active-last'
        : 'active-mid';

  const html = `
    <div class="date-strip" id="date-strip" role="tablist" aria-label="快捷切换近7天">
      ${slice
        .map((d) => {
          const dayNum = d.date.slice(8, 10);
          const shortWeek = (d.weekday || '').replace('周', '');
          const active = d.date === state.currentDate;
          const isBlank = !d.hasEntry && !d.hasNote;
          const dotCls = d.hasEntry ? 'dp-dot' : d.hasNote ? 'dp-dot note' : 'dp-dot empty';
          return `
            <button class="date-pill ${active ? 'active' : ''} ${isBlank ? 'is-blank' : ''}" data-date="${escapeHtml(d.date)}" title="${escapeHtml(formatShortDate(d.date))}" role="tab" aria-selected="${active}">
              <span class="dp-week">${escapeHtml(shortWeek)}</span>
              <span class="dp-num">${escapeHtml(dayNum)}</span>
              <span class="${dotCls}"></span>
            </button>
          `;
        })
        .join('')}
    </div>
  `;
  return { html, posClass };
}

function renderDateStripHtml() {
  return getDateStripInfo().html;
}

function renderMyNoteBlock(dateStr, isEditing = false, replyStreamingText = null) {
  const saved = getUserNote(dateStr);
  const photos = getDayPhotos(dateStr);
  const reply = replyStreamingText !== null ? replyStreamingText : getNoteReply(dateStr);
  const monthNum = (dateStr || '2026-12-01').slice(5, 7);

  if (isEditing) {
    return `
      <div class="my-note-card">
        <div class="my-note-head">
          <span class="my-note-label">写一句此刻的想法</span>
        </div>
        <textarea class="my-note-textarea" id="my-note-input" placeholder="今天还有什么想补充的小情绪或备忘…">${escapeHtml(saved)}</textarea>
        ${renderPhotoGridHtml(photos, { editable: true })}
        <div class="my-note-actions">
          <div class="note-photo-add-btn ${photos.length >= 4 ? 'disabled' : ''}" id="note-photo-add">
            <span>${renderUiIcon('camera', 13)}配图${photos.length ? ` (${photos.length}/4)` : ''}</span>
            <input type="file" id="note-photo-file" accept="image/*" class="photo-file-overlay" aria-label="选择照片" ${photos.length >= 4 ? 'disabled' : ''} />
          </div>
          <button type="button" class="note-btn-cancel" id="note-cancel">取消</button>
          <button type="button" class="note-btn-save" id="note-save">保存</button>
        </div>
      </div>
    `;
  }
  if (saved || photos.length) {
    return `
      <div class="my-note-card">
        <div class="my-note-head">
          <span class="my-note-label">我的补记</span>
          <div class="my-note-head-actions">
            ${
              saved
                ? `<button type="button" class="my-note-ai-btn" id="note-ai-reply-btn" ${replyStreamingText !== null ? 'disabled' : ''}>
                    ${replyStreamingText !== null ? '正在回信…' : reply ? '换一句回信' : '让搭档回一句'}
                  </button>`
                : ''
            }
            <button type="button" class="my-note-edit-btn" id="note-edit">编辑</button>
          </div>
        </div>
        ${saved ? `<p class="my-note-content">${escapeHtml(saved)}</p>` : ''}
        ${renderPhotoGridHtml(photos, { editable: false })}
        ${
          reply
            ? `<div class="note-ai-reply">
                <div class="note-ai-reply-head">
                  <img class="note-ai-reply-cat" src="./assets/cats/${monthNum}.webp?v=v3" width="22" height="22" decoding="async" alt="小猫搭档" />
                  <span>搭档回信</span>
                </div>
                <p class="note-ai-reply-text" id="note-ai-reply-text">${escapeHtml(reply)}</p>
              </div>`
            : ''
        }
      </div>
    `;
  }
  return `<button type="button" class="my-note-trigger" id="note-add">+ 补一句此刻的想法或配图（可让搭档回信）…</button>`;
}

function bindMyNoteEvents(dateStr) {
  const slot = $('my-note-slot');
  if (!slot) return;
  const isEditing = Boolean($('my-note-input'));
  setNoteEditingMode(isEditing);

  const rerender = (editing, streamingText = null) => {
    slot.innerHTML = renderMyNoteBlock(dateStr, editing, streamingText);
    bindMyNoteEvents(dateStr);
    if (editing) {
      const ta = $('my-note-input');
      ta?.focus();
      bringNoteCardIntoView(slot.querySelector('.my-note-card'));
    }
  };

  hydratePhotoGrid(slot, dateStr, { editable: isEditing, onChanged: () => rerender(isEditing) });
  $('note-add')?.addEventListener('click', () => rerender(true));
  $('note-edit')?.addEventListener('click', () => rerender(true));
  $('note-cancel')?.addEventListener('click', () => {
    setNoteEditingMode(false);
    rerender(false);
  });

  const noteInput = $('my-note-input');
  noteInput?.addEventListener('focus', () => {
    setNoteEditingMode(true);
    bringNoteCardIntoView(slot.querySelector('.my-note-card'));
  });

  $('note-photo-file')?.addEventListener('click', (e) => {
    const fallbackToken = getGithubConfig().token || '';
    if (!isPhotoRepoConfigured(getPhotoRepoConfig(), fallbackToken)) {
      e.preventDefault();
      setNoteEditingMode(false);
      showToast('请先在「设置 → 独立照片仓库」填好照片库名', 3000);
      state.settingsOrigin = { view: state.activeView, bookYm: state.openBookYm, label: '手记' };
      switchView('settings', { preserveSettingsOrigin: true });
    }
  });
  $('note-photo-file')?.addEventListener('change', async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const draft = $('my-note-input')?.value;
    if (typeof draft === 'string') saveUserNote(dateStr, draft);
    await handlePhotoFilesUpload(dateStr, picked, { onDone: () => rerender(true) });
  });
  $('note-save')?.addEventListener('click', async () => {
    const val = $('my-note-input')?.value || '';
    saveUserNote(dateStr, val);
    if (!val.trim()) saveNoteReply(dateStr, '');
    updateArchiveBadge();
    rerender(false);
    const cfg = getGithubConfig();
    if (cfg.token && cfg.repo) {
      showToast(val.trim() ? '已保存，正在同步到 GitHub…' : '已清空，正在同步到 GitHub…', 1600);
      await pushNoteToGithub(dateStr);
    } else {
      showToast(val.trim() ? '已保存到本机' : '已清空补记');
    }
  });
  $('note-ai-reply-btn')?.addEventListener('click', async () => {
    if (!isAiConfigured()) {
      showToast('请先在「设置」中填入 API Key');
      switchView('settings');
      return;
    }
    const noteText = getUserNote(dateStr);
    if (!noteText) return;
    rerender(false, '正在翻看你这几天的手记…');
    try {
      const entry = state.dayCache.get(dateStr) || null;
      const { systemPrompt, userPrompt } = await buildNoteReplyPrompt({
        dateStr,
        userNote: noteText,
        entry,
        index: state.index,
        loadDayEntry,
      });
      const finalReply = await streamAiCompletion({
        systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        maxTokens: 400,
        onDelta: (_d, full) => {
          const el = $('note-ai-reply-text');
          if (el) el.textContent = full;
        },
      });
      saveNoteReply(dateStr, finalReply);
      setNoteUpdatedAt(dateStr);
      rerender(false);
      pushNoteToGithub(dateStr, { silent: true });
    } catch (err) {
      showToast(err.message || '生成回信失败');
      rerender(false);
    }
  });
}

function renderBlankLifeDayView(dateStr, { isEditing = null, replyStreamingText = null } = {}) {
  const canvas = $('today-canvas');
  if (!canvas) return;
  const saved = getUserNote(dateStr);
  const photos = getDayPhotos(dateStr);
  const reply = replyStreamingText !== null ? replyStreamingText : getNoteReply(dateStr);
  const starred = isDayStarred(dateStr);
  const currentMood = getNoteMood(dateStr) || LIFE_MOODS[1];
  const hasContent = Boolean(saved || photos.length);
  const editing = isEditing !== null ? isEditing : !hasContent;
  const weekday = getWeekdayLabel(dateStr);
  const monthNum = (dateStr || '2026-12-01').slice(5, 7);

  let selectedMood = currentMood;

  const moodPillsHtml = LIFE_MOODS.map(
    (m, i) => `
      <button type="button" class="life-mood-pill ${m.label === currentMood.label ? 'active' : ''}" data-mood-idx="${i}">
        ${escapeHtml(m.label)}
      </button>
    `
  ).join('');

  const bodyHtml = editing
    ? `
      <h1 class="life-heading">${hasContent ? '编辑生活随笔' : '这一天还没留下 AI 记录'}</h1>
      <p class="life-sub">选个心情，随手记两句生活碎片或配几张照片</p>
      <div class="life-mood-row">${moodPillsHtml}</div>
      <textarea class="my-note-textarea" id="life-note-input" rows="4" placeholder="今天发生了什么有意思的小事？">${escapeHtml(saved)}</textarea>
      ${renderPhotoGridHtml(photos, { editable: true })}
      <div class="my-note-actions">
        <div class="note-photo-add-btn ${photos.length >= 4 ? 'disabled' : ''}" id="life-photo-add">
          <span>${renderUiIcon('camera', 13)}配图${photos.length ? ` (${photos.length}/4)` : ''}</span>
          <input type="file" id="life-photo-file" accept="image/*" class="photo-file-overlay" aria-label="选择照片" ${photos.length >= 4 ? 'disabled' : ''} />
        </div>
        ${hasContent ? `<button type="button" class="note-btn-cancel" id="life-cancel">取消</button>` : ''}
        <button type="button" class="note-btn-save" id="life-save">保存并同步</button>
      </div>
    `
    : `
      ${saved ? `<p class="life-note-body">${escapeHtml(saved)}</p>` : ''}
      ${renderPhotoGridHtml(photos, { editable: false })}
      <div class="life-actions-bar">
        ${
          saved
            ? `<button type="button" class="my-note-ai-btn" id="life-ai-reply-btn" ${replyStreamingText !== null ? 'disabled' : ''}>
                ${replyStreamingText !== null ? '正在回信…' : reply ? '换一句回信' : '让搭档回一句'}
              </button>`
            : '<span></span>'
        }
        <button type="button" class="my-note-edit-btn" id="life-edit">编辑</button>
      </div>
      ${
        reply
          ? `<div class="note-ai-reply">
              <div class="note-ai-reply-head">
                <img class="note-ai-reply-cat" src="./assets/cats/${monthNum}.webp?v=v3" width="22" height="22" decoding="async" alt="小猫搭档" />
                <span>搭档回信</span>
              </div>
              <p class="note-ai-reply-text" id="note-ai-reply-text">${escapeHtml(reply)}</p>
            </div>`
          : ''
      }
    `;

  const strip = getDateStripInfo();
  canvas.innerHTML = `
    <div class="today-folder life-folder ${strip.posClass}">
      ${strip.html}
      <section class="life-hero-card">
        <div class="life-hero-top">
          <span class="life-date">${escapeHtml(formatShortDate(dateStr))} · ${escapeHtml(weekday)}</span>
          <div class="hero-top-right">
            <button type="button" class="hero-star-btn life-star-btn ${starred ? 'starred' : ''}" id="btn-day-star" aria-label="${starred ? '取消星标' : '星标这一天'}" aria-pressed="${starred}">
              ${renderStarSvg(starred)}
            </button>
            <span class="life-mood-badge">${escapeHtml(currentMood.label)}</span>
          </div>
        </div>
        ${bodyHtml}
      </section>
    </div>
  `;

  setNoteEditingMode(false);
  bindDateStripEvents();
  bindDayStarButton(dateStr);
  hydratePhotoGrid(canvas, dateStr, {
    editable: editing,
    onChanged: () => renderBlankLifeDayView(dateStr, { isEditing: editing }),
  });

  if (state.swipeEnterDir) {
    const dir = state.swipeEnterDir;
    state.swipeEnterDir = 0;
    const folder = canvas.querySelector('.today-folder');
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (folder && !reduceMotion) {
      folder.style.transition = 'none';
      folder.style.opacity = '0.82';
      folder.style.transform = `translate3d(${dir * 18}px, 0, 0)`;
      requestAnimationFrame(() => {
        folder.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease';
        folder.style.opacity = '1';
        folder.style.transform = 'translate3d(0, 0, 0)';
      });
    }
  }

  const lifeTa = $('life-note-input');
  lifeTa?.addEventListener('focus', () => {
    setNoteEditingMode(true);
    bringNoteCardIntoView(canvas.querySelector('.life-hero-card'));
  });
  lifeTa?.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== $('life-note-input')) {
        setNoteEditingMode(false);
      }
    }, 180);
  });

  canvas.querySelectorAll('.life-mood-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.moodIdx);
      selectedMood = LIFE_MOODS[idx] || LIFE_MOODS[1];
      canvas.querySelectorAll('.life-mood-pill').forEach((b) => b.classList.toggle('active', b === btn));
      const badge = canvas.querySelector('.life-mood-badge');
      if (badge) badge.textContent = selectedMood.label;
    });
  });

  $('life-photo-file')?.addEventListener('click', (e) => {
    const fallbackToken = getGithubConfig().token || '';
    if (!isPhotoRepoConfigured(getPhotoRepoConfig(), fallbackToken)) {
      e.preventDefault();
      setNoteEditingMode(false);
      showToast('请先在「设置 → 独立照片仓库」填好照片库名', 3000);
      state.settingsOrigin = { view: state.activeView, bookYm: state.openBookYm, label: '手记' };
      switchView('settings', { preserveSettingsOrigin: true });
    }
  });
  $('life-photo-file')?.addEventListener('change', async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const draft = $('life-note-input')?.value;
    if (typeof draft === 'string') saveUserNote(dateStr, draft);
    saveNoteMood(dateStr, selectedMood);
    await handlePhotoFilesUpload(dateStr, picked, {
      onDone: () => renderBlankLifeDayView(dateStr, { isEditing: true }),
    });
  });

  $('life-edit')?.addEventListener('click', () => {
    renderBlankLifeDayView(dateStr, { isEditing: true });
    const ta = $('life-note-input');
    setNoteEditingMode(true);
    ta?.focus();
    bringNoteCardIntoView(canvas.querySelector('.life-hero-card'));
  });
  $('life-cancel')?.addEventListener('click', () => {
    setNoteEditingMode(false);
    renderBlankLifeDayView(dateStr, { isEditing: false });
  });
  $('life-save')?.addEventListener('click', async () => {
    setNoteEditingMode(false);
    const val = $('life-note-input')?.value || '';
    const hasPhotos = getDayPhotos(dateStr).length > 0;
    saveUserNote(dateStr, val);
    if (val.trim() || hasPhotos) saveNoteMood(dateStr, selectedMood);
    else {
      saveNoteMood(dateStr, null);
      saveNoteReply(dateStr, '');
    }
    updateArchiveBadge();
    renderBlankLifeDayView(dateStr, { isEditing: !(val.trim() || hasPhotos) });
    const cfg = getGithubConfig();
    if (cfg.token && cfg.repo) {
      showToast(val.trim() || hasPhotos ? '已保存，正在同步到 GitHub…' : '已清空，正在同步到 GitHub…', 1600);
      await pushNoteToGithub(dateStr);
    } else {
      showToast(val.trim() || hasPhotos ? '已保存到本机' : '已清空随笔');
    }
  });
  $('life-ai-reply-btn')?.addEventListener('click', async () => {
    if (!isAiConfigured()) {
      showToast('请先在「设置」中填入 API Key');
      switchView('settings');
      return;
    }
    const noteText = getUserNote(dateStr);
    if (!noteText) return;
    renderBlankLifeDayView(dateStr, { isEditing: false, replyStreamingText: '正在翻看你这几天的手记…' });
    try {
      const { systemPrompt, userPrompt } = await buildNoteReplyPrompt({
        dateStr,
        userNote: noteText,
        entry: null,
        index: state.index,
        loadDayEntry,
      });
      const finalReply = await streamAiCompletion({
        systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        maxTokens: 400,
        onDelta: (_d, full) => {
          const el = $('note-ai-reply-text');
          if (el) el.textContent = full;
        },
      });
      saveNoteReply(dateStr, finalReply);
      setNoteUpdatedAt(dateStr);
      renderBlankLifeDayView(dateStr, { isEditing: false });
      pushNoteToGithub(dateStr, { silent: true });
    } catch (err) {
      showToast(err.message || '生成回信失败');
      renderBlankLifeDayView(dateStr, { isEditing: false });
    }
  });
}

function bindDayStarButton(dateStr) {
  const btn = $('btn-day-star');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const next = !isDayStarred(dateStr);
    setDayStar(dateStr, next);
    btn.classList.toggle('starred', next);
    btn.setAttribute('aria-pressed', String(next));
    btn.setAttribute('aria-label', next ? '取消星标' : '星标这一天');
    btn.innerHTML = renderStarSvg(next);
    if (next) {
      haptic(12);
      btn.classList.remove('star-pop');
      void btn.offsetWidth;
      btn.classList.add('star-pop');
    } else {
      haptic(6);
    }
    updateArchiveBadge();
    showToast(next ? '已星标这一天' : '已取消星标');
    const res = await pushNoteToGithub(dateStr, { silent: true });
    if (!res.ok && res.reason === 'readonly') {
      showToast('已存本地 · 同步星标需 Token 开启 Contents 读写权限', 3000);
    }
  });
}

async function renderTodayView({ forceRemote = false } = {}) {
  const days = state.index?.days || [];
  if (!days.length || !state.currentDate) return;

  const targetDate = state.currentDate;
  const reqId = ++todayRenderSeq;
  updateTopbar();

  const hasDiaryEntry = days.some((d) => d.date === targetDate);
  if (!hasDiaryEntry) {
    renderBlankLifeDayView(targetDate);
    return;
  }

  const canvas = $('today-canvas');
  // Avoid "正在加载..." flash whenever memory or IndexedDB already has this day!
  let entry = !forceRemote && state.dayCache.has(targetDate) ? state.dayCache.get(targetDate) : null;
  if (!entry && !forceRemote) {
    entry = await diaryDb.get(targetDate);
    if (entry) state.dayCache.set(targetDate, entry);
  }
  if (reqId !== todayRenderSeq) return;

  if (!entry) {
    canvas.innerHTML = `${renderDateStripHtml()}${renderAiWaveLoader(`正在加载 ${formatShortDate(targetDate)}…`, true)}`;
    bindDateStripEvents();
  }

  try {
    if (!entry) {
      entry = await loadDayEntry(targetDate, { forceRemote });
    }
    if (reqId !== todayRenderSeq) return;
    const st = entry.stats || {};
    const tok = formatTokens(st.totalTokens);
    const events = entry.events || [];

    const topicsHtml = events
      .map((ev) => {
        const isWip = ev.status && ev.status !== '已完成';
        const evTok = ev.tokens && typeof ev.tokens === 'object' ? ev.tokens : null;
        const evTokTotal = Number(evTok?.total || 0);
        const hasExtra =
          Boolean(ev.summary) ||
          (ev.outcomes && ev.outcomes.length) ||
          (ev.pitfalls && ev.pitfalls.length) ||
          evTokTotal > 0;
        const bullets = (ev.outcomes || []).map((o) => `<li>${escapeHtml(o)}</li>`).join('');
        const pitfall = (ev.pitfalls || [])[0];
        const models = Array.isArray(ev.models) && ev.models.length ? ev.models : ['Gemini'];
        const modelMarksHtml = models.map(renderModelMark).join('');
        const catText = ev.category ? escapeHtml(ev.category) : '';
        const tokText = evTokTotal > 0 ? escapeHtml(formatTokenStr(evTokTotal)) : '';
        const tokenDetailHtml =
          evTokTotal > 0 || catText
            ? `<div class="topic-token-detail">
                ${catText ? `<span>${catText}</span>` : ''}
                ${catText && evTokTotal > 0 ? `<span>·</span>` : ''}
                ${evTokTotal > 0 ? `<span>Token 消耗：<strong>${escapeHtml(formatTokenStr(evTokTotal))}</strong></span>` : ''}
                ${evTok?.input ? `<span>输入 ${escapeHtml(formatTokenStr(evTok.input))}</span>` : ''}
                ${evTok?.output ? `<span>· 输出 ${escapeHtml(formatTokenStr(evTok.output))}</span>` : ''}
              </div>`
            : '';

        return `
          <div class="topic-row editorial" ${hasExtra ? 'data-expandable="1" role="button" tabindex="0" aria-expanded="false"' : ''}>
            <div class="topic-body">
              <div class="topic-title-line">
                <h3 class="topic-title">${escapeHtml(ev.title)}${isWip ? '<span class="topic-wip-dot" title="进行中"></span>' : ''}</h3>
              </div>
              <div class="topic-editorial-foot">
                <div class="topic-right-meta">${modelMarksHtml}</div>
                <span class="topic-ed-right">
                  ${tokText ? `<span class="topic-ed-tok">${tokText}</span>` : ''}
                  ${
                    hasExtra
                      ? `<svg class="topic-ed-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`
                      : ''
                  }
                </span>
              </div>
              ${
                hasExtra
                  ? `<div class="topic-extra-accordion">
                      <div class="topic-extra">
                        ${ev.summary ? `<p class="topic-desc">${escapeHtml(ev.summary)}</p>` : ''}
                        ${bullets ? `<ul class="topic-bullets">${bullets}</ul>` : ''}
                        ${pitfall ? `<p class="topic-pitfall">踩坑：${escapeHtml(pitfall)}</p>` : ''}
                        ${tokenDetailHtml}
                      </div>
                    </div>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    const strip = getDateStripInfo();
    const starred = isDayStarred(entry.date);
    const activeSpan = entry.activeWindow ? String(entry.activeWindow).replace(/\s*-\s*/g, '–') : '';
    const heroDateLine = [formatShortDate(entry.date), entry.weekday || '', activeSpan].filter(Boolean).join(' · ');
    canvas.innerHTML = `
      <div class="today-folder ${strip.posClass}">
        ${strip.html}
        <section class="hero-card">
          <div class="hero-top">
            <span class="hero-date">${escapeHtml(heroDateLine)}</span>
            <div class="hero-top-right">
              <button type="button" class="hero-star-btn ${starred ? 'starred' : ''}" id="btn-day-star" aria-label="${starred ? '取消星标' : '星标这一天'}" aria-pressed="${starred}">
                ${renderStarSvg(starred)}
              </button>
            </div>
          </div>
          <h1 class="hero-title">${escapeHtml(entry.title)}</h1>
          <div class="hero-metrics-bar" aria-label="今日数据">
            <div class="hero-metric-item">
              <div class="hero-metric-val">${st.userMessages || 0}<span class="hero-metric-unit">次</span></div>
              <div class="hero-metric-lbl">今日对话</div>
            </div>
            <div class="hero-metric-item">
              <div class="hero-metric-val">${tok.val}<span class="hero-metric-unit">${tok.unit}</span></div>
              <div class="hero-metric-lbl">消耗算力</div>
            </div>
            <div class="hero-metric-item">
              <div class="hero-metric-val">${events.length}<span class="hero-metric-unit">件</span></div>
              <div class="hero-metric-lbl">完成事项</div>
            </div>
          </div>
          ${renderActivityCurveSvg(entry.hourlyActivity, entry.peakHour)}
        </section>
      </div>

      <div class="section-row">
        <span class="section-label">今日事项</span>
        <span class="section-meta">${events.length} 项 · 轻点展开详情</span>
      </div>
      <section class="surface-card" id="topics-list">${topicsHtml}</section>

      ${
        entry.userQuote
          ? `<div class="quote-card">
              <div class="quote-head">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/></svg>
                <span>今日原话</span>
              </div>
              <div class="quote-text">${escapeHtml(entry.userQuote)}</div>
            </div>`
          : ''
      }

      <div id="my-note-slot">${renderMyNoteBlock(entry.date, false)}</div>
    `;

    bindDateStripEvents();
    bindDayStarButton(entry.date);
    bindActivityCurveScrub(canvas);
    bindMyNoteEvents(entry.date);

    // Subtle directional entrance after horizontal swipe day switch
    if (state.swipeEnterDir) {
      const dir = state.swipeEnterDir;
      state.swipeEnterDir = 0;
      const folder = canvas.querySelector('.today-folder');
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (folder && !reduceMotion) {
        folder.style.transition = 'none';
        folder.style.opacity = '0.82';
        folder.style.transform = `translate3d(${dir * 18}px, 0, 0)`;
        requestAnimationFrame(() => {
          folder.style.transition = 'transform 220ms var(--ease-out), opacity 180ms ease-out';
          folder.style.opacity = '1';
          folder.style.transform = 'translate3d(0, 0, 0)';
        });
      }
    }

    canvas.querySelectorAll('.topic-row[data-expandable="1"]').forEach((row) => {
      const toggle = () => {
        const expanded = row.classList.toggle('expanded');
        row.setAttribute('aria-expanded', String(expanded));
      };
      row.addEventListener('click', toggle);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    });

    // Silently pre-warm neighboring days around currently viewed date
    prefetchAroundDate(entry.date, 4);
  } catch (err) {
    if (reqId !== todayRenderSeq) return;
    canvas.innerHTML = `${renderDateStripHtml()}<div class="empty-card">读取失败：${escapeHtml(err.message)}</div>`;
    bindDateStripEvents();
  }
}

function bindDateStripEvents() {
  $('date-strip')?.querySelectorAll('.date-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.date !== state.currentDate) openDay(btn.dataset.date);
    });
  });
}

async function openDay(dateStr, { clearReturn = false } = {}) {
  const fromView = state.activeView;
  const changed = state.currentDate !== dateStr || fromView !== 'feed';
  if (changed) saveCurrentScroll();

  if (clearReturn) {
    state.returnTarget = null;
  } else if (fromView !== 'feed') {
    if (fromView === 'calendar') {
      state.returnTarget = state.openBookYm
        ? { view: 'calendar', bookYm: state.openBookYm, label: `${Number(state.openBookYm.slice(5, 7))}月` }
        : { view: 'calendar', bookYm: null, label: '日历' };
    } else if (fromView === 'stats') {
      state.returnTarget = { view: 'stats', bookYm: null, label: '回顾' };
    } else if (fromView === 'ai') {
      state.returnTarget = { view: 'ai', bookYm: null, label: '搭档' };
    } else {
      state.returnTarget = null;
    }
  }

  state.currentDate = dateStr;
  state.selectedCalDate = dateStr;
  state.calYear = Number(dateStr.slice(0, 4));
  state.calMonth = Number(dateStr.slice(5, 7)) - 1;
  switchView('feed', { skipScrollSave: true, preserveReturn: true });
  await renderTodayView();
}

function initTodaySwipeGesture() {
  const el = $('today-canvas');
  if (!el || el.dataset.swipeBound === '1') return;
  el.dataset.swipeBound = '1';

  let tracking = false;
  let lockedAxis = null; // 'x' | 'y'
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let lastDx = 0;

  const getFolder = () => el.querySelector('.today-folder');
  const resetTransform = (animate = true) => {
    const folder = getFolder();
    if (!folder) return;
    folder.style.transition = animate ? 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    folder.style.transform = 'translate3d(0, 0, 0)';
  };

  el.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      const activeEl = document.activeElement;
      if (activeEl && activeEl.matches('textarea, input') && e.target.closest('textarea, input')) return;
      if (e.target.closest('label, button.my-note-edit-btn, .life-mood-row, .curve-box')) return;
      const t = e.touches[0];
      // Leave 28px safe margin on both edges so system swipe-back never conflicts
      if (t.clientX < 28 || t.clientX > window.innerWidth - 28) return;
      tracking = true;
      lockedAxis = null;
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      lastDx = 0;
    },
    { passive: true }
  );

  el.addEventListener(
    'touchmove',
    (e) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (!lockedAxis) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
        lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
      }
      if (lockedAxis !== 'x') return;
      lastDx = dx;
      const folder = getFolder();
      if (folder) {
        // Gentle rubber-band feedback capped at +-26px
        const damp = Math.max(-26, Math.min(26, dx * 0.22));
        folder.style.transition = 'none';
        folder.style.transform = `translate3d(${damp.toFixed(1)}px, 0, 0)`;
      }
    },
    { passive: true }
  );

  const finishSwipe = () => {
    if (!tracking) return;
    tracking = false;
    if (lockedAxis !== 'x') {
      lockedAxis = null;
      return;
    }
    lockedAxis = null;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = Math.abs(lastDx) / elapsed;
    const shouldSwitch = Math.abs(lastDx) > 54 || (Math.abs(lastDx) > 28 && velocity > 0.36);

    resetTransform(true);
    if (!shouldSwitch) return;

    if (!state.currentDate) return;
    const days = state.index?.days || [];
    const todayStr = getTodayDateStr();
    const latestRecorded = days[0]?.date || todayStr;
    const maxDate = latestRecorded > todayStr ? latestRecorded : todayStr;

    // Swipe right (dx > 0) -> yesterday (-1 day); Swipe left (dx < 0) -> tomorrow (+1 day, clamped at today)
    const nextDate = shiftDateStr(state.currentDate, lastDx > 0 ? -1 : 1);
    if (nextDate > maxDate) {
      showToast('已经是今天了');
      return;
    }
    state.swipeEnterDir = lastDx > 0 ? -1 : 1;
    openDay(nextDate);
  };

  el.addEventListener('touchend', finishSwipe, { passive: true });
  el.addEventListener('touchcancel', () => {
    tracking = false;
    lockedAxis = null;
    resetTransform(true);
  }, { passive: true });
}

/* ===========================
   VIEW 2: MONTHLY BOOKSHELF
   =========================== */
function getMonthBooks() {
  const days = state.index?.days || [];
  const map = new Map();
  for (const d of days) {
    const ym = d.date.slice(0, 7);
    if (!map.has(ym)) map.set(ym, []);
    map.get(ym).push(d);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([ym, list]) => {
      const [year, month] = ym.split('-');
      const meta = MONTH_META[month] || MONTH_META['12'];
      const totalEvents = list.reduce((acc, d) => acc + (d.eventCount || 0), 0);
      const totalTokens = list.reduce((acc, d) => acc + (d.stats?.totalTokens || 0), 0);
      return { ym, year, month, meta, days: list, totalEvents, totalTokens };
    });
}

function renderBookshelfArea() {
  const homeEl = $('calendar-home');
  const bookViewEl = $('month-book-view');

  if (state.openBookYm) {
    homeEl.classList.add('hidden');
    bookViewEl.classList.remove('hidden');
    renderOpenedMonthBook(state.openBookYm);
  } else {
    bookViewEl.classList.add('hidden');
    homeEl.classList.remove('hidden');
    renderTopCalendar();
    renderBookshelfGrid();
  }
  updateTopbar();
}

function renderTopCalendar() {
  if (!state.index) return;
  const year = state.calYear;
  const month = state.calMonth;
  $('cal-month-title').textContent = `${year}年${month + 1}月`;

  const dayMap = new Map((state.index.days || []).map((d) => [d.date, d]));
  const notedSet = getNotedDatesSet();
  const starredSet = getStarredDatesSet();
  const firstDow = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(`<div class="cal-day cal-empty"></div>`);
  for (let day = 1; day <= totalDays; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const hasEntry = dayMap.has(dateStr);
    const hasNote = notedSet.has(dateStr);
    const isStarred = starredSet.has(dateStr);
    const sel = state.selectedCalDate === dateStr;
    const cls = [
      'cal-day',
      hasEntry ? 'has-entry' : '',
      hasNote ? 'has-note' : '',
      isStarred ? 'is-starred' : '',
      sel ? 'selected' : '',
    ]
      .filter(Boolean)
      .join(' ');
    cells.push(
      `<button type="button" class="${cls}" data-date="${dateStr}">${day}${
        isStarred
          ? '<span class="cal-star-mark" aria-hidden="true"><svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>'
          : ''
      }</button>`
    );
  }

  const grid = $('cal-grid');
  grid.innerHTML = cells.join('');
  grid.querySelectorAll('.cal-day[data-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openDay(btn.dataset.date);
    });
  });
  updateArchiveBadge();
}

function openArchiveModal(initialFilter = 'all') {
  const dialog = $('archive-dialog');
  if (!dialog) return;

  let activeFilter = initialFilter;
  const filterIdxMap = { all: 0, star: 1, note: 2 };
  const dayMap = new Map((state.index?.days || []).map((d) => [d.date, d]));

  const closeModal = (immediate = false) => {
    if (dialog.open) {
      dialog.classList.remove('open');
      if (immediate) {
        dialog.close();
      } else {
        setTimeout(() => {
          if (dialog.open) dialog.close();
        }, 220);
      }
    }
  };

  const starredSet = getStarredDatesSet();
  const notedSet = getNotedDatesSet();
  const allDates = Array.from(new Set([...starredSet, ...notedSet])).sort((a, b) => b.localeCompare(a));

  const buildRowsHtml = () => {
    const filtered = allDates.filter((dt) => {
      if (activeFilter === 'star') return starredSet.has(dt);
      if (activeFilter === 'note') return notedSet.has(dt);
      return true;
    });

    return filtered.length
      ? filtered
          .map((dt) => {
            const entry = dayMap.get(dt);
            const note = getUserNote(dt);
            const photosCount = getDayPhotos(dt).length;
            const reply = getNoteReply(dt);
            const star = starredSet.has(dt);
            const weekday = entry?.weekday || getWeekdayLabel(dt);
            const titleText = note ? note : photosCount ? `上传了 ${photosCount} 张生活照` : entry?.title || '星标手记';
            const subPrefix = entry ? `${formatShortDate(dt)} ${weekday} · ${entry.title}` : `${formatShortDate(dt)} ${weekday} · 生活随笔`;
            const badges = [
              star ? renderUiIcon('star', 11) : '',
              note ? renderUiIcon('pen', 11) : '',
              photosCount ? renderUiIcon('image', 11) : '',
              reply ? renderUiIcon('sparkle', 11) : '',
            ]
              .filter(Boolean)
              .join('');
            return `
              <button type="button" class="cat-drill-item" data-archive-date="${escapeHtml(dt)}">
                <div class="cat-drill-main">
                  <div class="cat-drill-title">${escapeHtml(titleText)}</div>
                  <div class="cat-drill-sub">${escapeHtml(subPrefix)}${badges ? `<span class="archive-item-badges">${badges}</span>` : ''}</div>
                </div>
                <svg class="cat-drill-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
              </button>
            `;
          })
          .join('')
      : `<div class="cat-drill-empty">${
          activeFilter === 'star'
            ? '还没有星标任何一天，点手记右上角星标就能收藏高光日'
            : activeFilter === 'note'
              ? '还没有写过补记或生活随笔，点日历任意一天就能写一笔'
              : '还没有收藏或手写补记，去点亮一颗星标或写句随笔吧'
        }</div>`;
  };

  const bindListItems = () => {
    dialog.querySelectorAll('[data-archive-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dt = btn.dataset.archiveDate;
        if (dialog.open) dialog.close();
        dialog.classList.remove('open');
        openDay(dt);
      });
    });
  };

  const initIdx = filterIdxMap[activeFilter] ?? 0;
  dialog.innerHTML = `
    <div class="cat-modal-sheet">
      <div class="cat-modal-head">
        <div class="cat-modal-title-group">
          <span class="cat-modal-dot" style="background:#FFCC43"></span>
          <div>
            <h3 class="cat-modal-title" id="archive-modal-title">收藏与补记</h3>
            <div class="cat-modal-sub">${starredSet.size} 天星标 · ${notedSet.size} 条手写记录</div>
          </div>
        </div>
        <button type="button" class="cat-modal-close" id="archive-modal-close" aria-label="关闭弹窗">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>
      <div class="cat-modal-body">
        <div class="archive-seg" style="--seg-idx:${initIdx}" role="tablist">
          <span class="seg-thumb" aria-hidden="true"></span>
          <button type="button" class="archive-seg-btn ${activeFilter === 'all' ? 'active' : ''}" data-af="all">全部 (${allDates.length})</button>
          <button type="button" class="archive-seg-btn ${activeFilter === 'star' ? 'active' : ''}" data-af="star">${renderUiIcon('star', 11)}星标 (${starredSet.size})</button>
          <button type="button" class="archive-seg-btn ${activeFilter === 'note' ? 'active' : ''}" data-af="note">${renderUiIcon('pen', 11)}补记 (${notedSet.size})</button>
        </div>
        <div class="cat-drill-list" id="archive-drill-list">${buildRowsHtml()}</div>
      </div>
    </div>
  `;

  dialog.querySelector('#archive-modal-close')?.addEventListener('click', () => closeModal(false));
  const archiveSeg = dialog.querySelector('.archive-seg');
  dialog.querySelectorAll('.archive-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.af || 'all';
      if (next === activeFilter) return;
      activeFilter = next;
      haptic(6);
      archiveSeg?.style.setProperty('--seg-idx', String(filterIdxMap[next] ?? 0));
      dialog.querySelectorAll('.archive-seg-btn').forEach((b) => {
        b.classList.toggle('active', (b.dataset.af || 'all') === next);
      });
      const listEl = dialog.querySelector('#archive-drill-list');
      if (listEl) {
        listEl.innerHTML = buildRowsHtml();
        bindListItems();
      }
    });
  });
  bindListItems();
  bindSheetDragDismiss(dialog, closeModal);
  dialog.onclick = (e) => {
    if (e.target === dialog) closeModal(false);
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    closeModal(false);
  };
  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => dialog.classList.add('open'));
}

function renderBookshelfGrid() {
  const shelfEl = $('bookshelf-stage');
  const books = getMonthBooks();
  if (!books.length) {
    shelfEl.innerHTML = `<div class="empty-card">还没有月份手记本</div>`;
    return;
  }

  const cards = books
    .map(
      (b) => `
      <article class="book-slot" data-ym="${escapeHtml(b.ym)}" role="button" tabindex="0">
        <div class="book-cover layout-${b.meta.layout || 'swiss'}" style="--bk-bg:${b.meta.bg};--bk-ink:${b.meta.ink};--bk-accent:${b.meta.accent};--bk-sub:${b.meta.sub}">
          <span class="book-spine" aria-hidden="true"></span>
          <div class="bk-top">
            <span class="bk-vol">NO.${b.month}</span>
            <span class="bk-dot" aria-hidden="true"></span>
          </div>
          <div class="bk-center">
            <div class="bk-big-en">${b.meta.en}</div>
            <div class="bk-rule" aria-hidden="true"></div>
            <div class="bk-cn-title">${b.meta.cn}手记</div>
          </div>
          <div class="bk-foot">
            <span>${b.year}</span>
            <span>${b.days.length}D</span>
          </div>
        </div>
        <div class="book-caption">
          <div class="book-cap-title">${b.year}年${Number(b.month)}月</div>
          <div class="book-cap-sub">${b.days.length}天 · ${b.totalEvents}件事</div>
        </div>
      </article>
    `
    )
    .join('');

  shelfEl.innerHTML = `<div class="books-grid">${cards}</div>`;
  shelfEl.querySelectorAll('.book-slot').forEach((slot) => {
    const openBook = () => {
      saveCurrentScroll();
      state.openBookYm = slot.dataset.ym;
      renderBookshelfArea();
      window.scrollTo({ top: 0 });
    };
    slot.addEventListener('click', openBook);
    slot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openBook();
      }
    });
  });
}

function renderOpenedMonthBook(ym) {
  const book = getMonthBooks().find((b) => b.ym === ym);
  const el = $('month-book-view');
  if (!book) {
    state.openBookYm = null;
    renderBookshelfArea();
    return;
  }

  const tok = formatTokens(book.totalTokens);
  const bannerHtml = `
    <div class="book-open-banner">
      <img class="book-open-cat" src="./assets/cats/${book.month}.webp?v=v3" width="48" height="48" decoding="async" alt="${book.meta.cn}小猫" />
      <div>
        <h2 class="book-open-title">${book.year}年${Number(book.month)}月</h2>
        <div class="book-open-stats">${book.days.length} 天 · ${book.totalEvents} 项记录 · ${tok.val}${tok.unit}</div>
      </div>
    </div>
  `;

  const bodyHtml = `
    <div class="book-pages-list">
      ${book.days
        .map((d) => {
          const dayNum = d.date.slice(8, 10);
          const evLines = (d.eventTitles || [])
            .map(
              (t) => `<div class="bdc-event-line"><span class="bdc-dot"></span><span>${escapeHtml(t)}</span></div>`
            )
            .join('');
          return `
            <article class="book-day-card" data-date="${escapeHtml(d.date)}" role="button" tabindex="0">
              <div class="bdc-date-col">
                <div class="bdc-day">${escapeHtml(dayNum)}</div>
                <div class="bdc-week">${escapeHtml(d.weekday)}</div>
              </div>
              <div class="bdc-body">
                <div class="bdc-top">
                  <h3 class="bdc-title">${escapeHtml(d.title)}</h3>
                </div>
                <div class="bdc-events">${evLines}</div>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;

  el.innerHTML = bannerHtml + bodyHtml;
  el.querySelectorAll('.book-day-card').forEach((card) => {
    card.addEventListener('click', () => openDay(card.dataset.date));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDay(card.dataset.date);
      }
    });
  });
}

/* ===========================
   VIEW 3: AI COMPANION HUB (APPLE iMESSAGE STYLE + STUDIO)
   =========================== */

function getValidDatesSet() {
  return new Set((state.index?.days || []).map((d) => d.date));
}

function bindAiDateJumpChips(container) {
  container?.querySelectorAll('.ai-date-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dt = btn.dataset.jumpDate;
      if (dt) openDay(dt);
    });
  });
}

function getLatestSubstantialYm() {
  const days = state.index?.days || [];
  if (!days.length) return { ym: 'all', label: '近期' };
  const counts = new Map();
  for (const d of days) {
    const ym = d.date.slice(0, 7);
    counts.set(ym, (counts.get(ym) || 0) + 1);
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  const picked = sorted.find(([, cnt]) => cnt >= 5) || sorted[0];
  const ym = picked[0];
  return { ym, label: `${Number(ym.slice(5, 7))} 月` };
}

function scrollChatToBottom(force = false) {
  if (state.activeView !== 'ai') return;
  const stage = document.querySelector('.imsg-stage');
  if (!stage) return;
  const distFromBottom = stage.scrollHeight - stage.scrollTop - stage.clientHeight;
  if (force || distFromBottom < 180) {
    requestAnimationFrame(() => {
      stage.scrollTop = stage.scrollHeight;
    });
  }
}

function renderAiHub() {
  const canvas = $('ai-canvas');
  if (!canvas) return;

  const s = state.index?.summary;
  const totalDays = s?.totalDays || 0;
  const latestMonth = (state.index?.days?.[0]?.date || '2026-12-01').slice(5, 7);
  const validDates = getValidDatesSet();
  const hasHistory = state.aiChat.length > 0;

  const contactHeaderHtml = `
    <div class="imsg-header">
      <img class="imsg-avatar" src="./assets/cats/${latestMonth}.webp?v=v3" width="52" height="52" decoding="async" alt="手记搭档" />
      <div class="imsg-meta">${totalDays} 天记忆${hasHistory ? ' · <button type="button" class="imsg-clear-link" id="ai-clear-chat">清空</button>' : ''}</div>
    </div>
  `;

  const threadHtml = hasHistory
    ? `<div class="imsg-thread" id="ai-chat-thread">
        ${state.aiChat
          .map((m, idx) => {
            const isStreamingThis = state.aiBusy && idx === state.aiChat.length - 1;
            const showCopy = m.role === 'assistant' && !isStreamingThis && (m.content || '').length > 20;
            return `
            <div class="imsg-row ${m.role}">
              <div class="imsg-bubble-wrap">
                <div class="imsg-bubble" id="ai-msg-bubble-${idx}">
                  ${m.role === 'assistant' ? renderAiMarkdown(m.content || '…', validDates) : escapeHtml(m.content)}
                </div>
                ${showCopy ? `<button type="button" class="imsg-copy-btn" data-copy-idx="${idx}">复制</button>` : ''}
              </div>
            </div>
          `;
          })
          .join('')}
      </div>`
    : `<div class="imsg-thread" id="ai-chat-thread">
        <div class="imsg-row assistant">
          <div class="imsg-bubble">想翻哪天的记忆，直接问我就好；也可以点下方快捷按钮一键写月度来信或职场复盘。</div>
        </div>
      </div>`;

  const quickChipsHtml = `
    <div class="imsg-quick-row">
      <button type="button" class="imsg-quick-pill featured" data-report-mode="letter" ${state.aiBusy ? 'disabled' : ''}>月度来信</button>
      <button type="button" class="imsg-quick-pill featured" data-report-mode="work" ${state.aiBusy ? 'disabled' : ''}>职场复盘</button>
      <button type="button" class="imsg-quick-pill featured" data-report-mode="insight" ${state.aiBusy ? 'disabled' : ''}>成长洞察</button>
    </div>
  `;

  canvas.innerHTML = `
    <div class="imsg-shell">
      <div class="imsg-stage">
        ${contactHeaderHtml}
        ${threadHtml}
      </div>
      <div class="imsg-dock">
        ${quickChipsHtml}
        <div class="imsg-composer">
          <textarea id="ai-chat-input" rows="1" enterkeyhint="send" placeholder="发消息…"></textarea>
          <button type="button" class="imsg-send-btn ${state.aiBusy ? 'stop' : ''}" id="ai-send-btn" aria-label="${state.aiBusy ? '停止' : '发送'}">
            ${
              state.aiBusy
                ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`
                : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>`
            }
          </button>
        </div>
      </div>
    </div>
  `;

  bindAiDateJumpChips(canvas);

  // Two-step confirmation for clearing chat history
  const clearBtn = $('ai-clear-chat');
  if (clearBtn) {
    let confirmTimer = null;
    clearBtn.addEventListener('click', () => {
      if (clearBtn.dataset.armed !== '1') {
        clearBtn.dataset.armed = '1';
        clearBtn.textContent = '确认清空？';
        clearBtn.classList.add('armed');
        clearTimeout(confirmTimer);
        confirmTimer = setTimeout(() => {
          clearBtn.dataset.armed = '0';
          clearBtn.textContent = '清空';
          clearBtn.classList.remove('armed');
        }, 3000);
        return;
      }
      clearTimeout(confirmTimer);
      state.aiChat = [];
      saveChat([]);
      renderAiHub();
      showToast('已清空对话');
    });
  }

  canvas.querySelectorAll('.imsg-copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.copyIdx);
      const txt = state.aiChat[idx]?.content || '';
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        haptic(8);
        btn.textContent = '✓ 已复制';
        btn.classList.add('copied');
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(() => {
          btn.textContent = '复制';
          btn.classList.remove('copied');
        }, 1600);
      } catch {
        showToast('请长按气泡手动复制');
      }
    });
  });

  canvas.querySelectorAll('[data-report-mode]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      const mode = btn.dataset.reportMode;
      if (mode === 'letter' || mode === 'work') {
        openReportPickerModal(mode);
      } else {
        triggerQuickReport(mode);
      }
    });
  });

  const input = $('ai-chat-input');
  const stageEl = canvas.querySelector('.imsg-stage');
  stageEl?.addEventListener('click', (e) => {
    if (document.body.classList.contains('keyboard-open') && !e.target.closest('button, a')) {
      dismissKeyboardMode();
    }
  });

  if (input) {
    let blurTimer = null;
    let settleTimer = null;
    if (state.aiDraft) {
      input.value = state.aiDraft;
      input.style.height = 'auto';
      input.style.height = `${Math.min(100, input.scrollHeight)}px`;
    }
    input.addEventListener('focus', () => {
      clearTimeout(blurTimer);
      clearTimeout(settleTimer);
      state.aiKbSettled = false;
      document.body.classList.add('keyboard-open');
      syncAiViewport();
      scrollChatToBottom(true);
      settleTimer = setTimeout(() => {
        state.aiKbSettled = true;
        syncAiViewport();
        scrollChatToBottom(true);
      }, 260);
    });
    input.addEventListener('blur', () => {
      clearTimeout(blurTimer);
      clearTimeout(settleTimer);
      blurTimer = setTimeout(() => {
        if (document.activeElement !== $('ai-chat-input')) {
          dismissKeyboardMode();
        }
      }, 150);
    });
    input.addEventListener('input', () => {
      state.aiDraft = input.value;
      input.style.height = 'auto';
      input.style.height = `${Math.min(100, input.scrollHeight)}px`;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendAiChatMessage(input.value);
      }
    });
  }

  requestAnimationFrame(() => {
    syncAiViewport();
    if (state.aiChat.length > 0) scrollChatToBottom(true);
  });

  const sendBtn = $('ai-send-btn');
  sendBtn?.addEventListener('pointerdown', (e) => {
    // Keep input focused through tap so the composer never jumps before click fires
    e.preventDefault();
  });
  sendBtn?.addEventListener('click', () => {
    if (state.aiBusy && state.aiAbort) {
      state.aiAbort.abort();
      return;
    }
    sendAiChatMessage(input?.value || '');
  });
}

async function sendAiChatMessage(rawText) {
  const query = String(rawText || '').trim();
  if (!query || state.aiBusy) return;
  if (!isAiConfigured()) {
    showToast('请先在「设置」中配置 API Key');
    switchView('settings');
    return;
  }
  if (!state.index) {
    showToast('手记数据尚未加载完成');
    return;
  }

  const totalDays = state.index?.summary?.totalDays || state.index?.days?.length || 0;
  const loadingPlaceholder = `正在检索你的 ${totalDays} 天记忆…`;
  dismissKeyboardMode();
  state.aiDraft = '';
  state.aiBusy = true;
  state.aiAbort = new AbortController();
  state.aiChat.push({ role: 'user', content: query });
  const assistantIdx = state.aiChat.length;
  state.aiChat.push({ role: 'assistant', content: loadingPlaceholder, recalled: [] });
  renderAiHub();
  scrollChatToBottom(true);

  const validDates = getValidDatesSet();
  try {
    const { systemPrompt, recalledDates } = await buildChatSystemPrompt({
      index: state.index,
      query,
      currentDate: state.currentDate,
      loadDayEntry,
      getUserNote,
    });
    state.aiChat[assistantIdx].recalled = recalledDates;

    const historyMsgs = state.aiChat
      .slice(0, assistantIdx)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    const finalText = await streamAiCompletion({
      systemPrompt,
      messages: historyMsgs,
      signal: state.aiAbort.signal,
      maxTokens: 1800,
      onDelta: (_delta, full) => {
        state.aiChat[assistantIdx].content = full;
        const bubble = $(`ai-msg-bubble-${assistantIdx}`);
        if (bubble) {
          bubble.innerHTML = renderAiMarkdown(full, validDates);
          bindAiDateJumpChips(bubble);
          scrollChatToBottom(false);
        }
      },
    });

    state.aiChat[assistantIdx].content = finalText || '（模型未返回内容）';
    saveChat(state.aiChat);
  } catch (err) {
    if (err.name === 'AbortError') {
      state.aiChat[assistantIdx].content =
        (state.aiChat[assistantIdx].content || '').replace(loadingPlaceholder, '') +
        '\n\n*（已停止生成）*';
      saveChat(state.aiChat);
    } else {
      state.aiChat[assistantIdx].content = `调用失败：${err.message}`;
    }
  } finally {
    state.aiBusy = false;
    state.aiAbort = null;
    renderAiHub();
    scrollChatToBottom(false);
  }
}

function openReportPickerModal(mode) {
  if (state.aiBusy) return;
  if (!isAiConfigured()) {
    showToast('请先在「设置」中配置 API Key');
    switchView('settings');
    return;
  }
  if (!state.index) {
    showToast('手记数据尚未加载完成');
    return;
  }
  const dialog = $('report-picker-dialog');
  if (!dialog) {
    triggerQuickReport(mode);
    return;
  }

  const books = getMonthBooks();
  const recommended = getLatestSubstantialYm();
  const isLetter = mode === 'letter';
  const titleText = isLetter ? '选择月度来信范围' : '选择职场复盘范围';
  const subText = isLetter ? '挑选某个月份，让搭档为你写一封温暖手记来信' : '挑选某个月份，生成可直接用于月报/述职的成果复盘';
  const dotColor = isLetter ? '#FFCC43' : '#19CF9D';

  const closeModal = (immediate = false) => {
    if (dialog.open) {
      dialog.classList.remove('open');
      if (immediate) {
        dialog.close();
      } else {
        setTimeout(() => {
          if (dialog.open) dialog.close();
        }, 220);
      }
    }
  };

  const monthChipsHtml = books
    .map((b) => {
      const isRec = b.ym === recommended.ym;
      const lbl = `${Number(b.month)} 月`;
      return `
        <button type="button" class="picker-chip ${isRec ? 'primary' : ''}" data-pick-ym="${escapeHtml(b.ym)}" data-pick-lbl="${escapeHtml(lbl)}">
          <span class="picker-chip-title">${b.year}年${Number(b.month)}月${isRec ? ' · 推荐' : ''}</span>
          <span class="picker-chip-sub">${b.days.length} 天 · ${b.totalEvents} 件事</span>
        </button>
      `;
    })
    .join('');

  const totalDays = state.index?.summary?.totalDays || (state.index?.days || []).length;
  const totalEvents = state.index?.summary?.totalEvents || 0;

  dialog.innerHTML = `
    <div class="cat-modal-sheet">
      <div class="cat-modal-head">
        <div class="cat-modal-title-group">
          <span class="cat-modal-dot" style="background:${dotColor}"></span>
          <div>
            <h3 class="cat-modal-title" id="picker-modal-title">${titleText}</h3>
            <div class="cat-modal-sub">${subText}</div>
          </div>
        </div>
        <button type="button" class="cat-modal-close" id="picker-modal-close" aria-label="关闭弹窗">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>
      <div class="cat-modal-body">
        <div class="picker-grid">
          ${monthChipsHtml}
          <button type="button" class="picker-chip full-span" data-pick-ym="all" data-pick-lbl="全部记录">
            <span class="picker-chip-title">全部记录总结</span>
            <span class="picker-chip-sub">${totalDays} 天 · ${totalEvents} 件事</span>
          </button>
        </div>
      </div>
    </div>
  `;

  dialog.querySelector('#picker-modal-close')?.addEventListener('click', () => closeModal(false));
  bindSheetDragDismiss(dialog, closeModal);
  dialog.querySelectorAll('[data-pick-ym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ym = btn.dataset.pickYm;
      const label = btn.dataset.pickLbl;
      if (dialog.open) dialog.close();
      dialog.classList.remove('open');
      triggerQuickReport(mode, { ym, label });
    });
  });
  dialog.onclick = (e) => {
    if (e.target === dialog) closeModal(false);
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    closeModal(false);
  };
  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => dialog.classList.add('open'));
}

async function triggerQuickReport(mode, customScope = null) {
  if (state.aiBusy) return;
  if (!isAiConfigured()) {
    showToast('请先在「设置」中配置 API Key');
    switchView('settings');
    return;
  }
  if (!state.index) {
    showToast('手记数据尚未加载完成');
    return;
  }

  const fallbackScope = getLatestSubstantialYm();
  const scopeYm = mode === 'insight' ? 'all' : customScope?.ym || fallbackScope.ym;
  const label = customScope?.label || fallbackScope.label;
  const userLabel =
    mode === 'letter'
      ? `给我写一封 ${label} 手记来信`
      : mode === 'work'
        ? `帮我生成一份 ${label} 职场复盘`
        : '帮我做一份全量成长洞察分析';
  const loadingPlaceholder =
    mode === 'letter'
      ? `正在翻阅你 ${label} 的手记，准备写信…`
      : mode === 'work'
        ? `正在汇总你 ${label} 的项目交付与踩坑沉淀…`
        : '正在横向分析你的技能进化曲线与精力密码…';

  dismissKeyboardMode();
  state.aiBusy = true;
  state.aiAbort = new AbortController();
  state.aiChat.push({ role: 'user', content: userLabel });
  const assistantIdx = state.aiChat.length;
  state.aiChat.push({ role: 'assistant', content: loadingPlaceholder });
  renderAiHub();
  scrollChatToBottom(true);

  const validDates = getValidDatesSet();
  try {
    const { systemPrompt, userPrompt } = await buildSpecialReportPrompt({
      mode,
      scopeYm,
      index: state.index,
      loadDayEntry,
      getUserNote,
    });

    const finalText = await streamAiCompletion({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      signal: state.aiAbort.signal,
      maxTokens: 2400,
      onDelta: (_d, full) => {
        state.aiChat[assistantIdx].content = full;
        const bubble = $(`ai-msg-bubble-${assistantIdx}`);
        if (bubble) {
          bubble.innerHTML = renderAiMarkdown(full, validDates);
          bindAiDateJumpChips(bubble);
          scrollChatToBottom(false);
        }
      },
    });

    state.aiChat[assistantIdx].content = finalText || '（模型未返回内容）';
    saveChat(state.aiChat);
  } catch (err) {
    if (err.name === 'AbortError') {
      state.aiChat[assistantIdx].content =
        (state.aiChat[assistantIdx].content || '').replace(loadingPlaceholder, '') +
        '\n\n*（已停止生成）*';
      saveChat(state.aiChat);
    } else {
      state.aiChat[assistantIdx].content = `生成失败：${err.message}`;
    }
  } finally {
    state.aiBusy = false;
    state.aiAbort = null;
    renderAiHub();
    scrollChatToBottom(false);
  }
}

/* ===========================
   VIEW 4: COLORFUL MEMOIR / STATS
   =========================== */

function renderDonutSvg(categories, total, colors = getThemeCharts().donut, selectedCat = null) {
  const r = 42;
  const cx = 58;
  const cy = 58;
  const C = 2 * Math.PI * r;
  let offset = 0;

  const segs = categories.map((c, i) => {
    const frac = total > 0 ? c.count / total : 0;
    const len = Math.max(0, frac * C - 3);
    const dash = `${len.toFixed(2)} ${(C - len).toFixed(2)}`;
    const color = colors[i % colors.length];
    const isSel = selectedCat && selectedCat === c.category;
    const dim = selectedCat && !isSel ? '0.32' : '1';
    const sw = isSel ? '16.5' : '14';
    const el = `<circle class="donut-seg-hit" data-cat="${escapeHtml(c.category)}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${dash}" stroke-dashoffset="${(-offset).toFixed(2)}" opacity="${dim}"/>`;
    offset += frac * C;
    return el;
  });

  const activeObj = selectedCat ? categories.find((c) => c.category === selectedCat) : null;
  const centerNum = activeObj ? activeObj.count : total;
  const centerLbl = activeObj ? activeObj.category : '项事项';

  return `
    <div class="donut-box">
      <svg viewBox="0 0 116 116" aria-hidden="true">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-muted)" stroke-width="14"/>
        ${segs.join('')}
      </svg>
      <div class="donut-center">
        <div class="donut-num">${centerNum}</div>
        <div class="donut-lbl">${escapeHtml(centerLbl)}</div>
      </div>
    </div>
  `;
}

function renderStats() {
  if (!state.index) return;
  const s = state.index.summary;
  const days = state.index.days || [];
  const tok = formatTokens(s.totalTokens);
  const completed = s.completedEvents ?? s.totalEvents;
  const pct = s.totalEvents ? Math.round((completed / s.totalEvents) * 100) : 100;
  const latestMonth = (days[0]?.date || '2026-12-01').slice(5, 7);
  const tc = getThemeCharts();

  // Completion Ring SVG
  const rr = 26;
  const rc = 2 * Math.PI * rr;
  const ringDash = `${((pct / 100) * rc).toFixed(1)} ${rc.toFixed(1)}`;

  // Smooth colorful line chart (chronological, up to latest 12 days)
  const chronoDays = days.slice(0, 12).reverse();
  const maxMsgs = Math.max(1, ...chronoDays.map((d) => d.stats?.userMessages || 1));
  const latestLineDay = chronoDays[chronoDays.length - 1] || { date: '', stats: {} };
  const formatLineMeta = (d) => {
    if (!d || !d.date) return '';
    const dtTok = formatTokens(d.stats?.totalTokens || 0);
    return `${formatShortDate(d.date)} · ${d.stats?.userMessages || 0} 次 · ${dtTok.val}${dtTok.unit}`;
  };

  const renderLineChartHtml = (activeDate) => {
    const W = 320;
    const H = 108;
    const padX = 12;
    const padTop = 16;
    const padBottom = 10;
    const usableW = W - padX * 2;
    const usableH = H - padTop - padBottom;
    const count = chronoDays.length;

    const pts = chronoDays.map((d, i) => {
      const msgs = d.stats?.userMessages || 0;
      const x = count > 1 ? padX + (i / (count - 1)) * usableW : W / 2;
      const y = H - padBottom - (msgs / maxMsgs) * usableH;
      return { x, y, msgs, date: d.date };
    });

    let lineD = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      lineD += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${H - padBottom} L ${pts[0].x.toFixed(1)} ${H - padBottom} Z`;

    const gridYs = [padTop, padTop + usableH * 0.5, H - padBottom];
    const gridLines = gridYs
      .map(
        (gy) =>
          `<line x1="${padX}" y1="${gy.toFixed(1)}" x2="${W - padX}" y2="${gy.toFixed(1)}" stroke="var(--hairline)" stroke-dasharray="3 3" stroke-width="1"/>`
      )
      .join('');

    const dots = pts
      .map((p) => {
        const isAct = p.date === activeDate;
        return `
          <g class="line-dot-hit" data-line-date="${escapeHtml(p.date)}">
            ${isAct ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="9" fill="${tc.dotActHalo}" opacity="0.34"/>` : ''}
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isAct ? '5' : '3.6'}" fill="${isAct ? tc.dotActFill : 'var(--surface)'}" stroke="${isAct ? tc.dotActStroke : tc.dotStroke}" stroke-width="${isAct ? '2.4' : '2.1'}"/>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="12" fill="transparent"/>
          </g>
        `;
      })
      .join('');

    const xAxis = chronoDays
      .map((d) => {
        const isAct = d.date === activeDate;
        return `<button type="button" class="line-x-btn ${isAct ? 'active' : ''}" data-line-date="${escapeHtml(d.date)}">${escapeHtml(d.date.slice(8, 10))}</button>`;
      })
      .join('');

    return `
      <svg class="line-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="dailyLineGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${tc.lineStops[0]}"/>
            <stop offset="52%" stop-color="${tc.lineStops[1]}"/>
            <stop offset="100%" stop-color="${tc.lineStops[2]}"/>
          </linearGradient>
          <linearGradient id="dailyAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${tc.areaTop}" stop-opacity="0.24"/>
            <stop offset="100%" stop-color="${tc.areaBot}" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaD}" fill="url(#dailyAreaGrad)"/>
        <path d="${lineD}" fill="none" stroke="url(#dailyLineGrad)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
      </svg>
      <div class="line-x-axis">${xAxis}</div>
    `;
  };

  // Categories Donut + Interactive Modal Popup
  const cats = s.categories || [];
  const totalCat = cats.reduce((acc, c) => acc + c.count, 0);

  const getMatchesForCategory = (catName) => {
    if (!catName) return [];
    const results = [];
    for (const d of days) {
      if (Array.isArray(d.eventItems) && d.eventItems.length) {
        const hits = d.eventItems.filter((it) => it.category === catName);
        if (hits.length) {
          results.push({
            date: d.date,
            weekday: d.weekday || '',
            dayTitle: d.title,
            hitTitles: hits.map((h) => h.title),
            count: hits.length,
          });
        }
      } else if (Array.isArray(d.categories) && d.categories.includes(catName)) {
        results.push({
          date: d.date,
          weekday: d.weekday || '',
          dayTitle: d.title,
          hitTitles: d.eventTitles || [],
          count: 1,
        });
      }
    }
    return results;
  };

  const renderDonutSectionHtml = (activeCat) => {
    const legendHtml = cats
      .map((c, i) => {
        const color = tc.donut[i % tc.donut.length];
        const share = totalCat ? Math.round((c.count / totalCat) * 100) : 0;
        const isSel = activeCat === c.category;
        return `
          <button type="button" class="legend-row ${isSel ? 'active' : ''}" data-cat="${escapeHtml(c.category)}">
            <div class="legend-left">
              <span class="legend-dot" style="background:${color}"></span>
              <span>${escapeHtml(c.category)}</span>
            </div>
            <span class="legend-val">${c.count} · ${share}%</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="donut-layout">
        ${renderDonutSvg(cats, totalCat, tc.donut, activeCat)}
        <div class="donut-legend">${legendHtml}</div>
      </div>
    `;
  };

  const closeCategoryModal = (immediate = false) => {
    const dialog = $('cat-drill-dialog');
    if (dialog && dialog.open) {
      dialog.classList.remove('open');
      if (immediate) {
        dialog.close();
      } else {
        setTimeout(() => {
          if (dialog.open) dialog.close();
        }, 220);
      }
    }
    if (state.selectedDonutCat) {
      state.selectedDonutCat = null;
      const slot = $('donut-section-slot');
      if (slot) {
        slot.innerHTML = renderDonutSectionHtml(null);
        bindDonutEvents();
      }
    }
  };

  const openCategoryModal = (catName) => {
    const dialog = $('cat-drill-dialog');
    if (!dialog || !catName) return;
    const catIdx = cats.findIndex((c) => c.category === catName);
    const catObj = catIdx >= 0 ? cats[catIdx] : { category: catName, count: 0 };
    const catColor = tc.donut[(catIdx >= 0 ? catIdx : 0) % tc.donut.length];
    const share = totalCat ? Math.round((catObj.count / totalCat) * 100) : 0;
    const matches = getMatchesForCategory(catName);
    const totalItemsCount = matches.reduce((sum, m) => sum + m.count, 0);

    const rowsHtml = matches.length
      ? matches
          .map(
            (m) => `
            <button type="button" class="cat-drill-item" data-cat-date="${escapeHtml(m.date)}">
              <div class="cat-drill-main">
                <div class="cat-drill-title">${escapeHtml(m.hitTitles[0] || m.dayTitle)}${m.count > 1 ? ` <span class="cat-drill-multi">+${m.count - 1}</span>` : ''}</div>
                <div class="cat-drill-sub">${escapeHtml(formatShortDate(m.date))} ${escapeHtml(m.weekday)} · ${escapeHtml(m.dayTitle)}</div>
              </div>
              <svg class="cat-drill-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
            </button>
          `
          )
          .join('')
      : `<div class="cat-drill-empty">请点右上角同步按钮拉取最新索引后查看该领域明细</div>`;

    dialog.innerHTML = `
      <div class="cat-modal-sheet" style="--cat-col:${catColor}">
        <div class="cat-modal-head">
          <div class="cat-modal-title-group">
            <span class="cat-modal-dot" style="background:${catColor}"></span>
            <div>
              <h3 class="cat-modal-title" id="cat-modal-title">${escapeHtml(catName)}</h3>
              <div class="cat-modal-sub">${matches.length} 天 · ${totalItemsCount || catObj.count} 项 · 占比 ${share}%</div>
            </div>
          </div>
          <button type="button" class="cat-modal-close" id="cat-modal-close" aria-label="关闭弹窗">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        <div class="cat-modal-body">
          <div class="cat-drill-list">${rowsHtml}</div>
        </div>
      </div>
    `;

    dialog.querySelector('#cat-modal-close')?.addEventListener('click', () => closeCategoryModal(false));
    bindSheetDragDismiss(dialog, closeCategoryModal);
    dialog.querySelectorAll('[data-cat-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dt = btn.dataset.catDate;
        if (dialog.open) dialog.close();
        dialog.classList.remove('open');
        state.selectedDonutCat = null;
        openDay(dt);
      });
    });
    dialog.onclick = (e) => {
      if (e.target === dialog) closeCategoryModal(false);
    };
    dialog.oncancel = (e) => {
      e.preventDefault();
      closeCategoryModal(false);
    };

    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => dialog.classList.add('open'));
  };

  // Model Attendance (supports GPT, Gemini, Claude dynamically)
  const models = s.models && s.models.length ? s.models : [{ model: 'Gemini', count: s.totalEvents }];
  const totalModelUses = models.reduce((acc, m) => acc + m.count, 0) || 1;
  const gptCount = models
    .filter((m) => m.model.toLowerCase().includes('gpt') || m.model.toLowerCase().includes('codex'))
    .reduce((acc, m) => acc + m.count, 0);
  const geminiCount = models.find((m) => m.model.toLowerCase().includes('gemini'))?.count || 0;
  const claudeCount = models.find((m) => m.model.toLowerCase().includes('claude'))?.count || 0;
  const modelSegs = [
    { key: 'gpt', name: 'GPT', count: gptCount, cls: 'model-seg-codex' },
    { key: 'gemini', name: 'Gemini', count: geminiCount, cls: 'model-seg-gemini' },
    { key: 'claude', name: 'Claude', count: claudeCount, cls: 'model-seg-claude' },
  ].filter((x) => x.count > 0);
  const modelBarHtml = modelSegs
    .map((m) => `<div class="${m.cls}" style="width:${Math.max(4, Math.round((m.count / totalModelUses) * 100))}%"></div>`)
    .join('');
  const modelLegendHtml = modelSegs
    .map((m) => `<span class="model-stat-item">${renderModelPill(m.name)} <strong>${m.count}</strong> 项</span>`)
    .join('');

  // Interactive Skill Tree (replaces Highlights wall)
  const skillTree = s.skillTree || { unlockedCount: 0, totalNodes: 0, totalLevel: 0, branches: [] };
  const branchSpecOf = (b) =>
    tc.skillBranches[b.id] || { color: b.color || '#4925F5', text: b.color || '#4925F5', onSolid: '#FFFFFF' };
  const branchStyleOf = (spec) =>
    `--sk-color:${spec.color};--sk-text:${spec.text};--sk-on-solid:${spec.onSolid}`;
  const allSkillNodes = [];
  for (const b of skillTree.branches || []) {
    const spec = branchSpecOf(b);
    for (const n of b.nodes || []) {
      allSkillNodes.push({ ...n, branchName: b.fullName || b.name, branchSpec: spec });
    }
  }
  let selectedSkillId =
    allSkillNodes.find((n) => n.id === 'pwa_ship' && n.unlocked)?.id ||
    allSkillNodes.find((n) => n.unlocked)?.id ||
    allSkillNodes[0]?.id ||
    null;

  const renderSkillInspector = (nodeId) => {
    const n = allSkillNodes.find((x) => x.id === nodeId);
    if (!n) return '';
    const pctBar = n.unlocked ? Math.min(100, Math.round((n.level / (n.maxLevel || 5)) * 100)) : 0;
    const lvLabel = !n.unlocked ? '待点亮' : n.level >= 5 ? 'MAX 满级' : `Lv.${n.level} / 5`;
    const dateChips = (n.milestoneDates || [])
      .map(
        (dt) =>
          `<button type="button" class="sk-date-chip" data-sk-date="${escapeHtml(dt)}">${renderUiIcon('calendar', 11)}<span>${escapeHtml(formatShortDate(dt))} ›</span></button>`
      )
      .join('');
    return `
      <div class="sk-inspector" style="${branchStyleOf(n.branchSpec)}">
        <div class="sk-ins-top">
          <div class="sk-ins-title-wrap">
            <span class="sk-ins-icon">${renderSkillIconSvg(n.id, 18)}</span>
            <div>
              <div class="sk-ins-name">${escapeHtml(n.name)} <span class="sk-ins-branch">${escapeHtml(n.branchName)}</span></div>
              <div class="sk-ins-sub">${
                n.unlocked
                  ? `实战 ${n.xp} 次 · 首次点亮 ${formatShortDate(n.firstDate)}`
                  : '尚未解锁 · 写下对应主题手记后自动点亮'
              }</div>
            </div>
          </div>
          <span class="sk-ins-lv ${n.level >= 5 ? 'max' : n.unlocked ? '' : 'locked'}">${lvLabel}</span>
        </div>
        <div class="sk-ins-bar"><div class="sk-ins-bar-fill" style="width:${pctBar}%"></div></div>
        <p class="sk-ins-desc">${escapeHtml(n.desc || '')}</p>
        ${dateChips ? `<div class="sk-ins-dates">${dateChips}</div>` : ''}
      </div>
    `;
  };

  const renderSkillTreeColumns = (activeId) => {
    const branches = skillTree.branches || [];
    if (!branches.length) return `<div style="text-align:center;padding:16px;color:var(--ink-tertiary);font-size:12.5px">同步最新索引后展示技能树</div>`;

    const svgCanopy = `
      <svg class="sk-canopy-svg" viewBox="0 0 320 34" preserveAspectRatio="none" aria-hidden="true">
        ${branches
          .map((b, i) => {
            const tx = 40 + i * 80;
            const spec = branchSpecOf(b);
            return `<path d="M 160 2 C 160 18, ${tx} 14, ${tx} 34" fill="none" stroke="${spec.color}" stroke-width="2.3" stroke-opacity="0.82" stroke-linecap="round"/>`;
          })
          .join('')}
        <circle cx="160" cy="3" r="3.2" fill="${isDarkTheme() ? '#5BE4AC' : '#002CB0'}"/>
      </svg>
    `;

    const colsHtml = branches
      .map((b) => {
        const spec = branchSpecOf(b);
        const stStyle = branchStyleOf(spec);
        const nodesHtml = (b.nodes || [])
          .map((n, idx) => {
            const isSel = n.id === activeId;
            const isMax = n.level >= 5;
            const badgeText = !n.unlocked ? '待点亮' : isMax ? 'MAX' : `Lv.${n.level}`;
            const stemHtml =
              idx > 0
                ? `<div class="sk-stem ${n.unlocked ? 'lit' : 'dim'}" style="${stStyle}"></div>`
                : '';
            return `
              ${stemHtml}
              <button type="button" class="sk-node ${n.unlocked ? 'unlocked' : 'locked'} ${isMax ? 'max' : ''} ${isSel ? 'selected' : ''}" data-sk-id="${escapeHtml(n.id)}" style="${stStyle}">
                <span class="sk-orb">
                  <span class="sk-orb-emoji">${renderSkillIconSvg(n.id, 20)}</span>
                  <span class="sk-lv-tag ${isMax ? 'max' : ''}">${badgeText}</span>
                </span>
                <span class="sk-node-lbl">${escapeHtml(n.name)}</span>
              </button>
            `;
          })
          .join('');
        return `
          <div class="sk-col" style="${stStyle}">
            <div class="sk-col-head">${escapeHtml(b.name)}</div>
            <div class="sk-col-nodes">${nodesHtml}</div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="sk-root-wrap">
        <span class="sk-root-pill">${s.firstDate ? escapeHtml(s.firstDate.replace(/-/g, '.')) : '起点'} · 成长起点</span>
      </div>
      ${svgCanopy}
      <div class="sk-grid">${colsHtml}</div>
    `;
  };

  const calcCompanionDays = (firstDateStr) => {
    if (!firstDateStr) return s.totalDays || 0;
    const [y, m, d] = firstDateStr.split('-').map(Number);
    const startUtc = Date.UTC(y, m - 1, d);
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(s.totalDays || 1, Math.floor((todayUtc - startUtc) / 86400000) + 1);
  };
  const companionDays = calcCompanionDays(s.firstDate);

  const projects = Array.isArray(s.projects) ? s.projects : [];
  const projPalette = isDarkTheme()
    ? [
        { color: '#5BE4AC', text: '#5BE4AC', onSolid: '#0B0F15' },
        { color: '#FFCC43', text: '#FFCC43', onSolid: '#0B0F15' },
        { color: '#61BFF3', text: '#61BFF3', onSolid: '#0B0F15' },
        { color: '#B8A9FF', text: '#C5B8FF', onSolid: '#120E29' },
      ]
    : [
        { color: '#002CB0', text: '#002CB0', onSolid: '#FFFFFF' },
        { color: '#1D6BFF', text: '#1256DB', onSolid: '#FFFFFF' },
        { color: '#49CFC2', text: '#077A70', onSolid: '#00248F' },
        { color: '#36B5F5', text: '#0A6EB0', onSolid: '#062952' },
      ];

  const formatProjRange = (first, latest) => {
    const f = first ? first.slice(5).replace('-', '.') : '';
    const l = latest ? latest.slice(5).replace('-', '.') : '';
    return f && l && f !== l ? `${f} – ${l}` : f || l;
  };

  const openProjectModal = (proj, pal) => {
    const dialog = $('project-modal-dialog');
    if (!dialog || !proj) return;
    const styleStr = `--proj-color:${pal.color};--proj-text:${pal.text};--proj-on-solid:${pal.onSolid}`;
    const tokStr = proj.totalTokens > 0 ? ` · ${formatTokenStr(proj.totalTokens)}` : '';
    const timelineHtml = (proj.milestones || [])
      .map((m) => {
        const mModels = Array.isArray(m.models) && m.models.length ? m.models.join(' / ') : 'Gemini';
        const mTok = m.tokens > 0 ? formatTokenStr(m.tokens) : '';
        return `
          <button type="button" class="proj-tl-item" data-proj-date="${escapeHtml(m.date)}">
            <div class="proj-tl-head">
              <span class="proj-tl-date">${escapeHtml(formatShortDate(m.date))}</span>
              <span class="proj-tl-meta">
                <span>${escapeHtml(mModels)}</span>
                ${mTok ? `<span>· ${escapeHtml(mTok)}</span>` : ''}
              </span>
            </div>
            <div class="proj-tl-title">${escapeHtml(m.title)}</div>
            ${m.summary ? `<p class="proj-tl-summary">${escapeHtml(m.summary)}</p>` : ''}
          </button>
        `;
      })
      .join('');

    dialog.innerHTML = `
      <div class="cat-modal-sheet" style="${styleStr}">
        <div class="cat-modal-head">
          <div class="cat-modal-title-group">
            <span class="cat-modal-dot" style="background:${pal.color}"></span>
            <div>
              <h3 class="cat-modal-title" id="project-modal-title">${escapeHtml(proj.name)}</h3>
              <div class="cat-modal-sub">${escapeHtml(formatProjRange(proj.firstDate, proj.latestDate))} · ${proj.dayCount} 天 · ${proj.eventCount} 项${escapeHtml(tokStr)}</div>
            </div>
          </div>
          <button type="button" class="cat-modal-close" id="project-modal-close" aria-label="关闭弹窗">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        <div class="cat-modal-body">
          ${proj.tagline ? `<p class="proj-modal-tagline">${escapeHtml(proj.tagline)}</p>` : ''}
          <div class="proj-timeline">${timelineHtml}</div>
        </div>
      </div>
    `;

    const closeModal = (immediate = false) => {
      if (dialog.open) {
        dialog.classList.remove('open');
        if (immediate) {
          dialog.close();
        } else {
          setTimeout(() => {
            if (dialog.open) dialog.close();
          }, 220);
        }
      }
    };
    dialog.querySelector('#project-modal-close')?.addEventListener('click', () => closeModal(false));
    bindSheetDragDismiss(dialog, closeModal);
    dialog.onclick = (e) => {
      if (e.target === dialog) closeModal(false);
    };
    dialog.oncancel = (e) => {
      e.preventDefault();
      closeModal(false);
    };
    dialog.querySelectorAll('.proj-tl-item').forEach((item) => {
      item.addEventListener('click', () => {
        const dt = item.dataset.projDate;
        closeModal(true);
        if (dt) openDay(dt);
      });
    });

    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => dialog.classList.add('open'));
  };

  const projectsListHtml = projects.length
    ? projects
        .map((p, idx) => {
          const pal = projPalette[idx % projPalette.length];
          const styleStr = `--proj-color:${pal.color};--proj-text:${pal.text};--proj-on-solid:${pal.onSolid}`;
          const numStr = String(idx + 1).padStart(2, '0');
          const tokStr = p.totalTokens > 0 ? formatTokenStr(p.totalTokens) : '';
          return `
            <button type="button" class="proj-card" data-proj-idx="${idx}" style="${styleStr}">
              <div class="proj-card-top">
                <div class="proj-card-title-wrap">
                  <span class="proj-num">${numStr}</span>
                  <h3 class="proj-name">${escapeHtml(p.name)}</h3>
                </div>
                <span class="proj-status">${escapeHtml(p.status || '进行中')}</span>
              </div>
              <p class="proj-tagline">${escapeHtml(p.tagline || '')}</p>
              <div class="proj-card-foot">
                <span class="proj-span">${escapeHtml(formatProjRange(p.firstDate, p.latestDate))}</span>
                <span class="proj-metrics">
                  <span>${p.eventCount} 项${tokStr ? ` · ${escapeHtml(tokStr)}` : ''}</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                </span>
              </div>
            </button>
          `;
        })
        .join('')
    : `<div class="empty-card">点右上角同步最新索引后即可查看项目集</div>`;

  const canvas = $('stats-canvas');
  canvas.innerHTML = `
    <!-- 1. Pastel Gradient Milestone Banner + Completion Ring -->
    <section class="memoir-hero">
      <div class="memoir-hero-left">
        <img class="memoir-cat-avatar" src="./assets/cats/${latestMonth}.webp?v=v3" width="52" height="52" decoding="async" alt="本月小猫" />
        <div>
          <div class="memoir-eyebrow">陪伴里程碑${s.firstDate ? ` · 始于 ${formatShortDate(s.firstDate)}` : ''}</div>
          <h2 class="memoir-headline">一起走过 ${companionDays} 天</h2>
          <div class="memoir-sub">${s.totalUserMessages} 次对话 · ${s.totalToolCalls} 次协作</div>
        </div>
      </div>
      <div class="ring-wrap" title="事项完成率">
        <svg viewBox="0 0 66 66" aria-hidden="true">
          <defs>
            <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="${tc.ringStart}"/>
              <stop offset="100%" stop-color="${tc.ringEnd}"/>
            </linearGradient>
          </defs>
          <circle cx="33" cy="33" r="${rr}" fill="none" stroke="${tc.ringTrack}" stroke-width="6"/>
          <circle cx="33" cy="33" r="${rr}" fill="none" stroke="url(#ringGrad)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${ringDash}"/>
        </svg>
        <div class="ring-center">
          <div class="ring-pct">${pct}%</div>
          <div class="ring-lbl">完成率</div>
        </div>
      </div>
    </section>

    <!-- 2. Sleek Centered 2-Column KPI Card (Completed Events + Total Compute) -->
    <section class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-val">${s.totalEvents}<span class="kpi-unit">件</span></div>
        <div class="kpi-label">完成事项</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-val">${tok.val}<span class="kpi-unit">${tok.unit}</span></div>
        <div class="kpi-label">累计算力</div>
      </div>
    </section>

    <!-- 3. 3-Tab Segmented Capsule Switcher: Data Stats vs Growth Skill Tree vs Projects -->
    <div class="stats-seg" style="--seg-idx:${{ data: 0, skills: 1, projects: 2 }[state.statsTab] ?? 0}" role="tablist" aria-label="回顾维度切换">
      <span class="seg-thumb" aria-hidden="true"></span>
      <button type="button" class="stats-seg-btn ${state.statsTab === 'data' ? 'active' : ''}" data-stats-tab="data" role="tab" aria-selected="${state.statsTab === 'data'}">数据统计</button>
      <button type="button" class="stats-seg-btn ${state.statsTab === 'skills' ? 'active' : ''}" data-stats-tab="skills" role="tab" aria-selected="${state.statsTab === 'skills'}">成长技能树</button>
      <button type="button" class="stats-seg-btn ${state.statsTab === 'projects' ? 'active' : ''}" data-stats-tab="projects" role="tab" aria-selected="${state.statsTab === 'projects'}">项目集</button>
    </div>

    <!-- Tab A: Quantitative Data Statistics -->
    <div id="stats-panel-data" class="stats-panel ${state.statsTab === 'data' ? '' : 'hidden'}">
      <section class="surface-card chart-card">
        <div class="chart-head">
          <h3 class="chart-title">专注领域分布</h3>
          <span class="section-meta">${cats.length} 个维度 · 轻点查看</span>
        </div>
        <div id="donut-section-slot">${renderDonutSectionHtml(state.selectedDonutCat)}</div>
      </section>

      <section class="surface-card chart-card">
        <div class="chart-head">
          <h3 class="chart-title">每日投入节奏</h3>
          <span class="chart-hint-pill" id="line-selected-pill">${formatLineMeta(latestLineDay)}</span>
        </div>
        <div id="line-chart-slot">${chronoDays.length ? renderLineChartHtml(latestLineDay.date) : ''}</div>
      </section>

      <section class="surface-card chart-card">
        <div class="chart-head">
          <h3 class="chart-title">AI 搭档出勤</h3>
          <span class="section-meta">按事项统计</span>
        </div>
        <div class="model-split-bar">
          ${modelBarHtml}
        </div>
        <div class="model-legend-row">
          ${modelLegendHtml}
        </div>
      </section>
    </div>

    <!-- Tab B: 4-Branch Skill Tree -->
    <div id="stats-panel-skills" class="stats-panel ${state.statsTab === 'skills' ? '' : 'hidden'}">
      <section class="surface-card chart-card skill-tree-card">
        <div class="chart-head">
          <h3 class="chart-title">成长技能树</h3>
          <span class="chart-hint-pill">Lv.${skillTree.totalLevel || 0} · ${skillTree.unlockedCount || 0}/${skillTree.totalNodes || 16} 已点亮</span>
        </div>
        <div id="skill-tree-stage">${renderSkillTreeColumns(selectedSkillId)}</div>
        <div id="skill-inspector-slot">${renderSkillInspector(selectedSkillId)}</div>
      </section>
    </div>

    <!-- Tab C: Chronological Projects Catalog -->
    <div id="stats-panel-projects" class="stats-panel ${state.statsTab === 'projects' ? '' : 'hidden'}">
      <div class="proj-list-head">
        <span class="section-label">作品与主线</span>
        <span class="section-meta">${projects.length} 个项目 · 按起始时间排序</span>
      </div>
      <div class="proj-list">${projectsListHtml}</div>
    </div>
  `;

  const statsTabIdxMap = { data: 0, skills: 1, projects: 2 };
  const statsSegEl = canvas.querySelector('.stats-seg');
  canvas.querySelectorAll('.stats-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.statsTab || 'data';
      if (state.statsTab === next) return;
      state.statsTab = next;
      haptic(6);
      statsSegEl?.style.setProperty('--seg-idx', String(statsTabIdxMap[next] ?? 0));
      canvas.querySelectorAll('.stats-seg-btn').forEach((b) => {
        const act = b.dataset.statsTab === next;
        b.classList.toggle('active', act);
        b.setAttribute('aria-selected', String(act));
      });
      $('stats-panel-data')?.classList.toggle('hidden', next !== 'data');
      $('stats-panel-skills')?.classList.toggle('hidden', next !== 'skills');
      $('stats-panel-projects')?.classList.toggle('hidden', next !== 'projects');
    });
  });

  canvas.querySelectorAll('.proj-card').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.projIdx);
      const proj = projects[idx];
      if (proj) openProjectModal(proj, projPalette[idx % projPalette.length]);
    });
  });

  const dayLookup = new Map(days.map((d) => [d.date, d]));
  let activeLineDate = latestLineDay.date;
  const bindLineClicks = () => {
    $('line-chart-slot')?.querySelectorAll('[data-line-date]').forEach((el) => {
      el.addEventListener('click', () => {
        const dt = el.dataset.lineDate;
        if (activeLineDate === dt) {
          openDay(dt);
          return;
        }
        activeLineDate = dt;
        $('line-chart-slot').innerHTML = renderLineChartHtml(dt);
        const d = dayLookup.get(dt);
        if (d) {
          $('line-selected-pill').textContent = formatLineMeta(d);
        }
        bindLineClicks();
      });
    });
  };
  bindLineClicks();

  const bindDonutEvents = () => {
    const slot = $('donut-section-slot');
    if (!slot) return;
    slot.querySelectorAll('[data-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        const picked = el.dataset.cat;
        state.selectedDonutCat = picked;
        slot.innerHTML = renderDonutSectionHtml(picked);
        bindDonutEvents();
        openCategoryModal(picked);
      });
    });
  };
  bindDonutEvents();

  const bindSkillTreeEvents = () => {
    $('skill-tree-stage')?.querySelectorAll('.sk-node').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSkillId = btn.dataset.skId;
        $('skill-tree-stage').innerHTML = renderSkillTreeColumns(selectedSkillId);
        $('skill-inspector-slot').innerHTML = renderSkillInspector(selectedSkillId);
        bindSkillTreeEvents();
      });
    });
    $('skill-inspector-slot')?.querySelectorAll('.sk-date-chip').forEach((chip) => {
      chip.addEventListener('click', () => openDay(chip.dataset.skDate));
    });
  };
  bindSkillTreeEvents();
}

/* ===========================
   MOBILE KEYBOARD VIEWPORT SYNC (FLEX SHELL)
   =========================== */
let maxSeenViewportH = window.visualViewport?.height || window.innerHeight;
let kbWasShrunk = false;

function dismissKeyboardMode() {
  state.aiKbSettled = false;
  kbWasShrunk = false;
  document.body.classList.remove('keyboard-open');
  if (document.activeElement?.id === 'ai-chat-input') {
    document.activeElement.blur();
  }
  syncAiViewport();
}

function syncAiViewport() {
  if (state.activeView !== 'ai') return;
  const vv = window.visualViewport;
  const vvH = vv ? vv.height : window.innerHeight;
  const vvTop = vv ? vv.offsetTop : 0;
  const kbOpen = document.body.classList.contains('keyboard-open');

  if (!kbOpen && vvH > maxSeenViewportH) {
    maxSeenViewportH = vvH;
  }

  const shrunk = maxSeenViewportH - vvH;
  if (kbOpen && shrunk >= 80) {
    kbWasShrunk = true;
  } else if (kbOpen && kbWasShrunk && shrunk < 40) {
    // Hardware/soft keyboard was dismissed without firing blur
    dismissKeyboardMode();
    return;
  }

  const topbarH = Math.ceil(document.querySelector('.topbar')?.getBoundingClientRect().height || 54);
  const bottomBarEl = document.querySelector('.bottom-bar');
  const bottomBarH = bottomBarEl ? Math.ceil(bottomBarEl.offsetHeight || 56) : 56;
  const rawBottom = bottomBarEl ? parseFloat(getComputedStyle(bottomBarEl).bottom) : 0;
  const bottomOffset = Number.isFinite(rawBottom) ? rawBottom : 0;
  const bottomGap = kbOpen ? 4 : Math.ceil(bottomBarH + bottomOffset + 2);

  let availH = Math.round(vvH - topbarH - bottomGap);

  // Bulletproof fallback for Android standalone PWAs / WebViews that overlay the keyboard
  // without shrinking visualViewport.height or window.innerHeight at all:
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
  if (kbOpen && isTouch && state.aiKbSettled && shrunk < 80) {
    availH = Math.round(vvH * 0.52 - topbarH);
  }

  availH = Math.max(170, availH);
  document.documentElement.style.setProperty('--ai-top', `${Math.round(vvTop + topbarH)}px`);
  document.documentElement.style.setProperty('--ai-height', `${availH}px`);

  if (kbOpen) {
    scrollChatToBottom(false);
  }
}

function initKeyboardViewportSync() {
  const vv = window.visualViewport;
  if (vv) {
    vv.addEventListener('resize', syncAiViewport);
    vv.addEventListener('scroll', syncAiViewport);
  }
  window.addEventListener('resize', syncAiViewport);
}

/* ===========================
   HIERARCHICAL BACK ROUTER + SCROLL RESTORATION
   =========================== */
let lastExitWarnAt = 0;

function getScrollKey(view = state.activeView, bookYm = state.openBookYm) {
  return view === 'calendar' ? `calendar:${bookYm || 'shelf'}` : view;
}

function saveCurrentScroll() {
  state.scrollPositions[getScrollKey()] = window.scrollY || 0;
}

function restoreViewScroll(view = state.activeView, bookYm = state.openBookYm) {
  const y = state.scrollPositions[getScrollKey(view, bookYm)] || 0;
  requestAnimationFrame(() => {
    window.scrollTo({ top: y, behavior: 'instant' });
  });
}

function armHistoryTrap() {
  try {
    if (history.state?.app === 'my-ai-diary' && history.state?.role === 'active') return;
    history.pushState({ app: 'my-ai-diary', role: 'active' }, '');
  } catch {
    // ignore history errors
  }
}

/**
 * Deterministic native-style hierarchical Back navigation:
 * 1. Open modal -> close modal
 * 2. Editing daily note -> cancel edit
 * 3. Inside a month book in Calendar -> ALWAYS go up to Calendar main page
 * 4. Viewing a day drilled into from another view -> return to that origin view
 * 5. Any non-home top-level tab -> return to Home (手记)
 * 6. Root Home (手记) -> double-swipe within 2.2s to exit
 */
function handleAppBack({ allowExit = false } = {}) {
  // 0. Dismiss active AI chat keyboard first
  if (document.body.classList.contains('keyboard-open')) {
    dismissKeyboardMode();
    return true;
  }

  // 1. Close any open modal dialog (Donut / Archive / Report Picker)
  const openDialog = document.querySelector('dialog[open]');
  if (openDialog) {
    openDialog.classList.remove('open');
    openDialog.close();
    if (openDialog.id === 'cat-drill-dialog' && state.selectedDonutCat) {
      state.selectedDonutCat = null;
      if (state.activeView === 'stats') renderStats();
    }
    return true;
  }

  // 2. Dismiss active note editor cleanly on Today view
  if (state.activeView === 'feed' && $('my-note-input') && state.currentDate) {
    setNoteEditingMode(false);
    const slot = $('my-note-slot');
    if (slot) {
      slot.innerHTML = renderMyNoteBlock(state.currentDate, false);
      bindMyNoteEvents(state.currentDate);
      return true;
    }
  }
  if (state.activeView === 'feed' && document.body.classList.contains('note-editing')) {
    setNoteEditingMode(false);
    if (document.activeElement?.tagName === 'TEXTAREA') document.activeElement.blur();
    return true;
  }

  // 2.5. Settings page (opened from top-right gear) -> return to origin view
  if (state.activeView === 'settings') {
    const origin = state.settingsOrigin;
    state.settingsOrigin = null;
    if (origin?.view === 'calendar') {
      state.openBookYm = origin.bookYm || null;
    }
    switchView(origin?.view || 'feed', { restoreScroll: true });
    return true;
  }

  // 3. Inside an opened Month Book -> ALWAYS go up to Calendar main page
  if (state.activeView === 'calendar' && state.openBookYm) {
    saveCurrentScroll();
    state.openBookYm = null;
    renderBookshelfArea();
    restoreViewScroll('calendar', null);
    return true;
  }

  // 4. Drilled into a day from Calendar / Month Book / Review / AI -> return there
  if (state.activeView === 'feed' && state.returnTarget) {
    const target = state.returnTarget;
    state.returnTarget = null;
    if (target.view === 'calendar') {
      state.openBookYm = target.bookYm || null;
    }
    switchView(target.view, { restoreScroll: true });
    return true;
  }

  // 5. Any non-home top-level tab -> return to Home (手记)
  if (state.activeView !== 'feed') {
    switchView('feed', { restoreScroll: true });
    return true;
  }

  // 6. Root Home -> double-swipe exit guard
  if (!allowExit) return true;
  const now = Date.now();
  if (now - lastExitWarnAt < 2200) {
    return false;
  }
  lastExitWarnAt = now;
  showToast('再滑一次退出应用');
  return true;
}

function initHistoryNavigation() {
  try {
    history.replaceState({ app: 'my-ai-diary', role: 'exit' }, '');
    history.pushState({ app: 'my-ai-diary', role: 'active' }, '');
  } catch {
    // ignore
  }

  window.addEventListener('popstate', () => {
    const handled = handleAppBack({ allowExit: true });
    if (handled) {
      armHistoryTrap();
    } else {
      try {
        history.back();
      } catch {
        // ignore
      }
    }
  });
}

function switchView(
  viewName,
  { restoreScroll = false, skipScrollSave = false, preserveReturn = false, preserveSettingsOrigin = false } = {}
) {
  const prevView = state.activeView;
  if (prevView === 'ai' && viewName !== 'ai') {
    dismissKeyboardMode();
  }
  if (prevView === 'feed' && viewName !== 'feed') {
    setNoteEditingMode(false);
  }
  if (!preserveReturn) {
    state.returnTarget = null;
  }
  if (!preserveSettingsOrigin && viewName !== 'settings') {
    state.settingsOrigin = null;
  }
  if (!skipScrollSave && prevView !== viewName) {
    saveCurrentScroll();
  }
  state.activeView = viewName;
  document.body.classList.toggle('view-ai-active', viewName === 'ai');
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $(`view-${viewName}`)?.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  const navIdxMap = { feed: 0, calendar: 1, ai: 2, stats: 3 };
  if (Object.prototype.hasOwnProperty.call(navIdxMap, viewName)) {
    $('bottom-bar')?.style.setProperty('--nav-idx', String(navIdxMap[viewName]));
  }
  if (viewName === 'calendar') {
    renderBookshelfArea();
  } else if (viewName === 'ai') {
    updateTopbar();
    renderAiHub();
  } else if (viewName === 'stats') {
    if (state.statsThemeDirty && state.index) {
      state.statsThemeDirty = false;
      renderStats();
    }
    updateTopbar();
  } else {
    updateTopbar();
  }
  if (restoreScroll) {
    restoreViewScroll(viewName, state.openBookYm);
  } else if (viewName === 'ai') {
    syncAiViewport();
    if (state.aiChat.length > 0) scrollChatToBottom(true);
  } else {
    window.scrollTo({ top: 0 });
  }
}

let themeFadeTimer = null;

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEYS.THEME, theme);
  const isDark = theme === 'dark';
  $('theme-icon-sun').classList.toggle('hidden', isDark);
  $('theme-icon-moon').classList.toggle('hidden', !isDark);
  $('toggle-dark-mode').checked = isDark;
  $('theme-color-meta').setAttribute('content', isDark ? '#0A0C0F' : '#FFFFFF');
  $('apple-status-bar-meta')?.setAttribute('content', isDark ? 'black-translucent' : 'default');
  if (state.index) {
    if (state.activeView === 'stats') {
      state.statsThemeDirty = false;
      renderStats();
    } else {
      state.statsThemeDirty = true;
    }
  }
}

function toggleThemeSmooth(nextTheme) {
  haptic(8);
  const root = document.documentElement;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) {
    root.classList.add('theme-fading');
    clearTimeout(themeFadeTimer);
    themeFadeTimer = setTimeout(() => {
      root.classList.remove('theme-fading');
    }, 240);
    const themeBtn = $('btn-theme');
    if (themeBtn) {
      themeBtn.classList.remove('theme-spin');
      void themeBtn.offsetWidth;
      themeBtn.classList.add('theme-spin');
    }
  }
  applyTheme(nextTheme);
}

function initEvents() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      // Tapping 日历 tab while inside an opened book returns to Calendar main page
      if (btn.dataset.view === 'calendar' && state.activeView === 'calendar' && state.openBookYm) {
        haptic(7);
        saveCurrentScroll();
        state.openBookYm = null;
        renderBookshelfArea();
        restoreViewScroll('calendar', null);
        return;
      }
      if (btn.dataset.view !== state.activeView) haptic(7);
      switchView(btn.dataset.view);
    });
  });

  $('btn-shelf-back').addEventListener('click', () => {
    handleAppBack({ allowExit: false });
  });

  $('btn-settings')?.addEventListener('click', () => {
    if (state.activeView === 'settings') {
      handleAppBack({ allowExit: false });
      return;
    }
    const labelMap = { feed: '手记', calendar: state.openBookYm ? `${Number(state.openBookYm.slice(5, 7))}月` : '日历', ai: '搭档', stats: '回顾' };
    state.settingsOrigin = {
      view: state.activeView,
      bookYm: state.openBookYm,
      label: labelMap[state.activeView] || '返回',
    };
    switchView('settings', { preserveSettingsOrigin: true });
  });

  $('cal-prev').addEventListener('click', () => {
    state.calMonth--;
    if (state.calMonth < 0) {
      state.calMonth = 11;
      state.calYear--;
    }
    renderTopCalendar();
  });
  $('cal-next').addEventListener('click', () => {
    state.calMonth++;
    if (state.calMonth > 11) {
      state.calMonth = 0;
      state.calYear++;
    }
    renderTopCalendar();
  });

  $('btn-open-archive')?.addEventListener('click', () => {
    openArchiveModal('all');
  });

  $('btn-back-latest').addEventListener('click', () => {
    const latest = state.index?.days?.[0]?.date;
    if (latest) openDay(latest, { clearReturn: true });
  });

  const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
  applyTheme(savedTheme);
  $('btn-theme').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    toggleThemeSmooth(cur === 'dark' ? 'light' : 'dark');
  });
  $('toggle-dark-mode').addEventListener('change', (e) => {
    toggleThemeSmooth(e.target.checked ? 'dark' : 'light');
  });

  $('btn-refresh').addEventListener('click', async () => {
    if (state.currentDate) state.dayCache.delete(state.currentDate);
    await loadIndex({ forceRemote: true });
    if (state.currentDate) await renderTodayView({ forceRemote: true });
  });

  const cfg = getGithubConfig();
  $('input-repo').value = cfg.repo || 'yexiuy/my-ai-diary';
  $('input-branch').value = cfg.branch || 'main';
  $('input-token').value = cfg.token || '';

  $('github-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    saveGithubConfig({
      repo: $('input-repo').value.trim() || 'yexiuy/my-ai-diary',
      branch: $('input-branch').value.trim() || 'main',
      token: $('input-token').value.trim(),
    });
    state.dayCache.clear();
    $('form-feedback').textContent = '正在同步…';
    await loadIndex({ forceRemote: true });
    $('form-feedback').textContent =
      state.mode === 'github'
        ? '已连接 GitHub 私有仓库并同步完成。'
        : state.mode === 'local'
          ? '当前处于本地预览模式。'
          : '同步失败，请检查仓库名和只读 Token。';
  });

  const clearCacheBtn = $('btn-clear-cache');
  if (clearCacheBtn) {
    let cacheArmTimer = null;
    clearCacheBtn.addEventListener('click', async () => {
      if (clearCacheBtn.dataset.armed !== '1') {
        clearCacheBtn.dataset.armed = '1';
        clearCacheBtn.textContent = '再点一次确认清除（保留补记与配置）';
        clearTimeout(cacheArmTimer);
        cacheArmTimer = setTimeout(() => {
          clearCacheBtn.dataset.armed = '0';
          clearCacheBtn.textContent = '清除本地缓存';
        }, 3500);
        return;
      }
      clearTimeout(cacheArmTimer);
      clearCacheBtn.dataset.armed = '0';
      clearCacheBtn.textContent = '清除本地缓存';
      Object.keys(localStorage).forEach((k) => {
        if (k === STORAGE_KEYS.INDEX || k.startsWith(STORAGE_KEYS.DAY_PREFIX)) {
          localStorage.removeItem(k);
        }
      });
      state.dayCache.clear();
      await diaryDb.clear();
      await clearPhotoCache();
      showToast('已清除本地日记与照片缓存');
    });
  }

  // AI BYOK Settings
  const syncAiFormUI = (aiCfg) => {
    $('input-ai-baseurl').value = aiCfg.baseUrl || '';
    $('input-ai-key').value = aiCfg.apiKey || '';
    $('input-ai-model').value = aiCfg.model || '';
    const presetMeta = AI_PRESETS[aiCfg.preset] || AI_PRESETS.custom;
    $('input-ai-key').placeholder = presetMeta.keyPlaceholder || 'sk-...';
    document.querySelectorAll('#ai-preset-chips .preset-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === aiCfg.preset);
    });
  };

  let draftAiCfg = getAiConfig();
  syncAiFormUI(draftAiCfg);

  document.querySelectorAll('#ai-preset-chips .preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pKey = btn.dataset.preset;
      const preset = AI_PRESETS[pKey];
      if (!preset) return;
      draftAiCfg = {
        ...draftAiCfg,
        preset: pKey,
        provider: preset.provider,
        baseUrl: preset.baseUrl || draftAiCfg.baseUrl,
        model: preset.model || draftAiCfg.model,
      };
      if (pKey === 'custom' && preset.baseUrl === '') {
        draftAiCfg.baseUrl = '';
      }
      syncAiFormUI(draftAiCfg);
    });
  });

  const readAiFormValues = () => {
    const preset = AI_PRESETS[draftAiCfg.preset] || AI_PRESETS.custom;
    return {
      preset: draftAiCfg.preset,
      provider: preset.provider,
      baseUrl: $('input-ai-baseurl').value.trim(),
      apiKey: $('input-ai-key').value.trim(),
      model: $('input-ai-model').value.trim(),
    };
  };

  $('ai-config-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = readAiFormValues();
    saveAiConfig(next);
    draftAiCfg = next;
    $('ai-form-feedback').textContent = isAiConfigured(next)
      ? `已保存（${next.model}），现在可以去「搭档」页或手记补记里使用啦！`
      : '已保存，但请补全 API Key 和模型名。';
    updateTopbar();
    renderAiHub();
    showToast('AI 配置已保存');
  });

  $('btn-ai-test')?.addEventListener('click', async () => {
    const next = readAiFormValues();
    saveAiConfig(next);
    draftAiCfg = next;
    $('ai-form-feedback').textContent = '正在测试连接…';
    try {
      const reply = await testAiConnection(next);
      $('ai-form-feedback').textContent = `连接成功 · 模型回复：「${reply}」`;
      updateTopbar();
      renderAiHub();
      showToast('AI 接口连接成功');
    } catch (err) {
      $('ai-form-feedback').textContent = `连接失败：${err.message}`;
    }
  });

  // Dedicated GitHub Photo Repo Settings
  const initPhotoCfg = getPhotoRepoConfig();
  if ($('input-photo-repo')) $('input-photo-repo').value = initPhotoCfg.repo || '';
  if ($('input-photo-branch')) $('input-photo-branch').value = initPhotoCfg.branch || 'main';
  if ($('input-photo-token')) $('input-photo-token').value = initPhotoCfg.token || '';

  const readPhotoRepoForm = () => ({
    repo: ($('input-photo-repo')?.value || '').trim(),
    branch: ($('input-photo-branch')?.value || 'main').trim() || 'main',
    token: ($('input-photo-token')?.value || '').trim(),
  });

  $('photo-repo-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = readPhotoRepoForm();
    savePhotoRepoConfig(next);
    const fbTok = getGithubConfig().token || '';
    $('photo-repo-feedback').textContent = isPhotoRepoConfigured(next, fbTok)
      ? `已保存（${next.repo}），现在可以在任意手记或生活随笔里直接配图啦。`
      : '已保存，但请补全照片仓库名（如 yexiuy/my-ai-photos）及 Token。';
    showToast('照片库配置已保存');
  });

  $('btn-photo-repo-test')?.addEventListener('click', async () => {
    const next = readPhotoRepoForm();
    savePhotoRepoConfig(next);
    $('photo-repo-feedback').textContent = '正在测试照片库上传权限…';
    try {
      const repoName = await testPhotoRepoConnection(next, getGithubConfig().token || '');
      $('photo-repo-feedback').textContent = `连接成功 · ${repoName} 可正常读写照片。`;
      showToast('照片库连接成功');
    } catch (err) {
      $('photo-repo-feedback').textContent = `连接失败：${err.message}`;
    }
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

initEvents();
initTodaySwipeGesture();
initKeyboardViewportSync();
initHistoryNavigation();
loadIndex();
