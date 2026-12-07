/**
 * 单元测验出题器（纯函数，无数据库依赖，方便单测）
 *
 * 输入：本单元词表 / 语法点 / 干扰项词池
 * 输出：混合题型的题目数组，每题自带答案与解析
 *
 * 题型：
 *   word-zh   看英文选中文
 *   zh-word   看中文选英文
 *   sentence  例句挖空选词（考搭配，用本单元词）
 *   audio     听发音选拼写（前端调 /api/tts 播放）
 *   spell     看中文写英文（输入题）
 *   grammar   语法点随堂题（教材原有 quiz，人工编写）
 *   grammar-fill  例句挖 be 动词（主谓一致，答案唯一）
 *
 * 出题原则：所有干扰项都来自真实词库，答案必须唯一，宁可少一题也不出错题。
 */

function shuffle(arr) {
  const a = Array.isArray(arr) ? arr.slice() : [];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function uniq(arr) {
  return [...new Set(arr.filter(v => v !== undefined && v !== null && v !== ""))];
}

function escRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* 中文释义取第一个义项，避免“好的；好的”这种重复长串 */
function shortZh(zh) {
  const s = String(zh || '').split(/[；;]/)[0].trim();
  return s || String(zh || '').trim();
}

function mkChoice({ kind, stem, sub, options, answerText, explain, speak }) {
  const opts = uniq(options);
  if (opts.length < 2) return null;
  if (!answerText || opts.indexOf(answerText) < 0) return null;
  const shuffled = shuffle(opts);
  return {
    type: 'choice',
    kind,
    stem,
    sub: sub || '',
    options: shuffled,
    answer: shuffled.indexOf(answerText),
    explain: explain || '',
    speak: speak || ''
  };
}

/* 从词池里取 n 个与 target 不同的中文释义 */
function otherZh(target, words, pool) {
  const all = uniq([...words.map(w => shortZh(w.zh)), ...pool.map(w => shortZh(w.zh))]);
  return shuffle(all.filter(z => z !== target)).slice(0, 3);
}

function otherWords(target, words, pool) {
  const all = uniq([...words.map(w => w.w), ...pool.map(w => w.w)]);
  return shuffle(all.filter(w => String(w).toLowerCase() !== String(target).toLowerCase())).slice(0, 3);
}

/* 例句挖空：只处理句子里确实含该词的情况 */
function blankExample(w) {
  const ex = String(w.ex || '').trim();
  if (!ex) return null;
  const re = new RegExp('\\b' + escRe(w.w) + '\\b', 'i');
  if (!re.test(ex)) return null;
  return ex.replace(re, '＿＿＿＿');
}

/* be 动词填空：主语决定唯一答案，干扰项合并 am/is/are/be，不会出现两个都对 */
const BE_FORMS = ['am', 'is', 'are', 'be'];

function beBlank(grammar, used) {
  const out = [];
  const list = Array.isArray(grammar && grammar.examples) ? grammar.examples : [];
  for (const ex of list) {
    const text = String(ex || '').trim();
    if (!text) continue;
    const m = text.match(/\b(am|is|are)\b/i);
    if (!m) continue;
    const word = m[1].toLowerCase();
    const stem = text.replace(m[0], '＿＿＿＿');
    if (used.has(stem)) continue;
    used.add(stem);
    out.push({
      type: 'choice',
      kind: '语法',
      stem,
      sub: '选出正确的 be 动词',
      options: shuffle(BE_FORMS),
      answer: 0,           // 下面按 options 顺序重算
      explain: `语法点「${grammar.title}」：be 动词要和主语一致，正确答案是 ${word}。原句：${text}`,
      speak: text
    });
    const last = out[out.length - 1];
    last.answer = last.options.indexOf(word);
  }
  return out;
}

function spellingTip(w) {
  const chars = [...String(w)];
  const tip = chars.map((c, i) => {
    if (i === 0) return c.toLowerCase();
    return /[a-zA-Z]/.test(c) ? '_' : c;
  }).join(' ');
  return `${tip}（${chars.length} 个字母）`;
}

/**
 * @param {object} o
 * @param {Array}  o.words   本单元词表 [{w,zh,ex,ipa}]
 * @param {object} o.grammar 本单元语法 {title, examples, quiz}
 * @param {Array}  o.pool    干扰项词池 [{w,zh}]
 * @param {number} o.size    目标题量，默认 16
 */
function buildQuiz(o) {
  const words = (o && o.words) || [];
  const pool = (o && o.pool) || [];
  const grammar = (o && o.grammar) || null;
  const size = Math.max(6, Math.min(24, Number(o && o.size) || 16));

  const out = [];
  const stems = new Set();
  const push = (q) => {
    if (!q) return;
    const k = q.type + '|' + q.stem + '|' + (q.speak || '') + '|' + (q.type === 'spell' ? q.answer : '');
    if (stems.has(k)) return;
    stems.add(k);
    out.push(q);
  };

  /* ---- 1. 教材原有语法题 ---- */
  const gq = grammar && grammar.quiz;
  if (gq && gq.q && Array.isArray(gq.options) && gq.options.length >= 2) {
    const idx = Number(gq.answer);
    if (idx >= 0 && idx < gq.options.length) {
      push({
        type: 'choice',
        kind: '语法',
        stem: String(gq.q),
        sub: '选择正确答案',
        options: gq.options.slice(),
        answer: idx,
        explain: gq.explain || '',
        speak: ''
      });
    }
  }

  /* ---- 2. 例句 be 动词填空 ---- */
  beBlank(grammar, new Set()).slice(0, 3).forEach(push);

  /* ---- 3. 词汇题 ---- */
  const shuffled = shuffle(words);
  const usedWords = new Set();
  const take = (n) => {
    const picked = [];
    for (const w of shuffled) {
      if (picked.length >= n) break;
      if (usedWords.has(w.w)) continue;
      picked.push(w);
      usedWords.add(w.w);
    }
    let i = 0;
    while (picked.length < n && shuffled.length) {
      picked.push(shuffled[i % shuffled.length]);
      i++;
      if (i > n * 4) break;
    }
    return picked;
  };

  /* 3.1 看英文选中文 */
  take(5).forEach(w => {
    const right = shortZh(w.zh);
    const dis = otherZh(right, words, pool);
    if (dis.length < 3) return;
    push(mkChoice({
      kind: '词义',
      stem: w.w,
      sub: '选出正确的中文意思',
      options: [right, ...dis],
      answerText: right,
      explain: `${w.w} = ${shortZh(w.zh)}${w.ipa ? '　' + w.ipa : ''}`,
      speak: w.w
    }));
  });

  /* 3.2 看中文选英文 */
  take(3).forEach(w => {
    const right = w.w;
    const dis = otherWords(right, words, pool);
    if (dis.length < 3) return;
    push(mkChoice({
      kind: '中译英',
      stem: shortZh(w.zh),
      sub: '选出正确的英文单词',
      options: [right, ...dis],
      answerText: right,
      explain: `${shortZh(w.zh)} 对应 ${w.w}`,
      speak: right
    }));
  });

  /* 3.3 例句挖空（考搭配，必须句子里真有这个词） */
  take(4).forEach(w => {
    const stem = blankExample(w);
    if (!stem) return;
    const dis = otherWords(w.w, words, pool);
    if (dis.length < 3) return;
    push(mkChoice({
      kind: '句子填空',
      stem,
      sub: '选出最合适的词填入空格',
      options: [w.w, ...dis],
      answerText: w.w,
      explain: `原句：${w.ex}`,
      speak: w.ex
    }));
  });

  /* 3.4 听音选词 */
  take(2).forEach(w => {
    const dis = otherWords(w.w, words, pool);
    if (dis.length < 3) return;
    push(mkChoice({
      kind: '听音选词',
      stem: '点击播放，选出你听到的单词',
      sub: '',
      options: [w.w, ...dis],
      answerText: w.w,
      explain: `${w.w}${w.ipa ? '　' + w.ipa : ''} = ${shortZh(w.zh)}`,
      speak: w.w
    }));
  });

  /* 3.5 拼写输入 */
  take(2).forEach(w => {
    push({
      type: 'spell',
      kind: '拼写',
      stem: shortZh(w.zh),
      sub: '根据中文写出英文单词',
      tip: spellingTip(w.w),
      answer: w.w,
      explain: `${shortZh(w.zh)} = ${w.w}${w.ipa ? '　' + w.ipa : ''}`,
      speak: w.w
    });
  });

  /* ---- 4. 打散顺序，按目标题量裁剪 ---- */
  const final = shuffle(out).slice(0, size);
  return final;
}

module.exports = { buildQuiz };
