/**
 * 悦读英语 · 登录后端（MySQL 版）
 * 技术栈：Node.js 原生 http + mysql2
 *
 * 启动时会自动检测并创建数据库 EnglishUser（utf8mb4），随后建表。
 *
 * 启动：node server/server.js   （或双击 启动服务器.bat）
 * 访问：http://localhost:3000
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const mysql = require('mysql2/promise');
const CFG = require('./config');
const { seedCurriculum } = require('./seed');
const AI = require('./ai');
const QUIZ = require('./quiz');

const ROOT = path.resolve(__dirname, '..');      // 前端 HTML 所在目录
const PORT = CFG.port;
const HOME_FILE = CFG.homeFile;
const SESSION_DAYS = CFG.sessionDays;

let pool = null;   // 连接池，监听成功后才可用

/* ========================= 数据库初始化 ========================= */
async function initDatabase() {
  const { host, port, user, password, database, ssl, connectTimeout, autoCreate } = CFG.mysql;

  // 第一步：先不指定库连上去，确保库存在（不自建库的托管库会跳过这步）
  let boot;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      boot = await mysql.createConnection({
        host, port, user, password, ssl,
        allowPublicKeyRetrieval: true,
        charset: 'utf8mb4_unicode_ci',
        connectTimeout,
        multipleStatements: false
      });
      break;
    } catch (e) {
      lastErr = e;
      if (attempt < 3) {
        console.warn('[DB] 第 ' + attempt + ' 次连接失败（' + (e.code || e.message) + '），2 秒后重试…');
        await new Promise(r => setTimeout(r, 2000));
      }
    }
  }
  if (!boot) throw lastErr;

  try {
    const [rows] = await boot.query(
      'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [database]
    );
    if (!rows.length) {
      if (autoCreate) {
        try {
          await boot.query(
            'CREATE DATABASE IF NOT EXISTS `' + database + '` ' +
            'DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
          );
        } catch (e) {
          // 托管数据库（Aiven / TiDB Cloud / RDS）通常不给建库权限，库已由控制台创建
          console.warn('[DB] 无建库权限，改用已有数据库：' + database + '（' + (e.code || e.message) + '）');
        }
      }
      const [again] = await boot.query(
        'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [database]
      );
      if (!again.length) throw new Error('数据库不存在且无法创建：' + database + '，请先在数据库控制台建库并配置 DB_NAME');
    }
    console.log('[DB] 数据库就绪：' + database + '（MySQL ' + (await boot.query('SELECT VERSION() v'))[0][0].v + '）');
  } finally {
    await boot.end();
  }

  // 第二步：连到目标库，建连接池
  pool = mysql.createPool({
    host, port, user, password, database, ssl,
    allowPublicKeyRetrieval: true,
    charset: 'utf8mb4_unicode_ci',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    timezone: 'local',
    dateStrings: false,
    namedPlaceholders: false
  });

  // 第三步：建表（全部幂等，DDL 见 server/schema.js）
  await require('./schema').ensureSchema(pool);
  console.log('[DB] 数据表就绪：users / sessions / progress / login_logs / ai_messages');
}

/* ========================= 工具函数 ========================= */
function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}

function verifyPassword(password, salt, expectedHex) {
  const a = Buffer.from(hashPassword(password, salt), 'hex');
  const b = Buffer.from(String(expectedHex), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  raw.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function readToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return parseCookies(req).sid || '';
}

/* 取当前登录用户：会话有效且未过期 */
async function getSessionUser(req) {
  const token = readToken(req);
  if (!token) return null;
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > NOW()`,
    [token]
  );
  if (!rows.length) return null;
  return { user: rows[0], token };
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim().slice(0, 64);
  return ((req.socket && req.socket.remoteAddress) || '').slice(0, 64);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

const ok = (res, data = {}, headers) => sendJson(res, 200, { ok: true, ...data }, headers);
const fail = (res, status, message) => sendJson(res, status, { ok: false, message });

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1024 * 512) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('请求数据格式错误（需要 JSON）')); }
    });
    req.on('error', reject);
  });
}

/* 线上是 HTTPS（Render 会带 x-forwarded-proto），此时 Cookie 必须加 Secure；
   本地 http 不加，否则浏览器直接丢弃导致登录失效 */
function isHttps(req) {
  if (!req) return false;
  const proto = req.headers['x-forwarded-proto'];
  if (proto) return String(proto).split(',')[0].trim() === 'https';
  return !!(req.socket && req.socket.encrypted);
}

function sessionCookie(token, maxAgeSec, req) {
  return `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}` +
    (isHttps(req) ? '; Secure' : '');
}

async function createSession(userId, req) {
  const token = newToken();
  await pool.query(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? DAY))',
    [token, userId, SESSION_DAYS]
  );
  return { token, cookie: sessionCookie(token, SESSION_DAYS * 86400, req) };
}

/* ========================= 登录频率限制（防爆破） ========================= */
const MAX_FAILS = 5;
const LOCK_MS = 10 * 60 * 1000;
const loginFails = new Map();   // key: ip|username -> { count, until }

function lockKey(req, username) {
  return clientIp(req) + '|' + String(username).toLowerCase();
}

function lockedSeconds(key) {
  const rec = loginFails.get(key);
  if (!rec) return 0;
  if (rec.until < Date.now()) { loginFails.delete(key); return 0; }
  return rec.count >= MAX_FAILS ? Math.ceil((rec.until - Date.now()) / 1000) : 0;
}

function recordFail(key) {
  const now = Date.now();
  const rec = loginFails.get(key) || { count: 0, until: now + LOCK_MS };
  rec.count += 1;
  rec.until = now + LOCK_MS;
  loginFails.set(key, rec);
  if (loginFails.size > 5000) loginFails.clear();   // 防止内存无限增长
}

/* ========================= 业务处理 ========================= */
function validateCredentials(username, password) {
  if (!username) return '请填写昵称';
  if (username.length < 2 || username.length > 20) return '昵称长度需在 2–20 个字符之间';
  if (!password) return '请填写密码';
  if (password.length < 4) return '密码至少 4 位';
  if (password.length > 64) return '密码最长 64 位';
  return null;
}

async function handleRegister(req, res, body) {
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const err = validateCredentials(username, password);
  if (err) return fail(res, 400, err);

  const [exist] = await pool.query('SELECT id FROM users WHERE username = ?', [username]);
  if (exist.length) return fail(res, 409, '该昵称已被注册，请直接登录');

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);

  let userId;
  try {
    const [r] = await pool.query(
      'INSERT INTO users (username, password_hash, salt, created_at, last_login_at) VALUES (?, ?, ?, NOW(), NOW())',
      [username, hash, salt]
    );
    userId = r.insertId;
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 409, '该昵称已被注册，请直接登录');
    throw e;
  }

  const { token, cookie } = await createSession(userId, req);
  await pool.query('INSERT INTO login_logs (user_id, username, action, ip) VALUES (?, ?, ?, ?)',
    [userId, username, 'register', clientIp(req)]);

  ok(res, { token, user: { id: userId, nick: username } }, { 'Set-Cookie': cookie });
}

async function handleLogin(req, res, body) {
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) return fail(res, 400, '请填写昵称和密码');

  const key = lockKey(req, username);
  const wait = lockedSeconds(key);
  if (wait > 0) {
    return fail(res, 429, '密码错误次数过多，请 ' + Math.ceil(wait / 60) + ' 分钟后再试');
  }

  const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
  const row = rows[0];

  if (!row || !verifyPassword(password, row.salt, row.password_hash)) {
    recordFail(key);
    await pool.query('INSERT INTO login_logs (user_id, username, action, ip) VALUES (?, ?, ?, ?)',
      [row ? row.id : null, username, 'login-failed', clientIp(req)]);
    return fail(res, 401, '昵称或密码不正确');
  }

  loginFails.delete(key);
  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [row.id]);
  await pool.query('INSERT INTO login_logs (user_id, username, action, ip) VALUES (?, ?, ?, ?)',
    [row.id, row.username, 'login', clientIp(req)]);

  const { token, cookie } = await createSession(row.id, req);
  ok(res, { token, user: { id: row.id, nick: row.username } }, { 'Set-Cookie': cookie });
}

async function handleLogout(req, res) {
  const token = readToken(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token = ?', [token]);
  ok(res, {}, { 'Set-Cookie': 'sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0' });
}

async function handleMe(req, res) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');
  ok(res, {
    user: {
      id: s.user.id,
      nick: s.user.username,
      created_at: s.user.created_at instanceof Date ? s.user.created_at.toISOString() : s.user.created_at
    }
  });
}

async function handleListProgress(req, res) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');

  const [rows] = await pool.query(
    `SELECT unit_key AS \`key\`, textbook, grade, theme, score,
            DATE_FORMAT(updated_at, '%Y-%m-%d') AS date
       FROM progress
      WHERE user_id = ?
      ORDER BY updated_at ASC`,
    [s.user.id]
  );
  ok(res, { items: rows });
}

async function handleSaveProgress(req, res) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');

  const body = await readBody(req);
  const unitKey = String(body.unit_key || '').trim();
  if (!unitKey) return fail(res, 400, '缺少 unit_key');
  const score = Math.max(0, Math.min(100, Number(body.score) || 0));

  await pool.query(
    `INSERT INTO progress (user_id, unit_key, textbook, grade, theme, score, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE
       textbook   = VALUES(textbook),
       grade      = VALUES(grade),
       theme      = VALUES(theme),
       score      = GREATEST(score, VALUES(score)),
       updated_at = NOW()`,
    [s.user.id, unitKey, String(body.textbook || ''), String(body.grade || ''),
     String(body.theme || ''), score]
  );
  ok(res, { unit_key: unitKey, score });
}

/* ========================= 学习陪伴 AI ========================= */
/* 学情快照：本地直接算好返回，页面顶部那排指标不经过大模型 */
async function handleAiStudy(req, res, body) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');
  const study = await AI.collectStudy(pool, s.user.id, body && body.scope);
  ok(res, { study });
}

/* 学情检测报告：让模型读真实数据做诊断，失败自动退回本地规则 */
async function handleAiReport(req, res, body) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');

  const wait = AI.rateCheck(s.user.id);
  if (wait) return fail(res, 429, wait);

  const study = await AI.collectStudy(pool, s.user.id, body.scope);
  const ctx = await AI.collectLesson(pool, body.context);

  let report = null;
  try {
    const raw = await AI.onceChat(
      [
        { role: 'system', content: AI.REPORT_PROMPT },
        { role: 'user', content: AI.studyToPrompt(study) + (ctx ? '\n\n' + ctx : '') }
      ],
      { response_format: { type: 'json_object' }, temperature: 0.3, max_tokens: 1200 }
    );
    const clean = String(raw).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    report = AI.normalizeReport(JSON.parse(clean), study);
  } catch (e) {
    console.warn('[AI] 报告生成失败，使用本地兜底：' + e.message);
    report = AI.localReport(study);
  }

  ok(res, { report, study });
}

/* 流式对话 */
async function handleAiChat(req, res, body, s) {
  const wait = AI.rateCheck(s.user.id);
  if (wait) return fail(res, 429, wait);

  const message = String(body.message || '').trim().slice(0, 1200);
  if (!message) return fail(res, 400, '说点什么吧');

  let closed = false;
  req.on('close', () => { closed = true; });

  try {
    const study = await AI.collectStudy(pool, s.user.id, body.scope);
    const lessonText = await AI.collectLesson(pool, body.context);
    const history = await AI.loadHistory(pool, s.user.id, 8);

    const messages = [{ role: 'system', content: AI.systemPrompt(study, lessonText) }]
      .concat(history)
      .concat([{ role: 'user', content: message }]);

    await pool.query('INSERT INTO ai_messages (user_id, role, content) VALUES (?, ?, ?)',
      [s.user.id, 'user', message]);

    AI.sseStart(res);
    AI.sseSend(res, {
      type: 'meta',
      study: {
        hasData: study.hasData, done: study.done, total: study.total, avg: study.avg,
        weak: study.weak, nextUnit: study.nextUnit
      }
    });

    let text = '';
    try {
      text = await AI.streamChat(messages, (d) => {
        if (!closed) AI.sseSend(res, { type: 'delta', text: d });
      });
    } catch (e) {
      console.error('[AI] 流式对话失败：' + e.message);
      if (!closed) AI.sseSend(res, { type: 'error', message: '悦悦暂时连不上大脑：' + e.message.slice(0, 120) });
    }

    if (!closed) {
      AI.sseSend(res, { type: 'done' });
      res.end();
    }

    if (text) {
      await pool.query('INSERT INTO ai_messages (user_id, role, content) VALUES (?, ?, ?)',
        [s.user.id, 'assistant', text.slice(0, 8000)]);
    }
  } catch (e) {
    if (!res.headersSent) return fail(res, 500, e.message || 'AI 服务异常');
    try { AI.sseSend(res, { type: 'error', message: e.message || 'AI 服务异常' }); res.end(); } catch (_) { }
  }
}

async function handleAiHistory(req, res) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');
  const rows = await AI.loadHistory(pool, s.user.id, 20);
  ok(res, { messages: rows });
}

async function handleAiReset(req, res) {
  const s = await getSessionUser(req);
  if (!s) return fail(res, 401, '未登录');
  await pool.query('DELETE FROM ai_messages WHERE user_id = ?', [s.user.id]);
  ok(res, {});
}

/* ========================= 静态文件 ========================= */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

/* 静态资源缓存：key -> { mtimeMs, size, buf, gz, etag } */
const staticCache = new Map();
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml))/;

function getCached(filePath, stat) {
  const key = filePath;
  const hit = staticCache.get(key);
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit;

  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const etag = '"' + crypto.createHash('md5').update(buf).digest('hex').slice(0, 16) + '"';

  let gz = null;
  if (COMPRESSIBLE.test(type) && buf.length > 1024) {
    try { gz = zlib.gzipSync(buf, { level: 6 }); } catch (e) { gz = null; }
  }

  const entry = { mtimeMs: stat.mtimeMs, size: stat.size, buf, gz, etag, type };
  staticCache.set(key, entry);
  return entry;
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '' || rel === '/index.html') rel = '/' + HOME_FILE;
  if (rel.endsWith('/')) rel += HOME_FILE;

  const filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) return fail(res, 403, '禁止访问');

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 页面不存在：' + rel);
    }

    let entry;
    try { entry = getCached(filePath, stat); }
    catch (e) { return fail(res, 500, '读取文件失败'); }

    const isHtml = entry.type.startsWith('text/html');

    /* 命中浏览器缓存 → 304，连正文都不用传 */
    const inm = req.headers['if-none-match'];
    if (inm && inm.split(',').some(t => t.trim() === entry.etag)) {
      res.writeHead(304, {
        'ETag': entry.etag,
        'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=3600'
      });
      return res.end();
    }

    const acceptGz = (req.headers['accept-encoding'] || '').includes('gzip');
    const useGz = !!entry.gz && acceptGz;
    const body = useGz ? entry.gz : entry.buf;

    const headers = {
      'Content-Type': entry.type,
      'Content-Length': body.length,
      'ETag': entry.etag,
      'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=3600'
    };
    if (useGz) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    } else if (entry.gz) {
      headers['Vary'] = 'Accept-Encoding';
    }

    res.writeHead(200, headers);
    res.end(body);
  });
}

/* ========================= 教材内容接口 ========================= */
/* 年级 / 教材 / 单元清单（不含正文，用于首页下拉框） */
async function handleCurriculum(req, res) {
  const [textbooks] = await pool.query(
    'SELECT id, name, org, note FROM textbooks ORDER BY sort_order, id'
  );
  const [units] = await pool.query(
    `SELECT u.textbook_id, u.grade, u.term, u.unit_no, u.title, u.theme,
            COUNT(w.id) AS word_count
       FROM units u LEFT JOIN words w ON w.unit_id = u.id
      GROUP BY u.id
      ORDER BY u.grade, u.term, u.unit_no, u.textbook_id`
  );
  const [gradesCount] = await pool.query('SELECT COUNT(DISTINCT grade) AS n FROM units');
  ok(res, {
    gradeCount: gradesCount[0].n,
    textbooks,
    units: units.map(u => ({
      textbook: u.textbook_id,
      grade: u.grade,
      term: u.term,
      no: u.unit_no,
      title: u.title,
      theme: u.theme,
      wordCount: Number(u.word_count)
    }))
  });
}

/* 单个单元正文：词表 + 语法 */
async function handleLesson(req, res, query) {
  const textbook = String(query.get('textbook') || 'pep');
  const grade = Number(query.get('grade'));
  const no = Number(query.get('no'));
  const termRaw = query.get('term');
  const term = termRaw === null || termRaw === '' ? 0 : Number(termRaw);

  if (!grade || !no) return fail(res, 400, '缺少 grade / no 参数');

  const [uRows] = await pool.query(
    'SELECT id, textbook_id, grade, term, unit_no, title, theme FROM units ' +
    'WHERE textbook_id = ? AND grade = ? AND term = ? AND unit_no = ?',
    [textbook, grade, term, no]
  );
  if (!uRows.length) return fail(res, 404, '没有找到该单元');
  const unit = uRows[0];

  const [words] = await pool.query(
    'SELECT ord, word, ipa, zh, example FROM words WHERE unit_id = ? ORDER BY ord',
    [unit.id]
  );
  const [gs] = await pool.query(
    'SELECT title, explain_text, examples, quiz FROM grammars WHERE unit_id = ?',
    [unit.id]
  );

  const grammar = gs.length
    ? {
        title: gs[0].title,
        explain: gs[0].explain_text,
        examples: gs[0].examples || [],
        quiz: gs[0].quiz || {}
      }
    : null;

  ok(res, {
    unit: {
      key: textbook + '_' + grade + '_' + term + '_' + no,
      textbook,
      grade,
      term,
      no,
      title: unit.title,
      theme: unit.theme
    },
    words: words.map(w => ({ w: w.word, ipa: w.ipa, zh: w.zh, ex: w.example })),
    grammar
  });
}

/* 单元测验：按本单元词表 + 语法点动态出题，干扰项来自同年级真实词库 */
async function handleQuiz(req, res, query) {
  const textbook = String(query.get('textbook') || 'pep');
  const grade = Number(query.get('grade'));
  const no = Number(query.get('no'));
  const termRaw = query.get('term');
  const term = termRaw === null || termRaw === '' ? 0 : Number(termRaw);
  const size = Math.max(8, Math.min(24, Number(query.get('n')) || 16));

  if (!grade || !no) return fail(res, 400, '缺少 grade / no 参数');

  const [uRows] = await pool.query(
    'SELECT id, title, theme FROM units WHERE textbook_id = ? AND grade = ? AND term = ? AND unit_no = ?',
    [textbook, grade, term, no]
  );
  if (!uRows.length) return fail(res, 404, '没有找到该单元');
  const unit = uRows[0];

  const [words] = await pool.query(
    'SELECT word, ipa, zh, example FROM words WHERE unit_id = ? ORDER BY ord',
    [unit.id]
  );
  if (!words.length) return fail(res, 404, '该单元暂无词条，无法出题');

  const [gs] = await pool.query(
    'SELECT title, examples, quiz FROM grammars WHERE unit_id = ?',
    [unit.id]
  );

  const [poolRows] = await pool.query(
    'SELECT w.word, w.zh FROM words w JOIN units u ON u.id = w.unit_id ' +
    'WHERE u.textbook_id = ? AND u.grade = ? AND u.id <> ? LIMIT 1200',
    [textbook, grade, unit.id]
  );

  const questions = QUIZ.buildQuiz({
    words: words.map(w => ({ w: w.word, ipa: w.ipa, zh: w.zh, ex: w.example })),
    grammar: gs.length
      ? { title: gs[0].title, examples: gs[0].examples || [], quiz: gs[0].quiz || {} }
      : null,
    pool: poolRows.map(r => ({ w: r.word, zh: r.zh })),
    size
  });

  ok(res, {
    unit: {
      key: textbook + '_' + grade + '_' + term + '_' + no,
      textbook, grade, term, no,
      title: unit.title,
      theme: unit.theme
    },
    total: questions.length,
    questions
  });
}

/* ========================= 路由 ========================= */
const server = http.createServer(async (req, res) => {
  const t0 = process.hrtime.bigint();
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const { pathname } = url;
  const method = req.method.toUpperCase();

  /* 记录接口耗时，超过 300ms 打出来方便定位慢请求 */
  if (pathname.startsWith('/api/')) {
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      if (ms > 300) console.warn('[SLOW] ' + method + ' ' + pathname + ' ' + ms.toFixed(0) + 'ms');
    });
  }

  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);

  try {
    if (pathname === '/api/health' && method === 'GET') {
      const [[u]] = await pool.query('SELECT COUNT(*) AS n FROM users');
      const [[p]] = await pool.query('SELECT COUNT(*) AS n FROM progress');
      const [[w]] = await pool.query('SELECT COUNT(*) AS n FROM words');
      const [[un]] = await pool.query('SELECT COUNT(*) AS n FROM units');
      return ok(res, {
        status: 'up',
        driver: 'mysql',
        db: CFG.mysql.database,
        users: u.n,
        progress: p.n,
        units: un.n,
        words: w.n,
        uptime: Math.round(process.uptime()),
        time: new Date().toISOString()
      });
    }

    if (pathname === '/api/curriculum' && method === 'GET')
      return handleCurriculum(req, res);

    if (pathname === '/api/lesson' && method === 'GET')
      return handleLesson(req, res, url.searchParams);

    if (pathname === '/api/quiz' && method === 'GET')
      return handleQuiz(req, res, url.searchParams);

    /* 语音合成：手机浏览器没有英文音色时，前端改播这里返回的 MP3 */
    if (pathname === '/api/tts' && method === 'GET')
      return require('./tts').handleTts(req, res, url.searchParams);

    if (pathname === '/api/auth/register' && method === 'POST')
      return handleRegister(req, res, await readBody(req));

    if (pathname === '/api/auth/login' && method === 'POST')
      return handleLogin(req, res, await readBody(req));

    if (pathname === '/api/auth/logout' && method === 'POST')
      return handleLogout(req, res);

    if (pathname === '/api/auth/me' && method === 'GET')
      return handleMe(req, res);

    if (pathname === '/api/progress' && method === 'GET')
      return handleListProgress(req, res);

    if (pathname === '/api/progress' && method === 'POST')
      return handleSaveProgress(req, res);

    /* ---------- 学习陪伴 AI ---------- */
    if (pathname === '/api/ai/status' && method === 'GET')
      return ok(res, {
        available: !!CFG.ai.apiKey,
        name: '悦悦',
        model: CFG.ai.model,
        perMinute: CFG.ai.perMinute
      });

    if (pathname === '/api/ai/study' && method === 'POST')
      return handleAiStudy(req, res, await readBody(req));

    if (pathname === '/api/ai/report' && method === 'POST')
      return handleAiReport(req, res, await readBody(req));

    if (pathname === '/api/ai/history' && method === 'GET')
      return handleAiHistory(req, res);

    if (pathname === '/api/ai/reset' && method === 'POST')
      return handleAiReset(req, res);

    if (pathname === '/api/ai/chat' && method === 'POST') {
      const s = await getSessionUser(req);
      if (!s) return fail(res, 401, '登录后才能和悦悦聊天哦');
      return handleAiChat(req, res, await readBody(req), s);
    }

    return fail(res, 404, '接口不存在：' + method + ' ' + pathname);
  } catch (err) {
    console.error('[ERR]', method, pathname, err && (err.code || '') , err && err.message);
    return fail(res, 500, (err && err.message) || '服务器内部错误');
  }
});

/* 定期清理过期会话 */
setInterval(() => {
  pool.query('DELETE FROM sessions WHERE expires_at < NOW()')
    .catch((e) => console.warn('[WARN] 清理过期会话失败：' + e.message));
}, 60 * 60 * 1000).unref();

/* 启动 */
(async () => {
  try {
    await initDatabase();
    await seedCurriculum(pool);
  } catch (e) {
    console.error('');
    console.error('  [启动失败] 无法连接 MySQL：' + (e.code || '') + ' ' + e.message);
    console.error('  请检查 server/config.js 中的 host / port / user / password');
    console.error('');
    process.exit(1);
  }

  server.listen(PORT, () => {
    console.log('');
    console.log('  悦读英语后端已启动（MySQL）');
    console.log('  ---------------------------------');
    console.log('  访问地址 : http://localhost:' + PORT);
    console.log('  数据库   : ' + CFG.mysql.database + ' @ ' + CFG.mysql.host + ':' + CFG.mysql.port);
    console.log('  健康检查 : http://localhost:' + PORT + '/api/health');
    console.log('  停止服务 : Ctrl + C');
    console.log('');
  });
})();

/* 优雅退出：关掉监听、等在途请求结束、释放连接池 */
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n[EXIT] 收到 ' + signal + '，正在关闭服务…');

  const done = () => pool.end().catch(() => {}).then(() => {
    console.log('[EXIT] 已安全退出');
    process.exit(0);
  });

  server.close(done);
  /* 5 秒还没关完就强制退出，避免卡住 */
  setTimeout(() => { console.log('[EXIT] 超时，强制退出'); process.exit(0); }, 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
