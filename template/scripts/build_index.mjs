#!/usr/bin/env node
/**
 * 通用脱敏版索引构建脚本（放在你自己的私有数据仓库 scripts/build_index.mjs）
 * 用法：在私有仓库根目录运行 `node scripts/build_index.mjs`
 * 功能：扫描 data/ 下所有 YYYY-MM-DD.json，自动生成：
 *   1. data/index.json（供手记前端读取：总览统计、16 节点技能树、项目集时间线）
 *   2. diary/YYYY-MM-DD.md（方便在 GitHub 或 Obsidian 里直接阅读的 Markdown 备份）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DIARY_MD_DIR = path.join(ROOT, 'diary');

// 改成你自己的 GitHub 用户名与私有仓库名
const REPO_OWNER = 'your-username';
const REPO_NAME = 'your-username/my-ai-diary';

function walkJsonFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsonFiles(full, out);
    } else if (/^\d{4}-\d{2}-\d{2}\.json$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function renderMarkdown(entry) {
  const lines = [];
  lines.push(`# ${entry.date}（${entry.weekday || ''}）· ${entry.title}`);
  lines.push('');
  if (entry.mood?.label) lines.push(`> 状态：${entry.mood.label}`);
  if (entry.activeWindow) lines.push(`> 活跃时段：${entry.activeWindow}`);
  lines.push('');
  if (entry.journal) {
    lines.push(entry.journal);
    lines.push('');
  }
  if (entry.userQuote) {
    lines.push(`> 「${entry.userQuote}」`);
    lines.push('');
  }
  if (Array.isArray(entry.events) && entry.events.length) {
    lines.push('## 今日事项');
    lines.push('');
    for (const ev of entry.events) {
      const statusBadge = ev.status ? ` [${ev.status}]` : '';
      lines.push(`### ${ev.title}${statusBadge}`);
      lines.push('');
      if (ev.category) lines.push(`- **领域**：${ev.category}`);
      if (ev.models?.length) lines.push(`- **AI 搭档**：${ev.models.join(' / ')}`);
      if (ev.summary) lines.push(`- **经过**：${ev.summary}`);
      if (ev.outcomes?.length) {
        lines.push('- **产出与收获**：');
        for (const o of ev.outcomes) lines.push(`  - ${o}`);
      }
      if (ev.pitfalls?.length) {
        lines.push('- **踩坑与复盘**：');
        for (const p of ev.pitfalls) lines.push(`  - ${p}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

/**
 * 16 节点成长技能树配置：
 * - id 对应前端 assets/skills/<id>.webp 图标，保留这 16 个 id 即可直接复用全套 3D 琉璃图标
 * - name / desc / re 可以按你自己的工作流与兴趣领域自由定制
 */
const SKILL_TREE_SPEC = [
  {
    id: 'agent',
    name: '智能体',
    fullName: '智能体与工具链',
    color: '#002CB0',
    nodes: [
      { id: 'env_cli', name: '环境搭建', desc: '驾驭终端 CLI、Python/Node 环境、代理与多模型切换。', re: /环境|CLI|Python|Node|安装|配置|代理|终端/i },
      { id: 'mcp_proto', name: '接口联通', desc: '通过 MCP / Webhook / API 打通外部工具与工作流。', re: /MCP|API|接口|Webhook|OAuth|插件|联通/i },
      { id: 'skill_mem', name: '记忆与技能', desc: '沉淀 Prompt 模板、个人知识库与可复用 Skill。', re: /Skill|技能|Prompt|提示词|记忆|知识库|模板/i },
      { id: 'multi_agent', name: '多模协同', desc: '多模型接力评审、自动化脚本与定时任务闭环。', re: /多模型|自动化|RPA|定时|闭环|工作流|Agent/i },
    ],
  },
  {
    id: 'commerce',
    name: '专业',
    fullName: '专业洞察与调研',
    color: '#1D6BFF',
    nodes: [
      { id: 'asin_research', name: '深度调研', desc: '系统拆解产品卖点、行业资料与细分需求画像。', re: /调研|画像|分析|拆解|需求|选品|研究/i },
      { id: 'wipo_brand', name: '体系搭建', desc: '建立结构化框架、竞品矩阵与长期知识资产。', re: /矩阵|竞品|体系|架构|品牌|方案|框架/i },
      { id: 'tiktok_trend', name: '趋势洞察', desc: '追踪市场风向、关键词热度与增长机会。', re: /趋势|增长|热度|关键词|风向|复盘|洞察/i },
      { id: 'auto_radar', name: '信息雷达', desc: '打造自动抓取、信息聚合与异常监控提醒。', re: /监控|雷达|抓取|爬虫|提醒|追踪|同步/i },
    ],
  },
  {
    id: 'data',
    name: '数据',
    fullName: '数据工程与效率',
    color: '#49CFC2',
    nodes: [
      { id: 'excel_clean', name: '数据清洗', desc: '批量处理表格、去重校验、格式规整与异常排雷。', re: /清洗|Excel|CSV|表格|去重|校验|整理/i },
      { id: 'bitable_sync', name: '入库同步', desc: '结构化数据写入多维表、Notion、SQLite 或仓库。', re: /入库|多维表|数据库|Notion|JSON|同步|存储/i },
      { id: 'bi_dashboard', name: '可视化看板', desc: '搭建数据看板、交互图表与核心指标追踪。', re: /看板|图表|可视化|BI|统计|指标|仪表盘/i },
      { id: 'stream_arch', name: '提效加速', desc: '脚本提速、缓存优化与高复用流水线重构。', re: /优化|提速|缓存|重构|流水线|批处理|架构/i },
    ],
  },
  {
    id: 'builder',
    name: '创造',
    fullName: '创造力与独立产品',
    color: '#36B5F5',
    nodes: [
      { id: 'doc_visual', name: '视觉与排版', desc: '高审美 UI 配色、插画生图、PPT 与文档排版。', re: /视觉|UI|配色|设计|排版|生图|图标|海报/i },
      { id: 'web_game', name: '网页创造', desc: '独立构建交互网页、工具原型或趣味小游戏。', re: /网页|HTML|CSS|前端|原型|小游戏|交互/i },
      { id: 'pwa_ship', name: '独立 App', desc: '把想法做成可装进手机的 PWA 或原生打包应用。', re: /App|PWA|APK|手机|部署|上线|手记/i },
      { id: 'ai_native', name: '原生 AI 产品', desc: '在自己的产品里接入大模型 API 与记忆检索能力。', re: /BYOK|API\s*Key|大模型|对话|流式|RAG|AI\s*搭档/i },
    ],
  },
];

/**
 * 作品项目集配置（按实际起始时间自动排序展示）：
 * 可在每日事件的 `project` 字段直接填 id，也可通过标题正则 `re` 自动归档。
 */
const PROJECT_SPECS = [
  {
    id: 'my_ai_diary',
    name: '手记 · My AI Diary',
    tagline: '双仓私有 PWA、AI 搭档、成长技能树与原生安卓壳',
    status: '持续进化',
    re: /AI\s*手记|AI\s*日记|My AI Diary|手记|技能树|搭档/i,
  },
  {
    id: 'automation_kit',
    name: '个人效率与自动化工具箱',
    tagline: '用脚本与 AI 工作流解决重复劳动，沉淀可复用能力',
    status: '长期运转',
    re: /脚本|自动化|工作流|看板|批处理/i,
  },
];

function xpToLevel(xp) {
  if (xp <= 0) return 0;
  if (xp <= 2) return 1;
  if (xp <= 6) return 2;
  if (xp <= 14) return 3;
  if (xp <= 29) return 4;
  return 5;
}

function buildSkillTree(allEvents) {
  let unlockedCount = 0;
  let totalNodes = 0;
  let totalLevel = 0;

  const branches = SKILL_TREE_SPEC.map((branch) => {
    const nodes = branch.nodes.map((spec, tierIdx) => {
      totalNodes++;
      const matched = allEvents.filter((ev) => spec.re.test(ev.haystack));
      const dates = Array.from(new Set(matched.map((m) => m.date))).sort();
      const xp = matched.length;
      const level = xpToLevel(xp);
      const unlocked = xp > 0;
      if (unlocked) {
        unlockedCount++;
        totalLevel += level;
      }
      const milestoneDates = [];
      if (dates.length) {
        for (const d of [...dates].reverse().slice(0, 3)) {
          if (!milestoneDates.includes(d)) milestoneDates.push(d);
        }
        if (!milestoneDates.includes(dates[0])) milestoneDates.push(dates[0]);
      }
      return {
        id: spec.id,
        name: spec.name,
        desc: spec.desc,
        tier: tierIdx + 1,
        xp,
        level,
        maxLevel: 5,
        unlocked,
        firstDate: dates[0] || null,
        latestDate: dates[dates.length - 1] || null,
        milestoneDates,
      };
    });
    return { id: branch.id, name: branch.name, fullName: branch.fullName, color: branch.color, nodes };
  });

  return { unlockedCount, totalNodes, totalLevel, branches };
}

function buildProjects(allEvents) {
  const buckets = PROJECT_SPECS.map((spec) => ({ spec, items: [] }));
  const sorted = [...allEvents].sort((a, b) => a.date.localeCompare(b.date));

  for (const ev of sorted) {
    let matched = null;
    if (ev.project) {
      matched = buckets.find((b) => b.spec.id === ev.project) || null;
    }
    if (!matched) {
      const title = ev.title || '';
      matched =
        buckets.find(
          (b) => b.spec.re.test(title) && !(b.spec.exclude && b.spec.exclude.test(title))
        ) || null;
    }
    if (matched) matched.items.push(ev);
  }

  return buckets
    .filter((b) => b.items.length > 0)
    .map((b) => {
      const dates = [...new Set(b.items.map((x) => x.date))].sort();
      const totalTokens = b.items.reduce((acc, x) => acc + (x.tokensTotal || 0), 0);
      const modelSet = new Set();
      for (const x of b.items) {
        for (const m of x.models || []) modelSet.add(m);
      }
      return {
        id: b.spec.id,
        name: b.spec.name,
        tagline: b.spec.tagline,
        status: b.spec.status,
        firstDate: dates[0],
        latestDate: dates[dates.length - 1],
        dayCount: dates.length,
        eventCount: b.items.length,
        totalTokens,
        models: [...modelSet],
        milestones: b.items.map((x) => ({
          date: x.date,
          title: x.title,
          summary: x.summary,
          models: x.models,
          tokens: x.tokensTotal,
        })),
      };
    })
    .sort((a, b) => a.firstDate.localeCompare(b.firstDate));
}

function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(DIARY_MD_DIR, { recursive: true });

  const files = walkJsonFiles(DATA_DIR);
  const days = [];
  const allEvents = [];
  const tagCounts = {};
  const categoryCounts = {};
  const modelCounts = {};
  let totalEvents = 0;
  let completedEvents = 0;
  let totalUserMessages = 0;
  let totalToolCalls = 0;
  let totalTokens = 0;

  for (const file of files) {
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    const relPath = path.relative(DATA_DIR, file).replace(/\\/g, '/');

    fs.writeFileSync(path.join(DIARY_MD_DIR, `${entry.date}.md`), renderMarkdown(entry), 'utf8');

    const evCount = Array.isArray(entry.events) ? entry.events.length : 0;
    totalEvents += evCount;
    totalUserMessages += entry.stats?.userMessages || 0;
    totalToolCalls += entry.stats?.toolCalls || 0;
    totalTokens += entry.stats?.totalTokens || 0;

    for (const tag of entry.tags || []) {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    }
    for (const ev of entry.events || []) {
      const evModels = Array.isArray(ev.models) && ev.models.length ? ev.models : ['Gemini'];
      allEvents.push({
        date: entry.date,
        title: ev.title || '',
        summary: ev.summary || '',
        project: ev.project || null,
        models: evModels,
        tokensTotal: Number(ev.tokens?.total || 0),
        haystack: `${ev.title || ''} ${ev.summary || ''} ${(ev.outcomes || []).join(' ')} ${(entry.tags || []).join(' ')}`,
      });
      if (!ev.status || ev.status === '已完成') completedEvents++;
      if (ev.category) categoryCounts[ev.category] = (categoryCounts[ev.category] || 0) + 1;
      for (const m of evModels) modelCounts[m] = (modelCounts[m] || 0) + 1;
    }

    days.push({
      date: entry.date,
      weekday: entry.weekday || '',
      title: entry.title,
      mood: entry.mood || { label: '充实' },
      excerpt: (entry.journal || '').replace(/\s+/g, ' ').slice(0, 110),
      highlight: entry.highlight || '',
      tags: entry.tags || [],
      eventCount: evCount,
      eventTitles: (entry.events || []).map((e) => e.title),
      categories: [...new Set((entry.events || []).map((e) => e.category).filter(Boolean))],
      eventItems: (entry.events || []).map((e) => ({ title: e.title, category: e.category || '' })),
      activeWindow: entry.activeWindow || '',
      stats: entry.stats || {},
      path: `data/${relPath}`,
    });
  }

  days.sort((a, b) => b.date.localeCompare(a.date));

  const indexObj = {
    version: 1,
    updatedAt: new Date().toISOString(),
    owner: REPO_OWNER,
    repo: REPO_NAME,
    summary: {
      totalDays: days.length,
      totalEvents,
      completedEvents,
      totalUserMessages,
      totalToolCalls,
      totalTokens,
      firstDate: days.length ? days[days.length - 1].date : null,
      latestDate: days.length ? days[0].date : null,
      models: Object.entries(modelCounts).sort((a, b) => b[1] - a[1]).map(([model, count]) => ({ model, count })),
      topTags: Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([tag, count]) => ({ tag, count })),
      categories: Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]).map(([category, count]) => ({ category, count })),
      skillTree: buildSkillTree(allEvents),
      projects: buildProjects(allEvents),
    },
    days,
  };

  fs.writeFileSync(path.join(DATA_DIR, 'index.json'), JSON.stringify(indexObj, null, 2), 'utf8');
  console.log(`Built index.json with ${days.length} days, ${totalEvents} events.`);
}

main();
