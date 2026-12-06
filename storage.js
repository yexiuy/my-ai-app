/**
 * Pure Client-Side S3-Compatible Photo Storage Engine (Zero Backend, Zero Deps)
 * Uses native Web Crypto API (HMAC-SHA256 / AWS Signature V4 Query-String Presigning)
 * Supports: Backblaze B2 (10GB free, no card), Qiniu Kodo (10GB free CN), Cloudflare R2 (10GB free),
 *           Tencent COS, and any S3-compatible bucket.
 *
 * Private-by-default: even without a public domain, photos render securely via short-lived
 * client-side SigV4 Presigned GET URLs!
 */

export const STORAGE_CFG_KEY = 'my_ai_diary_photo_s3_v1';

export const S3_PRESETS = {
  b2: {
    label: 'Backblaze B2（免绑卡10G）',
    endpoint: 'https://s3.us-west-004.backblazeb2.com',
    region: 'us-west-004',
    pathStyle: true,
    hint: '注册 Backblaze B2 → 创建 Private Bucket → App Keys 生成密钥 → Bucket Settings 里开启 CORS（允许本域名 PUT/GET/DELETE）。免绑卡永久 10 GB 免费。',
  },
  qiniu: {
    label: '七牛云（国内10G）',
    endpoint: 'https://s3.cn-east-1.qiniucs.com',
    region: 'cn-east-1',
    pathStyle: true,
    hint: '七牛云实名免费 10 GB：新建私有空间 → 记下区域对应的 S3 Endpoint（华东 cn-east-1 / 华南 cn-south-1 / 华北 cn-north-1）→ 空间设置里开启跨域 CORS → 填入 AK/SK。留空公开域名即可免买域名私密看图！',
  },
  r2: {
    label: 'Cloudflare R2（10G免流量）',
    endpoint: 'https://<你的AccountID>.r2.cloudflarestorage.com',
    region: 'auto',
    pathStyle: true,
    hint: 'Cloudflare 侧栏 R2 → 新建 Bucket → 管理 R2 API 令牌创建读写 Key → 在 Bucket 的 Settings 里粘贴 CORS 规则。永久免费 10 GB 且不限下载流量。',
  },
  cos: {
    label: '腾讯云 COS',
    endpoint: 'https://cos.ap-guangzhou.myqcloud.com',
    region: 'ap-guangzhou',
    pathStyle: false,
    hint: '腾讯云 COS 创建私有存储桶 → 安全管理开启跨域 CORS → 访问管理获取 SecretId / SecretKey，Bucket 填「桶名-APPID」。',
  },
  custom: {
    label: '自定义 S3',
    endpoint: '',
    region: 'us-east-1',
    pathStyle: true,
    hint: '支持任意兼容 AWS S3 Signature V4 的对象存储服务（MinIO / 阿里云 / AWS S3 等）。',
  },
};

export function getPhotoStorageConfig() {
  const defaults = {
    preset: 'b2',
    endpoint: S3_PRESETS.b2.endpoint,
    region: S3_PRESETS.b2.region,
    bucket: '',
    accessKey: '',
    secretKey: '',
    publicUrl: '',
    pathStyle: true,
  };
  try {
    const raw = localStorage.getItem(STORAGE_CFG_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function savePhotoStorageConfig(cfg) {
  localStorage.setItem(STORAGE_CFG_KEY, JSON.stringify(cfg));
}

export function isPhotoStorageConfigured(cfg = getPhotoStorageConfig()) {
  return Boolean(
    cfg.endpoint?.trim() &&
      !cfg.endpoint.includes('<') &&
      cfg.bucket?.trim() &&
      cfg.accessKey?.trim() &&
      cfg.secretKey?.trim()
  );
}

/* ===========================
   AWS SIGNATURE V4 (WEB CRYPTO)
   =========================== */

const enc = new TextEncoder();

function toHex(buf) {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(str) {
  const hash = await crypto.subtle.digest('SHA-256', enc.encode(str));
  return toHex(hash);
}

async function hmacSha256(keyData, msg) {
  const rawKey = typeof keyData === 'string' ? enc.encode(keyData) : keyData;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, enc.encode(msg));
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildObjectTarget(cfg, objectKey) {
  const cleanEndpoint = String(cfg.endpoint || '').trim().replace(/\/+$/, '');
  const cleanBucket = String(cfg.bucket || '').trim();
  const cleanKey = String(objectKey || '').replace(/^\/+/, '');
  const parsed = new URL(cleanEndpoint);

  const encodedKeyPath = cleanKey
    .split('/')
    .map((seg) => encodeRfc3986(seg))
    .join('/');

  const usePathStyle = cfg.pathStyle !== false && cfg.preset !== 'cos';
  let host;
  let canonicalUri;
  let baseUrl;

  if (usePathStyle) {
    host = parsed.host;
    canonicalUri = `/${encodeRfc3986(cleanBucket)}/${encodedKeyPath}`;
    baseUrl = `${parsed.protocol}//${host}${canonicalUri}`;
  } else {
    host = parsed.host.startsWith(`${cleanBucket}.`) ? parsed.host : `${cleanBucket}.${parsed.host}`;
    canonicalUri = `/${encodedKeyPath}`;
    baseUrl = `${parsed.protocol}//${host}${canonicalUri}`;
  }

  return { host, canonicalUri, baseUrl };
}

/**
 * Create an AWS Signature V4 Query-String Presigned URL (works for GET / PUT / DELETE).
 */
export async function presignS3Url({ method = 'GET', key, expires = 3600, cfg = getPhotoStorageConfig() }) {
  if (!isPhotoStorageConfigured(cfg)) {
    throw new Error('请先在「设置 → 云相册存储」中完成图床配置');
  }

  const region = (cfg.region || 'auto').trim();
  const service = 's3';
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const { host, canonicalUri, baseUrl } = buildObjectTarget(cfg, key);

  const queryParams = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKey.trim()}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
  ].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256(`AWS4${cfg.secretKey.trim()}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  return `${baseUrl}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

/* ===========================
   IMAGE COMPRESSION + UPLOAD / DISPLAY / DELETE
   =========================== */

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
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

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

// In-memory cache of resolved photo URLs (valid for 50 minutes)
const resolvedUrlCache = new Map();

export async function resolvePhotoUrl(photoItem, cfg = getPhotoStorageConfig()) {
  if (!photoItem) return '';
  if (typeof photoItem === 'string') return photoItem;
  if (photoItem.url && !photoItem.key) return photoItem.url;
  const key = photoItem.key;
  if (!key) return '';

  const pubBase = String(cfg.publicUrl || '').trim().replace(/\/+$/, '');
  if (pubBase) {
    return `${pubBase}/${key.replace(/^\/+/, '')}`;
  }

  const cached = resolvedUrlCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  if (!isPhotoStorageConfigured(cfg)) return '';
  const signed = await presignS3Url({ method: 'GET', key, expires: 3600, cfg });
  resolvedUrlCache.set(key, { url: signed, expiresAt: Date.now() + 50 * 60 * 1000 });
  return signed;
}

export async function uploadDiaryPhoto(dateStr, file, cfg = getPhotoStorageConfig()) {
  if (!isPhotoStorageConfigured(cfg)) {
    throw new Error('请先在「设置 → 云相册存储」中填好图床信息');
  }

  const compressed = await compressPhotoToWebP(file);
  const rand = Math.random().toString(36).slice(2, 8);
  const ym = String(dateStr || '2026-12-01').slice(0, 7);
  const key = `diary-photos/${ym}/${dateStr}_${Date.now()}_${rand}.${compressed.ext}`;

  const putUrl = await presignS3Url({ method: 'PUT', key, expires: 300, cfg });
  let res;
  try {
    res = await fetch(putUrl, {
      method: 'PUT',
      headers: { 'Content-Type': compressed.mime },
      body: compressed.blob,
    });
  } catch (err) {
    throw new Error(`上传失败（请检查存储桶 CORS 跨域设置或网络）：${err.message}`);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`图床返回 ${res.status}：${errText.slice(0, 120)}`);
  }

  const photoObj = {
    key,
    w: compressed.width,
    h: compressed.height,
    sizeKb: compressed.sizeKb,
    uploadedAt: new Date().toISOString(),
  };

  // Pre-warm local URL cache immediately with a blob URL for 0ms instant preview!
  const localBlobUrl = URL.createObjectURL(compressed.blob);
  resolvedUrlCache.set(key, { url: localBlobUrl, expiresAt: Date.now() + 50 * 60 * 1000 });
  return photoObj;
}

export async function deleteDiaryPhoto(key, cfg = getPhotoStorageConfig()) {
  if (!key || !isPhotoStorageConfigured(cfg)) return;
  try {
    const delUrl = await presignS3Url({ method: 'DELETE', key, expires: 120, cfg });
    await fetch(delUrl, { method: 'DELETE' });
    resolvedUrlCache.delete(key);
  } catch {
    // Best-effort remote cleanup
  }
}

export async function testPhotoStorageConnection(cfg) {
  if (!isPhotoStorageConfigured(cfg)) {
    throw new Error('请先补全 Endpoint、Bucket、Access Key 和 Secret Key');
  }
  const probeKey = `diary-photos/_probe_${Date.now()}.txt`;
  const putUrl = await presignS3Url({ method: 'PUT', key: probeKey, expires: 120, cfg });
  let putRes;
  try {
    putRes = await fetch(putUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: 'ok',
    });
  } catch (err) {
    throw new Error(`无法连接或被 CORS 跨域拦截（请在云存储桶中允许本域名 PUT/GET/DELETE）：${err.message}`);
  }
  if (!putRes.ok) {
    const txt = await putRes.text().catch(() => '');
    throw new Error(`上传测试返回 ${putRes.status}：${txt.slice(0, 140)}`);
  }
  // Clean up test probe silently
  await deleteDiaryPhoto(probeKey, cfg);
  return true;
}
