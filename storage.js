/**
 * Dedicated Private GitHub Photo Repository + IndexedDB LRU Cache (Zero Backend, Zero Deps)
 * - Compresses mobile photos client-side to ~100KB WebP (1280px max side)
 * - Uploads directly to a separate private GitHub repo (e.g. yexiuy/my-ai-photos)
 *   so the text diary repo stays tiny and fast forever
 * - Caches fetched/uploaded photo Blobs in IndexedDB (auto-capped at 150 most recently viewed photos)
 *   for 0ms offline-capable instant rendering on revisit
 */

export const PHOTO_REPO_CFG_KEY = 'my_ai_diary_photo_repo_v1';

const PHOTO_IDB_NAME = 'my-ai-diary-photos-idb';
const PHOTO_IDB_STORE = 'blobs';
const MAX_CACHED_PHOTOS = 150;

let photoIdbPromise = null;
const objectUrlCache = new Map();

export function getPhotoRepoConfig() {
  const defaults = {
    repo: '',
    branch: 'main',
    token: '',
  };
  try {
    const raw = localStorage.getItem(PHOTO_REPO_CFG_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function savePhotoRepoConfig(cfg) {
  localStorage.setItem(PHOTO_REPO_CFG_KEY, JSON.stringify(cfg));
}

function resolveEffectiveRepoCfg(cfg = getPhotoRepoConfig(), fallbackToken = '') {
  const cleanRepo = String(cfg.repo || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\.git$/, '')
    .replace(/^\/+|\/+$/g, '');
  const branch = String(cfg.branch || 'main').trim() || 'main';
  const token = String(cfg.token || fallbackToken || '').trim();
  return { cleanRepo, branch, token };
}

export function isPhotoRepoConfigured(cfg = getPhotoRepoConfig(), fallbackToken = '') {
  const { cleanRepo, token } = resolveEffectiveRepoCfg(cfg, fallbackToken);
  return Boolean(cleanRepo && cleanRepo.includes('/') && token);
}

/* ===========================
   INDEXEDDB LRU PHOTO CACHE (MAX 150 BLOBS)
   =========================== */

function openPhotoDb() {
  if (photoIdbPromise) return photoIdbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  photoIdbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(PHOTO_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PHOTO_IDB_STORE)) {
          db.createObjectStore(PHOTO_IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return photoIdbPromise;
}

async function getCachedBlob(key) {
  const db = await openPhotoDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_IDB_STORE, 'readwrite');
      const store = tx.objectStore(PHOTO_IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result;
        if (rec?.blob) {
          // Touch lastUsed for LRU ordering
          try {
            store.put({ key, blob: rec.blob, lastUsed: Date.now() });
          } catch {}
          resolve(rec.blob);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function pruneOldPhotoCache(db) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_IDB_STORE, 'readwrite');
      const store = tx.objectStore(PHOTO_IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        if (all.length > MAX_CACHED_PHOTOS) {
          all.sort((a, b) => (a.lastUsed || 0) - (b.lastUsed || 0));
          const toDrop = all.slice(0, all.length - MAX_CACHED_PHOTOS);
          for (const item of toDrop) {
            store.delete(item.key);
            const oldUrl = objectUrlCache.get(item.key);
            if (oldUrl) {
              URL.revokeObjectURL(oldUrl);
              objectUrlCache.delete(item.key);
            }
          }
        }
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function putCachedBlob(key, blob) {
  const db = await openPhotoDb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_IDB_STORE, 'readwrite');
      tx.objectStore(PHOTO_IDB_STORE).put({ key, blob, lastUsed: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  await pruneOldPhotoCache(db);
}

async function deleteCachedBlob(key) {
  const oldUrl = objectUrlCache.get(key);
  if (oldUrl) {
    URL.revokeObjectURL(oldUrl);
    objectUrlCache.delete(key);
  }
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_IDB_STORE, 'readwrite');
      tx.objectStore(PHOTO_IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearPhotoCache() {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_IDB_STORE, 'readwrite');
      tx.objectStore(PHOTO_IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* ===========================
   CLIENT-SIDE WEBP COMPRESSION
   =========================== */

async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function compressPhotoToWebP(file, { maxSide = 1280, quality = 0.82 } = {}) {
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片读取失败'));
      el.src = imgUrl;
    });

    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (Math.max(w, h) > maxSide) {
      const scale = maxSide / Math.max(w, h);
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);

    let mime = 'image/webp';
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
    if (!blob || blob.type !== 'image/webp') {
      mime = 'image/jpeg';
      blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.84));
    }
    if (!blob) throw new Error('图片压缩失败');

    return {
      blob,
      mime,
      ext: mime === 'image/webp' ? 'webp' : 'jpg',
      width: w,
      height: h,
      sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

/* ===========================
   GITHUB DEDICATED PHOTO REPO API
   =========================== */

export async function resolvePhotoUrl(photoItem, { cfg = getPhotoRepoConfig(), fallbackToken = '' } = {}) {
  if (!photoItem) return '';
  if (typeof photoItem === 'string') return photoItem;
  const key = photoItem.key;
  if (!key) return '';

  // 1. Instant memory ObjectURL hit
  if (objectUrlCache.has(key)) {
    return objectUrlCache.get(key);
  }

  // 2. Fast IndexedDB local hit (~1-2ms, works offline!)
  const cachedBlob = await getCachedBlob(key);
  if (cachedBlob) {
    const url = URL.createObjectURL(cachedBlob);
    objectUrlCache.set(key, url);
    return url;
  }

  // 3. Fetch raw binary from dedicated private GitHub photo repo
  const { cleanRepo, branch, token } = resolveEffectiveRepoCfg(cfg, fallbackToken);
  if (!cleanRepo || !token) return '';

  const apiUrl = `https://api.github.com/repos/${cleanRepo}/contents/${key}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(apiUrl, {
    headers: {
      Accept: 'application/vnd.github.raw',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) return '';

  const blob = await res.blob();
  await putCachedBlob(key, blob);
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(key, url);
  return url;
}

export async function uploadDiaryPhoto(dateStr, file, { cfg = getPhotoRepoConfig(), fallbackToken = '' } = {}) {
  const { cleanRepo, branch, token } = resolveEffectiveRepoCfg(cfg, fallbackToken);
  if (!cleanRepo || !cleanRepo.includes('/') || !token) {
    throw new Error('请先在「设置 → 独立照片仓库」中填好照片库名（如 yexiuy/my-ai-photos）');
  }

  const compressed = await compressPhotoToWebP(file);
  const rand = Math.random().toString(36).slice(2, 8);
  const ym = String(dateStr || '2026-12-01').slice(0, 7);
  const key = `photos/${ym}/${dateStr}_${Date.now()}_${rand}.${compressed.ext}`;
  const contentB64 = await blobToBase64(compressed.blob);

  const apiUrl = `https://api.github.com/repos/${cleanRepo}/contents/${key}`;
  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      message: `photo: add ${dateStr}`,
      content: contentB64,
      branch,
    }),
  });

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`找不到仓库 ${cleanRepo}，或 Token 未授权该仓库`);
    }
    if (res.status === 403) {
      throw new Error('Token 权限不足，请为照片库开启 Contents 读写权限');
    }
    const errText = await res.text().catch(() => '');
    throw new Error(`上传失败 (${res.status})：${errText.slice(0, 100)}`);
  }

  // Immediately cache locally in IndexedDB + memory for 0ms display!
  await putCachedBlob(key, compressed.blob);
  const url = URL.createObjectURL(compressed.blob);
  objectUrlCache.set(key, url);

  return {
    key,
    w: compressed.width,
    h: compressed.height,
    sizeKb: compressed.sizeKb,
    uploadedAt: new Date().toISOString(),
  };
}

export async function deleteDiaryPhoto(key, { cfg = getPhotoRepoConfig(), fallbackToken = '' } = {}) {
  if (!key) return;
  await deleteCachedBlob(key);

  const { cleanRepo, branch, token } = resolveEffectiveRepoCfg(cfg, fallbackToken);
  if (!cleanRepo || !token) return;

  try {
    const apiUrl = `https://api.github.com/repos/${cleanRepo}/contents/${key}?ref=${encodeURIComponent(branch)}`;
    const metaRes = await fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      cache: 'no-store',
    });
    if (!metaRes.ok) return;
    const meta = await metaRes.json();
    if (!meta?.sha) return;

    await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${key}`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        message: `photo: remove ${key.split('/').pop()}`,
        sha: meta.sha,
        branch,
      }),
    });
  } catch {
    // Best-effort remote cleanup
  }
}

export async function testPhotoRepoConnection(cfg, fallbackToken = '') {
  const { cleanRepo, branch, token } = resolveEffectiveRepoCfg(cfg, fallbackToken);
  if (!cleanRepo || !cleanRepo.includes('/')) {
    throw new Error('请填写完整仓库名，例如 yexiuy/my-ai-photos');
  }
  if (!token) {
    throw new Error('请先在上方填写 GitHub Token，或在这里填写专用 Token');
  }

  const probeKey = `photos/_probe_${Date.now()}.txt`;
  const putRes = await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${probeKey}`, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      message: 'photo: connection test',
      content: btoa('ok'),
      branch,
    }),
  });

  if (!putRes.ok) {
    if (putRes.status === 404) {
      throw new Error(`找不到仓库 ${cleanRepo}，请确认已建好私有库且 Token 已勾选该仓库`);
    }
    if (putRes.status === 403) {
      throw new Error('Token 缺少写入权限，请为照片库开启 Contents: Read and write');
    }
    const txt = await putRes.text().catch(() => '');
    throw new Error(`GitHub 返回 ${putRes.status}：${txt.slice(0, 120)}`);
  }

  const putData = await putRes.json().catch(() => null);
  const sha = putData?.content?.sha;
  if (sha) {
    await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${probeKey}`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        message: 'photo: cleanup test',
        sha,
        branch,
      }),
    }).catch(() => {});
  }
  return cleanRepo;
}
