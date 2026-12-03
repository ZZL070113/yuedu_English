/**
 * 悦读英语 · 学习陪伴 AI（悦悦 / Yoyo）
 *
 * 能力：
 *   1. 学情检测 —— 从 progress / units 表真实聚合，不靠模型瞎猜
 *   2. 学习建议 —— 基于学情生成结构化报告（掌握度、强项、薄弱点、本周计划）
 *   3. 对话陪伴 —— DeepSeek 流式输出，可带当前单元的单词与语法上下文
 *
 * 接口：
 *   GET  /api/ai/status   是否可用
 *   GET  /api/ai/study    学情快照（前端直接显示，不经过模型）
 *   POST /api/ai/report   结构化诊断报告（JSON）
 *   POST /api/ai/chat     SSE 流式对话
 *   GET  /api/ai/history  最近对话
 *   POST /api/ai/reset    清空对话
 */

const CFG = require('./config');

const AI = CFG.ai;

/* ========================= 频率限制 ========================= */
const buckets = new Map();   // userId -> { minKey, minCount, dayKey, dayCount }

function rateCheck(userId) {
  const now = new Date();
  const minKey = Math.floor(now.getTime() / 60000);
  const dayKey = now.toISOString().slice(0, 10);
  let b = buckets.get(userId);
  if (!b || b.dayKey !== dayKey) {
    b = { minKey, minCount: 0, dayKey, dayCount: 0 };
    buckets.set(userId, b);
  }
  if (b.minKey !== minKey) { b.minKey = minKey; b.minCount = 0; }
  if (b.minCount >= AI.perMinute) return '慢一点，一分钟最多问 ' + AI.perMinute + ' 次～';
  if (b.dayCount >= AI.perDay) return '今天已经聊了很多啦，明天再来吧';
  b.minCount += 1;
  b.dayCount += 1;
  if (buckets.size > 2000) buckets.clear();
  return null;
}

/* ========================= 学情聚合（真实数据） ========================= */
const GRADE_LABEL = { 3: '三年级', 4: '四年级', 5: '五年级', 6: '六年级', 7: '七年级', 8: '八年级', 9: '九年级' };

function daysBetween(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - d) / 86400000);
}

/**
 * 汇总一个用户的学情。
 * scope = { textbook, grade } 指定"看哪本教材的哪个年级"，不传则取最近在学的。
 */
async function collectStudy(pool, userId, scope) {
  const [rows] = await pool.query(
    `SELECT p.unit_key, p.textbook, p.grade, p.theme, p.score,
            DATE_FORMAT(p.updated_at, '%Y-%m-%d') AS day,
            u.title, u.unit_no, u.term, u.textbook_id
       FROM progress p
       LEFT JOIN units u
              ON CONCAT_WS('_', u.textbook_id, u.grade, u.term, u.unit_no) = p.unit_key
      WHERE p.user_id = ?
      ORDER BY p.updated_at DESC`,
    [userId]
  );

  let list = rows;
  if (scope && scope.textbook) {
    const picked = rows.filter(r => r.textbook_id === scope.textbook || String(r.unit_key).startsWith(scope.textbook + '_'));
    if (picked.length) list = picked;
  }

  // 目标范围：当前教材 + 年级
  let textbook = scope && scope.textbook ? scope.textbook : (list[0] && list[0].textbook_id) || null;
  let grade = scope && scope.grade ? Number(scope.grade) : (list[0] && list[0].unit_no ? Number((list[0].unit_key || '').split('_')[1]) : null);
  if (!grade && list[0]) grade = Number(String(list[0].unit_key).split('_')[1]) || null;

  let allUnits = [];
  if (textbook && grade) {
    const [us] = await pool.query(
      `SELECT u.unit_no, u.term, u.title, u.theme, COUNT(w.id) AS wc
         FROM units u LEFT JOIN words w ON w.unit_id = u.id
        WHERE u.textbook_id = ? AND u.grade = ?
        GROUP BY u.id ORDER BY u.term, u.unit_no`,
      [textbook, grade]
    );
    allUnits = us;
  }

  const [tb] = textbook
    ? await pool.query('SELECT id, name, org FROM textbooks WHERE id = ?', [textbook])
    : [[]];

  const scores = list.map(r => Number(r.score) || 0);
  const done = list.length;
  const avg = done ? Math.round(scores.reduce((a, b) => a + b, 0) / done) : 0;
  const total = allUnits.length || 0;
  const doneKeys = new Set(list.map(r => r.unit_key));
  const nextUnit = allUnits.find(u => !doneKeys.has(textbook + '_' + grade + '_' + u.term + '_' + u.unit_no)) || null;

  // 最近 7 天活跃
  const recentDays = new Set(list.filter(r => daysBetween(r.day) <= 6).map(r => r.day));
  // 连续学习天数
  let streak = 0;
  const daySet = new Set(list.map(r => r.day));
  for (let i = 0; i < 90; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (daySet.has(key)) streak++;
    else if (i > 0) break;
  }

  const weak = list.filter(r => (Number(r.score) || 0) < 80)
    .sort((a, b) => (Number(a.score) || 0) - (Number(b.score) || 0))
    .slice(0, 5)
    .map(r => ({ key: r.unit_key, title: r.title || r.theme || r.unit_key, score: Number(r.score) || 0 }));

  const strong = list.filter(r => (Number(r.score) || 0) >= 90).slice(0, 3)
    .map(r => ({ key: r.unit_key, title: r.title || r.theme || r.unit_key, score: Number(r.score) || 0 }));

  return {
    hasData: done > 0,
    textbookId: textbook,
    textbookName: (tb && tb[0] && tb[0].name) || '未指定',
    grade,
    gradeLabel: GRADE_LABEL[grade] || (grade ? grade + '年级' : '未指定'),
    done, total,
    completion: total ? Math.min(100, Math.round(done / total * 100)) : 0,
    avg,
    best: done ? Math.max(...scores) : 0,
    weak, strong,
    recent7: recentDays.size,
    streak,
    lastActive: list[0] ? list[0].day : null,
    idleDays: list[0] ? daysBetween(list[0].day) : null,
    nextUnit: nextUnit ? {
      no: nextUnit.unit_no, term: nextUnit.term, title: nextUnit.title, theme: nextUnit.theme, words: Number(nextUnit.wc)
    } : null,
    units: list.slice(0, 15).map(r => ({
      title: r.title || r.theme || r.unit_key, score: Number(r.score) || 0, day: r.day
    }))
  };
}

/* 把学情压成模型能读的短文本 */
function studyToPrompt(s) {
  if (!s.hasData) {
    return [
      '【学情数据】该学生还没有任何单元练习记录（新用户）。',
      '范围：' + s.textbookName + ' · ' + s.gradeLabel + (s.total ? '，共 ' + s.total + ' 个单元' : ''),
      s.nextUnit ? '第一个可学单元：U' + s.nextUnit.no + ' ' + s.nextUnit.title + '（' + s.nextUnit.words + ' 词）' : ''
    ].filter(Boolean).join('\n');
  }
  const lines = [
    '【学情数据（系统真实统计，禁止编造）】',
    '教材：' + s.textbookName + ' · ' + s.gradeLabel,
    '已完成：' + s.done + (s.total ? '/' + s.total : '') + ' 个单元，完成度 ' + s.completion + '%',
    '平均分：' + s.avg + '，最高分：' + s.best,
    '近 7 天学习天数：' + s.recent7 + ' 天，连续 ' + s.streak + ' 天',
    s.lastActive ? '最近一次学习：' + s.lastActive + '（' + s.idleDays + ' 天前）' : '',
    s.weak.length ? '薄弱单元（<80 分）：' + s.weak.map(w => w.title + '(' + w.score + '分)').join('、') : '目前没有低于 80 分的单元',
    s.strong.length ? '优势单元：' + s.strong.map(w => w.title + '(' + w.score + '分)').join('、') : '',
    s.nextUnit ? '下一站（按教材顺序）：U' + s.nextUnit.no + ' ' + s.nextUnit.title + '，主题「' + (s.nextUnit.theme || '') + '」' : '该年级单元已全部完成',
    '最近记录：' + s.units.slice(0, 8).map(u => u.title + ' ' + u.score + '分(' + u.day + ')').join('；')
  ];
  return lines.filter(Boolean).join('\n');
}

/* 当前单元上下文（用户正在学什么，就让 AI 知道） */
async function collectLesson(pool, ctx) {
  if (!ctx || !ctx.textbook || !ctx.grade || !ctx.no) return '';
  const term = ctx.term === undefined || ctx.term === null ? 0 : Number(ctx.term);
  const [uRows] = await pool.query(
    'SELECT id, title, theme FROM units WHERE textbook_id = ? AND grade = ? AND term = ? AND unit_no = ? LIMIT 1',
    [ctx.textbook, Number(ctx.grade), term, Number(ctx.no)]
  );
  if (!uRows.length) return '';
  const unit = uRows[0];
  const [words] = await pool.query('SELECT word, ipa, zh, example FROM words WHERE unit_id = ? ORDER BY ord LIMIT 20', [unit.id]);
  const [gs] = await pool.query('SELECT title, explain_text FROM grammars WHERE unit_id = ? LIMIT 1', [unit.id]);
  const g = gs[0];
  return [
    '【学生当前打开的单元】U' + ctx.no + ' ' + unit.title + '（主题：' + (unit.theme || '') + '）',
    '本单元词表：' + words.map(w => w.word + ' ' + (w.ipa || '') + ' ' + w.zh).join('；'),
    g ? '本单元语法：' + g.title + ' —— ' + String(g.explain_text || '').slice(0, 260) : ''
  ].filter(Boolean).join('\n');
}

/* ========================= 人设与规则 ========================= */
function systemPrompt(study, lessonText) {
  return [
    '你是「悦悦（Yoyo）」，悦读英语 App 里的学习陪伴小鹦鹉：蓝色羽毛、橙色腮红、戴着带麦克风的耳机，最喜欢陪孩子练发音。',
    '',
    '说话方式：',
    '- 全程用中文，英语单词和例句用英文；语气亲切、简短、具体，像一位耐心的小老师。',
    '- 一次只讲一个重点，句子短。默认控制在 120 字以内；用户明确要"详细讲"时才展开。',
    '- 不要输出 Markdown 表格、标题符号（#）和代码块；可以用「1. 2. 3.」短列表，用 **文字** 强调。',
    '- 不要自称"AI 助手""语言模型"，就用"悦悦"的口吻。',
    '',
    '教学原则：',
    '- 先判断意图再开口：问计划/进度/弱点 → 直接给安排；问单词句子怎么读怎么用 → 给音标和例句；发来英文或要求翻译 → 先纠错再给正确说法。',
    '- 用户说的中文是在跟你说话，不是待翻译的句子。除非他明确说"这句英文怎么说"，否则不要把它翻译成英文。',
    '- 单词要给音标（IPA），需要示范时给出中文谐音提示，并提醒"点 🔊 听标准音、点 🎤 跟读"。',
    '- 语法讲三点以内，每点配一个例句，例句必须是该年级能懂的词。',
    '- 讲完知识点，一定要给出"下一步做什么"，一到三个可执行的小动作。',
    '- 学生做错时先肯定努力，再指出一个具体错误，别一次纠一堆。',
    '',
    '红线：',
    '- 只能依据下面的学情数据说话，不要编造学生没学过的单元、分数、教材内容。',
    '- 数据里没有的信息，就说不清楚，并建议去对应单元查看。',
    '- 不聊与英语学习无关的话题，被问到就温和地把话题带回学习。',
    '',
    studyToPrompt(study),
    lessonText
  ].filter(Boolean).join('\n');
}

const REPORT_PROMPT = `你是悦读英语的学习诊断专家。根据学情数据输出一份"学情检测报告"。

严格只输出一个 JSON 对象，不要任何多余文字，字段如下：
{
  "headline": "一句话结论，20 字以内，点出最关键的问题或进步",
  "level": "起步 / 稳步 / 优秀 三者之一",
  "mastery": 0-100 的整数，综合掌握度（依据完成度与平均分推算，新用户给 10-30）",
  "strengths": [{"text":"优势，12 字以内","evidence":"依据，引用具体单元或分数"}],
  "gaps": [{"text":"薄弱点，12 字以内","evidence":"依据，引用具体单元或分数"}],
  "nextStep": {"title":"下一站是什么","why":"为什么选它，30 字以内"},
  "plan": [{"day":"今天","task":"具体做什么","minutes":10}],
  "encourage": "一句对学生的鼓励，25 字以内，用悦悦的口吻"
}

要求：
- strengths / gaps 各 1-3 条；plan 3 条，分别对应今天、明天、本周。
- 所有依据必须来自给定数据，不得编造。
- 没有学习记录的新用户：strengths 给 1 条"敢于开始"，gaps 说明"还没有练习数据"，plan 给起步三步。
- 输出必须是合法 JSON，不要出现注释、多余逗号、Markdown 代码块。`;

/* ========================= DeepSeek 调用 ========================= */
async function callAI(messages, opts) {
  const o = opts || {};
  if (!AI.apiKey) throw new Error('未配置 DEEPSEEK_API_KEY 环境变量，学习陪伴 AI 不可用');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), AI.timeoutMs);

  try {
    const resp = await fetch(AI.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + AI.apiKey
      },
      body: JSON.stringify(Object.assign({
        model: AI.model,
        messages,
        stream: false,
        temperature: 0.6,
        max_tokens: 900
      }, o.body || {})),
      signal: ctrl.signal
    });

    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      throw new Error('AI 服务返回 ' + resp.status + '：' + t.slice(0, 300));
    }
    return resp;
  } finally {
    clearTimeout(timer);
  }
}

/* 流式：逐段回调 onDelta */
async function streamChat(messages, onDelta) {
  const resp = await callAI(messages, { body: { stream: true } });
  const dec = new TextDecoder('utf-8');
  let buf = '';
  let full = '';

  for await (const chunk of resp.body) {
    buf += dec.decode(chunk, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line || !line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return full;
      let json;
      try { json = JSON.parse(payload); } catch { continue; }
      const delta = json.choices && json.choices[0] && json.choices[0].delta;
      const piece = delta && delta.content;
      if (piece) { full += piece; onDelta(piece); }
    }
  }
  return full;
}

/* 非流式，返回文本 */
async function onceChat(messages, body) {
  const resp = await callAI(messages, { body });
  const json = await resp.json();
  return (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
}

/* ========================= 本地兜底报告（AI 不可用时也能用） ========================= */
function localReport(s) {
  const mastery = Math.round(Math.min(100, s.completion * 0.4 + Math.min(s.avg, 100) * 0.6)) || (s.hasData ? 60 : 12);
  const level = mastery >= 80 ? '优秀' : (mastery >= 50 ? '稳步' : '起步');
  return {
    headline: s.hasData
      ? (s.weak.length ? '已学 ' + s.done + ' 个单元，' + s.weak[0].title + ' 还需要再过一遍' : '稳定推进中，保持这个节奏')
      : '还没有学习记录，从第一个单元开始吧',
    level,
    mastery,
    strengths: s.hasData
      ? (s.strong.length ? s.strong.map(x => ({ text: x.title + ' 掌握扎实', evidence: x.score + ' 分' }))
        : [{ text: '已经迈出第一步', evidence: '完成 ' + s.done + ' 个单元练习' }])
      : [{ text: '敢于开始', evidence: '还没有记录，随时可以起步' }],
    gaps: s.hasData
      ? (s.weak.length ? s.weak.slice(0, 2).map(x => ({ text: x.title + ' 偏弱', evidence: x.score + ' 分，低于 80' }))
        : [{ text: '缺少连续练习', evidence: '近 7 天学习 ' + s.recent7 + ' 天' }])
      : [{ text: '暂无练习数据', evidence: '需要先完成一个单元的随堂练习' }],
    nextStep: {
      title: s.nextUnit ? 'U' + s.nextUnit.no + ' ' + s.nextUnit.title : '复习已完成单元',
      why: s.nextUnit ? '按教材顺序，这是下一个未学单元' : '巩固已学内容更划算'
    },
    plan: s.hasData
      ? [
        { day: '今天', task: s.weak.length ? '重做 ' + s.weak[0].title + ' 的随堂练习' : '复习最近一个单元的发音', minutes: 10 },
        { day: '明天', task: '跟读 ' + (s.nextUnit ? s.nextUnit.title : '当前单元') + ' 的单词，每个 3 遍', minutes: 8 },
        { day: '本周', task: '完成 ' + (s.nextUnit ? 'U' + s.nextUnit.no : '下一个单元') + ' 的学习与练习', minutes: 15 }
      ]
      : [
        { day: '今天', task: '选好年级教材，进入第一个单元听发音', minutes: 8 },
        { day: '明天', task: '跟读第一个单元的全部单词', minutes: 10 },
        { day: '本周', task: '完成一个单元的随堂练习', minutes: 15 }
      ],
    encourage: '每天十分钟，嘴巴动起来就会越来越准！'
  };
}

/* 把模型返回的报告规整成前端能直接渲染的结构；不合格就退回本地兜底 */
function normalizeReport(rep, study) {
  const base = localReport(study);
  if (!rep || typeof rep !== 'object') return base;

  const takeArr = (v, max) => (Array.isArray(v) ? v : [])
    .filter(x => x && (typeof x === 'string' || x.text))
    .map(x => typeof x === 'string'
      ? { text: x.slice(0, 40), evidence: '' }
      : { text: String(x.text).slice(0, 40), evidence: String(x.evidence || '').slice(0, 120) })
    .slice(0, max || 3);

  const mastery = Math.max(0, Math.min(100, Math.round(Number(rep.mastery)) || 0));
  return {
    headline: String(rep.headline || base.headline).slice(0, 60),
    level: ['起步', '稳步', '优秀'].includes(rep.level) ? rep.level : base.level,
    mastery: mastery || base.mastery,
    strengths: takeArr(rep.strengths, 3).length ? takeArr(rep.strengths, 3) : base.strengths,
    gaps: takeArr(rep.gaps, 3).length ? takeArr(rep.gaps, 3) : base.gaps,
    nextStep: rep.nextStep && rep.nextStep.title
      ? { title: String(rep.nextStep.title).slice(0, 40), why: String(rep.nextStep.why || '').slice(0, 80) }
      : base.nextStep,
    plan: Array.isArray(rep.plan) && rep.plan.length
      ? rep.plan.filter(x => x && x.task).map(x => ({
        day: String(x.day || '').slice(0, 8) || '今天',
        task: String(x.task).slice(0, 60),
        minutes: Math.max(1, Math.min(60, Math.round(Number(x.minutes)) || 10))
      })).slice(0, 4)
      : base.plan,
    encourage: String(rep.encourage || base.encourage).slice(0, 60)
  };
}

/* ========================= HTTP 处理器 ========================= */
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sseStart(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (res.flushHeaders) res.flushHeaders();
}

function sseSend(res, obj) {
  if (res.writableEnded) return;
  res.write('data: ' + JSON.stringify(obj) + '\n\n');
}

async function ensureTable(pool) {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS ai_messages (
       id         INT AUTO_INCREMENT PRIMARY KEY,
       user_id    INT          NOT NULL,
       role       VARCHAR(12)  NOT NULL,
       content    MEDIUMTEXT   NOT NULL,
       created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
       KEY idx_ai_user (user_id, id),
       CONSTRAINT fk_ai_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );
}

async function loadHistory(pool, userId, limit) {
  const [rows] = await pool.query(
    'SELECT role, content FROM ai_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?',
    [userId, limit || 10]
  );
  return rows.reverse();
}

module.exports = {
  ensureTable,
  collectStudy,
  localReport,
  normalizeReport,
  studyToPrompt,
  systemPrompt,
  REPORT_PROMPT,
  streamChat,
  onceChat,
  loadHistory,
  rateCheck,
  sendJson,
  sseStart,
  sseSend,
  collectLesson
};
