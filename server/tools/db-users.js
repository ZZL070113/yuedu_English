#!/usr/bin/env node
/**
 * 查看用户数据（默认看线上 TiDB，--local 看本地开发库）
 *
 *   npm run db:users           # 线上（读 .env.remote）
 *   npm run db:users -- --local  # 本地（读 .env）
 *
 * TiDB 的 NOW() 是 UTC，这里统一转成北京时间再打印，免得看错 8 小时。
 */
const { readEnv, connOpts, openConnection } = require('./env');

const LOCAL = process.argv.includes('--local');
const FILE = LOCAL ? '.env' : (readEnv('.env.remote').exists ? '.env.remote' : '.env');

/**
 * 线上库的时间统一存 UTC（TiDB 的 NOW() 就是 UTC），这里 +8 转北京时间。
 * 2026-12-06 已把迁移过来的老数据也统一成 UTC，不再需要按 id 猜测时区。
 */
function bj(s) {
  if (!s) return '-';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return String(s);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ` +
         `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** 按显示宽度对齐（中文占 2 格） */
function width(s) {
  let w = 0;
  for (const ch of String(s)) w += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  return w;
}
function pad(s, n, right) {
  s = String(s);
  const gap = ' '.repeat(Math.max(0, n - width(s)));
  return right ? gap + s : s + gap;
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
  console.log(`配置：${p}　目标库：${vars.DB_NAME || '(未指定)'} @ ${vars.DB_HOST}:${vars.DB_PORT || 3306}\n`);

  const conn = await openConnection(connOpts(vars));
  try {
    const [users] = await conn.query(
      'SELECT id, username, created_at, last_login_at FROM users ORDER BY id'
    );
    console.log(`【用户】共 ${users.length} 人`);
    table(
      ['id', '昵称', '注册时间', '最近登录'],
      users.map((u) => [u.id, u.username, bj(u.created_at), bj(u.last_login_at)])
    );

    const [logs] = await conn.query(
      'SELECT id, username, action, ip, created_at FROM login_logs ORDER BY id DESC LIMIT 25'
    );
    console.log(`\n【最近 25 条访问记录】`);
    table(
      ['id', '昵称', '动作', 'IP', '时间(北京)'],
      logs.map((l) => [l.id, l.username, l.action, l.ip || '-', bj(l.created_at)])
    );

    const [pr] = await conn.query(
      `SELECT p.user_id, u.username, COUNT(*) n, MAX(p.updated_at) last
         FROM progress p LEFT JOIN users u ON u.id = p.user_id
        GROUP BY p.user_id, u.username ORDER BY n DESC`
    );
    console.log(`\n【学习进度】`);
    if (!pr.length) console.log('（暂无记录）');
    else table(
      ['用户id', '昵称', '已完成单元', '最近学习'],
      pr.map((r) => [r.user_id, r.username || '(已删除)', r.n, bj(r.last)])
    );
    console.log('');
  } finally {
    await conn.end().catch(() => {});
    process.exit(0);
  }
})().catch((e) => {
  console.error('查询失败：' + (e.code || '') + ' ' + e.message);
  process.exit(1);
});
