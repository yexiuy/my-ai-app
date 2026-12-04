/**
 * AI Companion Engine (BYOK — Bring Your Own API Key)
 * Pure client-side: API key stays in localStorage, requests go directly to user's chosen endpoint.
 *
 * Two-Tier Memory Architecture:
 *   Tier 1: Full compact timeline of all recorded days from data/index.json (~13K tokens for 115 days).
 *   Tier 2: Local relevance recall fetches full daily JSON (outcomes, pitfalls, userQuote, tokens, myNote)
 *           for the top 4-6 dates matching the user's question or target month.
 */

export const AI_STORAGE = {
  CONFIG: 'my_ai_diary_ai_config_v1',
  CHAT: 'my_ai_diary_ai_chat_v1',
  REPORTS: 'my_ai_diary_ai_reports_v1',
  REPLY_PREFIX: 'my_ai_diary_reply_v1_',
};

export const AI_PRESETS = {
  gemini: {
    label: 'Gemini 官方',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.5-flash',
    keyPlaceholder: 'AIza...',
  },
  deepseek: {
    label: 'DeepSeek',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyPlaceholder: 'sk-...',
  },
  openai: {
    label: 'OpenAI',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyPlaceholder: 'sk-...',
  },
  openrouter: {
    label: 'OpenRouter',
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
    keyPlaceholder: 'sk-or-...',
  },
  custom: {
    label: '自定义中转',
    provider: 'openai',
    baseUrl: '',
    model: 'gpt-4o-mini',
    keyPlaceholder: 'sk-...',
  },
};

export function getAiConfig() {
  const defaults = {
    preset: 'gemini',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: '',
    model: 'gemini-2.5-flash',
  };
  try {
    const raw = localStorage.getItem(AI_STORAGE.CONFIG);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveAiConfig(cfg) {
  localStorage.setItem(AI_STORAGE.CONFIG, JSON.stringify(cfg));
}

export function isAiConfigured(cfg = getAiConfig()) {
  if (!cfg.apiKey?.trim() || !cfg.model?.trim()) return false;
  if (cfg.provider === 'openai' && !cfg.baseUrl?.trim()) return false;
  return true;
}

export function getSavedChat() {
  try {
    const arr = JSON.parse(localStorage.getItem(AI_STORAGE.CHAT) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveChat(messages) {
  localStorage.setItem(AI_STORAGE.CHAT, JSON.stringify(messages.slice(-200)));
}

export function getSavedReports() {
  try {
    const obj = JSON.parse(localStorage.getItem(AI_STORAGE.REPORTS) || '{}');
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

export function saveReport(key, reportObj) {
  const all = getSavedReports();
  all[key] = { ...reportObj, updatedAt: new Date().toISOString() };
  localStorage.setItem(AI_STORAGE.REPORTS, JSON.stringify(all));
}

export function getNoteReply(dateStr) {
  return localStorage.getItem(AI_STORAGE.REPLY_PREFIX + dateStr) || '';
}

export function saveNoteReply(dateStr, text) {
  const clean = String(text || '').trim();
  if (clean) localStorage.setItem(AI_STORAGE.REPLY_PREFIX + dateStr, clean);
  else localStorage.removeItem(AI_STORAGE.REPLY_PREFIX + dateStr);
}

/* ===========================
   TWO-TIER MEMORY ENGINE
   =========================== */

function formatCompactTok(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}K`;
  return num ? String(num) : '';
}

function buildCompactDayLine(d) {
  const evs = (d.eventTitles || []).join('；');
  const tags = (d.tags || []).slice(0, 3).join(',');
  const tok = formatCompactTok(d.stats?.totalTokens);
  const meta = [d.mood?.label || '', tok].filter(Boolean).join('/');
  return `${d.date}(${d.weekday || ''}) ${d.title}${meta ? ` [${meta}]` : ''} | 事项:${evs}${tags ? ` | 标签:${tags}` : ''}${d.highlight ? ` | 高光:${d.highlight}` : ''}`;
}

function formatFullDayDetail(entry, userNote = '') {
  const lines = [];
  const st = entry.stats || {};
  lines.push(
    `### ${entry.date} (${entry.weekday || ''}) · ${entry.title} | 心情:${entry.mood?.label || ''} | 活跃:${entry.activeWindow || ''} | 高峰:${entry.peakHour || ''} | 对话:${st.userMessages || 0}次 | Token:${formatCompactTok(st.totalTokens) || '0'}`
  );
  if (entry.journal) lines.push(`小记：${entry.journal}`);
  if (entry.userQuote) lines.push(`用户原话：${entry.userQuote}`);
  for (const ev of entry.events || []) {
    const models = (ev.models || []).join('/');
    const tok = formatCompactTok(ev.tokens?.total);
    lines.push(
      `- [${ev.category || ''}][${models}${tok ? `·${tok}` : ''}] ${ev.title}（${ev.status || '已完成'}）：${ev.summary || ''}`
    );
    if (ev.outcomes?.length) lines.push(`  成果：${ev.outcomes.join('；')}`);
    if (ev.pitfalls?.length) lines.push(`  踩坑：${ev.pitfalls.join('；')}`);
  }
  if (userNote) lines.push(`用户手写补记：${userNote}`);
  return lines.join('\n');
}

function extractQueryTerms(query) {
  const q = String(query || '').trim();
  const terms = new Set();
  // English / alphanumeric words (len >= 2)
  for (const m of q.matchAll(/[A-Za-z0-9_.-]{2,}/g)) {
    terms.add(m[0].toLowerCase());
  }
  // Chinese segments -> 2-char and 3-char n-grams (skip pure stopwords)
  const stop = new Set([
    '什么', '怎么', '哪些', '一下', '这个', '那个', '我们', '之前', '时候', '可以',
    '帮我', '看看', '知道', '总结', '分析', '一下', '有没有', '多少', '为什么', '哪里',
    '自己', '过去', '今天', '最近', '关于', '里面', '一个', '几个', '做了', '搞过',
  ]);
  for (const m of q.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
    const seg = m[0];
    if (seg.length <= 4 && !stop.has(seg)) terms.add(seg);
    for (let i = 0; i <= seg.length - 2; i++) {
      const bi = seg.slice(i, i + 2);
      if (!stop.has(bi)) terms.add(bi);
    }
  }
  return Array.from(terms);
}

/**
 * Find top-K most relevant dates in index.days for Tier-2 deep JSON loading.
 */
export function selectRelevantDates(query, days, { limit = 5, currentDate = null } = {}) {
  const q = String(query || '');
  const scored = new Map();
  const addScore = (date, pts) => scored.set(date, (scored.get(date) || 0) + pts);

  // 1. Exact date mentions: YYYY-MM-DD or M月D日 / M月
  for (const m of q.matchAll(/(\d{4})-(\d{1,2})-(\d{1,2})/g)) {
    const dt = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if (days.some((d) => d.date === dt)) addScore(dt, 40);
  }
  for (const m of q.matchAll(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g)) {
    const suffix = `-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    for (const d of days) if (d.date.endsWith(suffix)) addScore(d.date, 36);
  }
  for (const m of q.matchAll(/(\d{1,2})\s*月(?![0-9])/g)) {
    const mm = `-${m[1].padStart(2, '0')}-`;
    for (const d of days) if (d.date.includes(mm)) addScore(d.date, 6);
  }
  if (/最近|这几天|这周|近期|最新/.test(q)) {
    for (const d of days.slice(0, 4)) addScore(d.date, 10);
  }
  if (/最早|第一天|刚开始|初遇/.test(q)) {
    for (const d of days.slice(-3)) addScore(d.date, 12);
  }

  // 2. Keyword matching across title, tags, eventTitles, excerpt, highlight
  const terms = extractQueryTerms(q);
  for (const d of days) {
    const titleStr = (d.title || '').toLowerCase();
    const tagsStr = (d.tags || []).join(' ').toLowerCase();
    const evStr = (d.eventTitles || []).join(' ').toLowerCase();
    const bodyStr = `${d.excerpt || ''} ${d.highlight || ''}`.toLowerCase();

    let s = 0;
    for (const t of terms) {
      if (tagsStr.includes(t)) s += 8;
      if (titleStr.includes(t)) s += 6;
      if (evStr.includes(t)) s += 5;
      if (bodyStr.includes(t)) s += 3;
    }
    if (s > 0) addScore(d.date, s);
  }

  // Subtle boost for currently open date if user asks about "今天/这天"
  if (currentDate && /今天|这天|当天/.test(q)) {
    addScore(currentDate, 20);
  }

  const ranked = Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))
    .slice(0, limit)
    .map(([date]) => date);

  // Fallback: if nothing matched specifically, include latest 3 days for grounded context
  if (!ranked.length) {
    return days.slice(0, Math.min(3, limit)).map((d) => d.date);
  }
  return ranked;
}

/**
 * Build full Two-Tier Memory System Prompt for Chat / Q&A (Feature 1)
 */
export async function buildChatSystemPrompt({ index, query, currentDate, loadDayEntry, getUserNote }) {
  const s = index.summary || {};
  const days = index.days || [];

  // Tier 1: All 115 days compact timeline
  const overviewLines = days.map(buildCompactDayLine).join('\n');

  // Tier 2: Fetch full daily details for top matched days
  const recalledDates = selectRelevantDates(query, days, { limit: 5, currentDate });
  const detailBlocks = [];
  for (const dt of recalledDates) {
    try {
      const entry = await loadDayEntry(dt);
      if (entry) detailBlocks.push(formatFullDayDetail(entry, getUserNote(dt)));
    } catch {
      // ignore single day fetch failure
    }
  }

  const cats = (s.categories || []).map((c) => `${c.category}:${c.count}项`).join('、');
  const mods = (s.models || []).map((m) => `${m.model}:${m.count}项`).join('、');

  const systemPrompt = `你是用户的私人「手记 AI 搭档」，熟悉她从 ${s.firstDate || ''} 到 ${s.latestDate || ''} 共 ${s.totalDays || days.length} 天、${s.totalEvents || 0} 件事的真实工作与生活记忆（涵盖跨境电商业务、智能体工程、数据看板、项目开发与日常探索）。

【总览画像】
- 累计记录：${s.totalDays} 天 · ${s.totalEvents} 件事项 · ${s.totalUserMessages} 次对话 · ${formatCompactTok(s.totalTokens)} tokens
- 领域分布：${cats}
- AI 搭档出勤：${mods}

【回答原则】
1. 必须严格基于下方真实记忆回答，绝不编造不存在的事件或数据；记忆里没提到的就坦诚说没查到。
2. 凡是提到具体某天的事情，请务必用方括号标注标准日期，如 [2026-11-24]（App 会自动将其渲染成可点击跳转的日期按钮！）。
3. 语气自然、真诚、清晰、像懂她的默契老搭档，不油腻不说教，重点用简短要点排版方便手机阅读。

【第一层记忆：全量 ${days.length} 天时间轴索引】
${overviewLines}

${detailBlocks.length ? `【第二层记忆：与本次提问最相关的 ${detailBlocks.length} 天完整详情】\n${detailBlocks.join('\n\n')}` : ''}`;

  return { systemPrompt, recalledDates };
}

/**
 * Build specialized prompt for Monthly Letter / Work Review / Growth Insight (Features 2 & 4)
 */
export async function buildSpecialReportPrompt({ mode, scopeYm, index, loadDayEntry, getUserNote }) {
  const s = index.summary || {};
  const allDays = index.days || [];
  const targetDays =
    scopeYm && scopeYm !== 'all'
      ? allDays.filter((d) => d.date.startsWith(scopeYm))
      : allDays;

  const scopeLabel =
    scopeYm && scopeYm !== 'all'
      ? `${scopeYm.slice(0, 4)}年${Number(scopeYm.slice(5, 7))}月（共 ${targetDays.length} 天）`
      : `全部记录（${s.firstDate} 至 ${s.latestDate}，共 ${targetDays.length} 天）`;

  const overviewLines = targetDays.map(buildCompactDayLine).join('\n');

  // For single month (<= 25 days), load full details for top 8 highest-activity days!
  // For full archive, load top 6 milestone/high-activity days spread across months.
  const rankedForDetail = [...targetDays]
    .sort((a, b) => (b.stats?.userMessages || 0) - (a.stats?.userMessages || 0))
    .slice(0, scopeYm && scopeYm !== 'all' ? 8 : 6);

  const detailBlocks = [];
  for (const d of rankedForDetail) {
    try {
      const entry = await loadDayEntry(d.date);
      if (entry) detailBlocks.push(formatFullDayDetail(entry, getUserNote(d.date)));
    } catch {}
  }

  const cats = (s.categories || []).map((c) => `${c.category}:${c.count}项`).join('、');
  const mods = (s.models || []).map((m) => `${m.model}:${m.count}项`).join('、');

  let instruction = '';
  if (mode === 'letter') {
    instruction = `请以「陪伴在她身边的小猫 AI 搭档」的温暖口吻，为她写一封【${scopeLabel} · 月度手记来信】：
- 开头用「亲爱的你：」打招呼，温柔自然、不煽情不鸡汤。
- 盘点这段时间最硬核的 3 个高光时刻、最让人心疼又佩服的熬夜/攻坚瞬间，以及 1-2 个可爱的日常小插曲。
- 引用真实的细节和她说过的话，凡提到具体某天都标注 [YYYY-MM-DD]（方便她一键跳转重温）。
- 结尾送一句发自内心的鼓励和下阶段的温暖期许，控制在 500–750 字，排版清爽适合手机阅读。`;
  } else if (mode === 'work') {
    instruction = `请根据【${scopeLabel}】的真实记录，帮她生成一份可直接用于周报/月报/述职的【职场复盘与成果总结】：
- 使用专业、干练、结果导向的表达，过滤掉纯生活闲聊，聚焦工作交付。
- 按以下结构输出：
  ### 一、核心业务与项目交付（按「跨境业务 / 智能体工程 / 数据看板 / 自动化工具」分组，列举具体成果）
  ### 二、攻克的关键难点与避坑沉淀
  ### 三、效率提升与方法论复盘
  ### 四、下阶段可延续的优化方向
- 关键交付旁标注 [YYYY-MM-DD] 方便核对溯源。字数 600–900 字，可直接一键复制使用。`;
  } else if (mode === 'insight') {
    instruction = `请横向深度分析她的【${scopeLabel}】全量记忆与统计数据，生成一份【成长轨迹与精力洞察报告】：
- 全局数据参考：累计 ${s.totalDays} 天、${s.totalEvents} 件事、${s.totalUserMessages} 次对话、${formatCompactTok(s.totalTokens)} tokens；领域分布（${cats}）；AI 搭档出勤（${mods}）。
- 请从 4 个维度给出真正敏锐、有证据支撑的洞察（每个维度引用具体 [YYYY-MM-DD] 案例）：
  ### 1. 技能树进化曲线（她是怎么一步步从初期任务升级到如今的能力边界的？）
  ### 2. 专注节奏与能量密码（她在什么场景/时段最容易进入心流？什么事情最消耗她？）
  ### 3. AI 协作分工画像（她和 GPT / Claude / Gemini 分别形成了怎样的默契分工？）
  ### 4. 给她的 2 条专属成长建议（真诚具体，不讲空话）`;
  }

  const systemPrompt = `你是用户的私人手记 AI 分析师与默契搭档，严格基于以下真实日记数据创作，绝不虚构任何未发生的事情。

【统计背景】${scopeLabel}
【该范围全部日期索引】
${overviewLines}

${detailBlocks.length ? `【重点日期完整详情】\n${detailBlocks.join('\n\n')}` : ''}`;

  return {
    systemPrompt,
    userPrompt: instruction,
    recalledDates: rankedForDetail.map((d) => d.date),
  };
}

/**
 * Build prompt for Feature 3: Companion Reply inside daily "我的补记"
 */
export async function buildNoteReplyPrompt({ dateStr, userNote, entry, index, loadDayEntry }) {
  const days = index?.days || [];
  const idxPos = days.findIndex((d) => d.date === dateStr);
  const neighbors = idxPos >= 0 ? days.slice(Math.max(0, idxPos - 2), idxPos + 4) : days.slice(0, 5);
  const recentLines = neighbors.map(buildCompactDayLine).join('\n');

  let fullToday = '';
  try {
    const e = entry || (await loadDayEntry(dateStr));
    if (e) fullToday = formatFullDayDetail(e, userNote);
  } catch {}

  const systemPrompt = `你是用户的私人手记小猫搭档。她刚刚在 ${dateStr} 的手记底部写下了一句「我的补记」（随手心情/感悟/备忘）。
请结合她当天真实发生的事情以及前后几天的状态，给她写一段 **3–4 句、100–160 字左右** 的暖心回信：
- 要真正「看见」她今天和最近在忙什么、辛苦在哪，像很懂她的好朋友一样自然接话。
- 不要说教、不要空泛鸡汤、不要罗列提纲，像在手记空白处手写的一段暖心批注。

【当天手记详情】
${fullToday}

【前后几天上下文】
${recentLines}`;

  return {
    systemPrompt,
    userPrompt: `我在 ${dateStr} 的补记里写下了：「${userNote}」。作为懂我的手记搭档，回我一段话吧～`,
  };
}

/* ===========================
   UNIFIED STREAMING API CLIENT
   =========================== */

function normalizeOpenAiUrl(baseUrl) {
  let u = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!u) throw new Error('请先在设置中填写 API Base URL');
  if (u.endsWith('/chat/completions')) return u;
  return `${u}/chat/completions`;
}

export async function streamAiCompletion({
  cfg = getAiConfig(),
  systemPrompt,
  messages,
  onDelta,
  signal,
  maxTokens = 2048,
}) {
  if (!isAiConfigured(cfg)) {
    throw new Error('请先在「设置」中填入 API Key 与模型名');
  }

  if (cfg.provider === 'gemini') {
    return streamGemini({ cfg, systemPrompt, messages, onDelta, signal, maxTokens });
  }
  return streamOpenAiCompat({ cfg, systemPrompt, messages, onDelta, signal, maxTokens });
}

async function streamOpenAiCompat({ cfg, systemPrompt, messages, onDelta, signal, maxTokens }) {
  const url = normalizeOpenAiUrl(cfg.baseUrl);
  const payloadMessages = [
    ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: cfg.model.trim(),
        messages: payloadMessages,
        stream: true,
        temperature: 0.7,
        max_tokens: maxTokens,
      }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error(`网络请求失败（可能是跨域 CORS 限制或网络未通）：${err.message}`);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`接口返回 ${res.status}：${errBody.slice(0, 160)}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream') && !res.body) {
    const data = await res.json();
    const txt = data?.choices?.[0]?.message?.content || '';
    if (txt && onDelta) onDelta(txt, txt);
    return txt;
  }

  // Handle non-SSE JSON fallback even when stream:true was requested
  if (contentType.includes('application/json')) {
    const data = await res.json();
    const txt = data?.choices?.[0]?.message?.content || '';
    if (txt && onDelta) onDelta(txt, txt);
    return txt;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const json = JSON.parse(dataStr);
        const delta = json?.choices?.[0]?.delta?.content || '';
        if (delta) {
          fullText += delta;
          if (onDelta) onDelta(delta, fullText);
        }
      } catch {
        // ignore partial chunk
      }
    }
  }
  return fullText;
}

async function streamGemini({ cfg, systemPrompt, messages, onDelta, signal, maxTokens }) {
  const base = (cfg.baseUrl || 'https://generativelanguage.googleapis.com').trim().replace(/\/+$/, '');
  const model = cfg.model.trim().replace(/^models\//, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey.trim())}`;

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const body = {
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: maxTokens,
    },
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error(`无法连接 Gemini 接口（请检查网络/代理）：${err.message}`);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Gemini 返回 ${res.status}：${errBody.slice(0, 160)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr) continue;
      try {
        const json = JSON.parse(dataStr);
        const parts = json?.candidates?.[0]?.content?.parts || [];
        const delta = parts.map((p) => p.text || '').join('');
        if (delta) {
          fullText += delta;
          if (onDelta) onDelta(delta, fullText);
        }
      } catch {}
    }
  }
  return fullText;
}

export async function testAiConnection(cfg) {
  const reply = await streamAiCompletion({
    cfg,
    systemPrompt: '只回复两个字：连上了',
    messages: [{ role: 'user', content: '测试连接' }],
    maxTokens: 20,
  });
  return reply.trim() || '已连通';
}

/* ===========================
   MARKDOWN + DATE PILL RENDERER
   =========================== */

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtShort(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}月${Number(d)}日`;
}

export function renderAiMarkdown(md, validDatesSet = null) {
  const raw = String(md || '');
  const lines = raw.split(/\r?\n/);
  const html = [];
  let inList = false;

  const formatInline = (text) => {
    let out = esc(text);
    // Bold
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Inline code
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Clickable date pills: [2026-11-24] or standalone 2026-11-24 (no emoji decoration)
    out = out.replace(/\[?(\d{4}-\d{2}-\d{2})\]?/g, (match, dt) => {
      if (validDatesSet && !validDatesSet.has(dt)) return match;
      return `<button type="button" class="ai-date-chip" data-jump-date="${dt}">${fmtShort(dt)} ›</button>`;
    });
    return out;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h4 class="ai-md-h">${formatInline(hMatch[2])}</h4>`);
      continue;
    }

    const bqMatch = trimmed.match(/^>\s*(.+)$/);
    if (bqMatch) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<blockquote class="ai-md-quote">${formatInline(bqMatch[1])}</blockquote>`);
      continue;
    }

    const liMatch = trimmed.match(/^[-*•]\s+(.+)$/) || trimmed.match(/^\d+\.\s+(.+)$/);
    if (liMatch) {
      if (!inList) {
        html.push('<ul class="ai-md-list">');
        inList = true;
      }
      html.push(`<li>${formatInline(liMatch[1])}</li>`);
      continue;
    }

    if (inList) {
      html.push('</ul>');
      inList = false;
    }
    html.push(`<p class="ai-md-p">${formatInline(trimmed)}</p>`);
  }

  if (inList) html.push('</ul>');
  return html.join('');
}
