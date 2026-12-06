#!/usr/bin/env node
/**
 * 使用量统计（默认看线上 TiDB，--local 看本地库）
 *
 *   npm run db:stats            # 线上
 *   npm run db:stats -- --local # 本地
 *
 * 口径：
 *  - 注册人数 = users 表现存账号（已删的测试号不算）
 *  - 访问量 = login_logs 里的 register / login / login-failed，剔除内网与回环 IP
 *
 * 局限：教材阅读、发音、语法速查匿名可用，不写库，所以这里统计不到纯浏览。
 */
const { readEnv, connOpts, openConnection } = require('./env');

const LOCAL = process.argv.includes('--local');
const FILE = LOCAL ? '.env' : (readEnv('.env.remote').exists ? '.env.remote' : '.env');

/** 内网 / 回环 / 链路本地地址，不算外部访客 */
function isPrivate(ip) {
  if (!ip) return true;
  const s = String(ip).replace(/^::ffff:/i, '');
  if (s === '::1' || s === '127.0.0.1' || s === 'localhost') return true;
  if (/^127\./.test(s)) return true;
  if (/^10\./.test(s)) return true;
  if (/^192\.168\./.test(s)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(s)) return true;
  if (/^169\.254\./.test(s)) return true;
  return false;
}

/** '2026-12-06 08:54:35' (UTC) → '2026-12-06' (北京) */
function bjDay(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return '(未知)';
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + 8 * 3600e3)
    .toISOString().slice(0, 10);
}
function bjMin(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return '-';
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + 8 * 3600e3);
  return t.toISOString().slice(0, 16).replace('T', ' ');
}
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

function width(s) {
  let w = 0;
  for (const ch of String(s)) w += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  return w;
}
function pad(s, n, right) {
  s = String(s);
  return (right ? ' '.repeat(Math.max(0, n - width(s))) : '') + s +
         (right ? '' : ' '.repeat(Math.max(0, n - width(s))));
}
function table(headers, rows) {
  const w = headers.map((h, i) => Math.max(width(h), ...rows.map((r) => width(r[i] ?? ''))));
  const line = (cells, right) => cells.map((c, i) => pad(c ?? '', w[i], right && i > 0)).join('  ');
  console.log(line(headers));
  console.log(w.map((n) => '-'.repeat(n)).join('  '));
  for (const r of rows) console.log(line(r, true));
}

(async () => {
  const { path: p, vars } = readEnv(FILE);
  if (!vars.DB_HOST) {
    console.error(`未找到配置文件 ${p}，请先填写 DB_HOST 等连接信息。`);
    process.exit(1);
  }
  console.log(`配置：${p}　目标库：${vars.DB_NAME || '(未指定)'}\n`);

  const conn = await openConnection(connOpts(vars));
  try {
    const [users] = await conn.query('SELECT id, username, created_at FROM users');
    const [logs] = await conn.query(
      'SELECT username, action, ip, created_at FROM login_logs ORDER BY created_at'
    );
    const [progress] = await conn.query(
      'SELECT p.user_id, u.username, p.unit_key, p.updated_at FROM progress p LEFT JOIN users u ON u.id = p.user_id'
    );

    const realNames = new Set(users.map((u) => u.username));
    const ext = logs.filter((l) => !isPrivate(l.ip));

    /* ---------- 按天聚合 ---------- */
    const byDay = new Map();
    const slot = (d) => {
      if (!byDay.has(d)) byDay.set(d, { reg: 0, ok: 0, fail: 0, ips: new Set(), names: new Set() });
      return byDay.get(d);
    };
    // 注册：只算现存账号
    for (const u of users) slot(bjDay(u.created_at)).reg++;
    // 登录：注册成功的行 action 是 register，不算登录次数
    for (const l of logs) {
      const b = slot(bjDay(l.created_at));
      if (l.action === 'login') b.ok++;
      else if (l.action === 'login-failed') b.fail++;
      if (!isPrivate(l.ip)) {
        b.ips.add(String(l.ip).replace(/^::ffff:/i, ''));
        if (realNames.has(l.username)) b.names.add(l.username);
      }
    }

    const days = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 14);
    const allExtIps = new Set(ext.map((l) => String(l.ip).replace(/^::ffff:/i, '')));

    console.log('【总览】');
    console.log(`  注册用户总数        ${users.length} 人`);
    console.log(`  今日新增注册        ${users.filter((u) => bjDay(u.created_at) === today()).length} 人`);
    console.log(`  外部独立 IP（累计） ${allExtIps.size} 个`);
    console.log(`  外部独立 IP（今日） ${[...byDay.entries()].filter(([d]) => d === today())
      .reduce((n, [, b]) => n + b.ips.size, 0)} 个`);
    console.log(`  学习进度记录        ${progress.length} 条`);

    console.log('\n【按天】日期为北京时间，"外来人"= 有注册账号的非本机 IP');
    table(
      ['日期', '新注册', '登录成功', '登录失败', '外部IP', '外来人'],
      days.map(([d, b]) => [d, b.reg, b.ok, b.fail, b.ips.size, b.names.size])
    );
    if (!days.length) console.log('（还没有任何记录）');

    if (progress.length) {
      const per = new Map();
      for (const r of progress) {
        const k = r.username || '(已删除)';
        const v = per.get(k) || { n: 0, last: '' };
        v.n++;
        if (String(r.updated_at) > v.last) v.last = String(r.updated_at);
        per.set(k, v);
      }
      console.log('\n【学习活跃度】');
      table(
        ['昵称', '完成单元', '最近学习'],
        [...per.entries()].sort((a, b) => b[1].n - a[1].n)
          .map(([name, v]) => [name, v.n, bjMin(v.last)])
      );
    }

    console.log('\n说明：只统计「注册 / 登录」行为。匿名浏览教材、听发音、查语法不写库，看不到。');
    console.log('');
  } finally {
    await conn.end().catch(() => {});
    process.exit(0);
  }
})().catch((e) => {
  console.error('查询失败：' + (e.code || '') + ' ' + e.message);
  process.exit(1);
});
