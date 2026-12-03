/**
 * 教材数据构建：生成 curriculum.json（v4，支持多套教材各自的单元结构）
 * 用法：node server/seed/build.js
 *
 * 结构：
 *   textbooks[]  —— 教材清单
 *   units[]      —— 每个单元带 textbook / grade / term / no / title / words / grammar
 *                   term: 0=不分册（人教版按年级合并），1=上册，2=下册
 *
 * 数据来源：
 *   curriculum.json 里既有的 42 个人教单元（词表 + 语法）＝ 基础主题词库
 *   pools.js        ＝ 人教没覆盖的新主题词表
 *   books.js        ＝ 外研社 / 冀教版的真实单元目录
 */
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, 'curriculum.json');
const pools = require('./pools');
const books = require('./books');
const extra2 = require('./extra2');

const BASE_WORDS = 12;

const PEP_TEXTBOOK = {
  id: 'pep',
  name: '人教版 PEP',
  org: '人民教育出版社',
  note: '三起 · 每册 6 个教学单元（当前按年级合并展示）',
  sort: 1
};

/* 各版教材按年级取多少单元，取决于该版目录；人教版年级内不再分册 */
const src = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const pepUnits = src.units.filter((u) => !u.textbook || u.textbook === 'pep');

/* 人教 42 个单元 → 主题池索引，key 形如 '3-1' */
const pepPool = {};
for (const u of pepUnits) pepPool[u.grade + '-' + u.no] = u;

/* 新主题借用人教最近似的语法点，避免语法页空白 */
const GRAMMAR_HINT = {
  school_things: '4-1', home: '4-4', body: '3-1', sports: '4-3', chores: '5-5',
  weather: '4-2', jobs: '5-1', talent: '4-3', plants: '5-3', school_events: '6-4',
  rules: '6-1', community: '6-1', safety: '6-2'
};

function uniqWords(list) {
  const seen = new Set();
  const out = [];
  for (const w of list) {
    const k = String(w.w).toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out.map((w, i) => ({ ...w, ord: i + 1 }));
}

/* 解析 pool 引用，返回 { words, grammar, themeLabel } */
function resolvePool(ref) {
  if (ref.startsWith('pep:')) {
    const key = ref.slice(4);
    const u = pepPool[key];
    if (!u) throw new Error('找不到人教单元 ' + key);
    return { words: u.words, grammar: u.grammar, themeLabel: u.theme };
  }
  const p = pools[ref];
  if (!p) throw new Error('找不到主题 ' + ref);
  const hint = GRAMMAR_HINT[ref];
  const g = p.grammar || (hint && pepPool[hint] ? pepPool[hint].grammar : null);
  return { words: p.words, grammar: g, themeLabel: p.name };
}

const units = [];

/* 1. 人教版：保持原样，term = 0 */
for (const u of pepUnits) {
  const words = u.words.length > BASE_WORDS
    ? uniqWords(u.words.slice(0, BASE_WORDS).concat(extra2[u.grade + '-' + u.no] || []))
    : uniqWords(u.words);

  units.push({
    textbook: 'pep',
    grade: u.grade,
    term: 0,
    no: u.no,
    title: u.theme,
    theme: u.theme,
    words,
    grammar: u.grammar || null
  });
}

/* 2. 外研社 / 冀教版：按各自真实目录展开 */
const textbooks = [PEP_TEXTBOOK];

for (const id of Object.keys(books)) {
  const tb = books[id];
  textbooks.push({ id, name: tb.name, org: tb.org, note: tb.note, sort: tb.sort });

  for (const key of Object.keys(tb.books)) {
    const [grade, term] = key.split('-').map(Number);
    for (const item of tb.books[key]) {
      const r = resolvePool(item.pool);
      units.push({
        textbook: id,
        grade,
        term,
        no: item.no,
        title: item.title,
        theme: r.themeLabel,
        words: uniqWords(r.words),
        grammar: r.grammar || null
      });
    }
  }
}

/* 排序：教材 → 年级 → 学期 → 单元号 */
units.sort((a, b) =>
  a.textbook.localeCompare(b.textbook) || a.grade - b.grade ||
  a.term - b.term || a.no - b.no);

const data = {
  version: 4,
  generatedAt: new Date().toISOString(),
  textbooks,
  units
};

fs.writeFileSync(OUT, JSON.stringify(data, null, 2), 'utf8');

/* 统计 */
const perTb = {};
units.forEach((u) => {
  perTb[u.textbook] = perTb[u.textbook] || { units: 0, words: 0, grades: new Set() };
  perTb[u.textbook].units++;
  perTb[u.textbook].words += u.words.length;
  perTb[u.textbook].grades.add(u.grade);
});

console.log('已生成：' + OUT);
console.log('教材 ' + textbooks.length + ' 套，单元 ' + units.length + ' 个');
for (const id of Object.keys(perTb)) {
  const s = perTb[id];
  console.log('  ' + id.padEnd(6) + ' 年级 ' + [...s.grades].sort().join(',') +
    ' | 单元 ' + s.units + ' | 词条 ' + s.words);
}
