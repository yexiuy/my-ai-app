# 每日 AI 手记生成提示词（可直接复制给你的 AI 助手）

每天工作或对话结束后，把下面这段提示词直接发给正在陪你干活的 AI（Antigravity / Claude Code / Codex / Cursor / ChatGPT / Gemini）：

```text
请帮我把今天（YYYY-MM-DD）我们所有的协作记录整理成一篇「手记」JSON，保存到 `data/YYYY-MM-DD.json`，并运行 `node scripts/build_index.mjs` 刷新索引后推送到我的私有仓库。

JSON 必须严格遵循以下格式：
{
  "date": "YYYY-MM-DD",
  "weekday": "周X",
  "title": "18字以内的今日总标题（自然、有画面感，不要加 Emoji）",
  "mood": { "label": "4字以内状态词" },
  "activeWindow": "HH:MM-HH:MM",
  "peakHour": "HH:00",
  "hourlyActivity": [24个整数，代表0点到23点每小时的互动次数],
  "journal": "80-150字的第一人称当日总结，温暖克制、真实具体",
  "highlight": "一句话提炼今日最高光成果",
  "userQuote": "挑一句我今天说过最有代表性的原话（没有可留空字符串）",
  "tags": ["3-5个主题标签"],
  "stats": {
    "sessions": 会话数,
    "userMessages": 我发送的消息数,
    "toolCalls": 工具调用次数,
    "totalTokens": 总Token消耗数
  },
  "events": [
    {
      "title": "今日完成的具体事项标题（清晰精炼）",
      "category": "所属领域（如：项目开发 / 智能体工程 / 数据看板 / 深度调研 / 日常探索）",
      "status": "已完成 或 进行中",
      "models": ["Gemini", "Claude", "GPT"],
      "project": "可选：归属的项目id（对应 build_index.mjs 中的 PROJECT_SPECS）",
      "tokens": { "input": 输入Token, "output": 输出Token, "total": 总Token },
      "summary": "2-3句话讲清楚这件事的起因与过程",
      "outcomes": ["具体产出1", "具体产出2"],
      "pitfalls": ["踩过的坑或关键转折（没有可为空数组）"]
    }
  ]
}
```
