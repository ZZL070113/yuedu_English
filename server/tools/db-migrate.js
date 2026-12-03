/**
 * 把本地 MySQL 的用户数据搬到托管库
 *
 * 源   ：.env         （本地）
 * 目标 ：.env.remote  （托管库）
 *
 * 用法：
 *   node server/tools/db-migrate.js            # 全量复制（目标库用户表必须为空）
 *   node server/tools/db-migrate.js --force    # 目标库已有数据也继续（按主键覆盖）
 *   node server/tools/db-migrate.js --dry-run  # 只统计，不写入
 *
 * 说明：
 * - 只搬业务数据 5 张表；教材表由应用启动时 seed 自动重建，不搬。
 * - 保留原始 id，外键关系不会断。
 * - 可重复执行，已存在的行按主键/唯一键覆盖，不会产生重复。
 */

const mysql = require('mysql2/promise');
const { readEnv, connOpts, openConnection } = require('./env');

const SRC_FILE = '.env';
const DST_FILE = '.env.remote';
const TABLES = ['users', 'sessions', 'progress', 'login_logs', 'ai_messages'];
const BATCH = 200;

const argv = process.argv.slice(2);
const FORCE = argv.includes('--force');
const DRY = argv.includes('--dry-run');

function log(s) { console.log(s); }

function upsertSql(table, cols) {
  const list = cols.map(c => '`' + c + '`').join(', ');
  const updatable = cols.filter(c => c !== 'id');
  const sets = updatable.map(c => '`' + c + '` = VALUES(`' + c + '`)').join(', ');
  return 'INSERT INTO `' + table + '` (' + list + ') VALUES ?' +
    (sets ? ' ON DUPLICATE KEY UPDATE ' + sets : ' ON DUPLICATE KEY UPDATE `' + cols[0] + '` = `' + cols[0] + '`');
}

(async () => {
  const srcEnv = readEnv(SRC_FILE);
  const dstEnv = readEnv(DST_FILE);
  if (!dstEnv.exists) {
    console.error('\n找不到 ' + DST_FILE + '，先复制 .env.remote.example 并填好托管库信息。\n');
    process.exit(1);
  }

  const srcOpts = connOpts(srcEnv.vars);
  const dstOpts = connOpts(dstEnv.vars);

  log('\n源   : ' + srcOpts.host + ':' + srcOpts.port + '/' + srcOpts.database);
  log('目标 : ' + dstOpts.host + ':' + dstOpts.port + '/' + dstOpts.database);
  if (DRY) log('模式 : 预演（不写入）');

  if (srcOpts.host === dstOpts.host && srcOpts.port === dstOpts.port && srcOpts.database === dstOpts.database) {
    console.error('\n源库和目标库是同一个，停止。检查 .env 和 .env.remote 的 DB_HOST/DB_PORT/DB_NAME。\n');
    process.exit(1);
  }

  const src = await mysql.createConnection(srcOpts);
  const dst = await openConnection(dstOpts);

  try {
    log('\n[1] 目标库建表（幂等）');
    const dstPool = mysql.createPool(dstOpts);
    try { await require('../schema').ensureSchema(dstPool); }
    finally { await dstPool.end(); }

    log('\n[2] 检查目标库是否已有用户数据');
    const [[cnt]] = await dst.query('SELECT COUNT(*) n FROM users');
    if (cnt.n > 0 && !FORCE) {
      console.error('  目标库 users 已有 ' + cnt.n + ' 行，为避免 id 错乱已中止。');
      console.error('  确认要覆盖就加 --force（按主键覆盖，不会删除多余行）。\n');
      process.exit(1);
    }
    log('  users 现有 ' + cnt.n + ' 行' + (cnt.n > 0 ? '，--force 覆盖模式' : '，可以导入'));

    log('\n[3] 复制数据');
    let total = 0;
    for (const table of TABLES) {
      let rows;
      try {
        [rows] = await src.query('SELECT * FROM `' + table + '`');
      } catch (e) {
        log('  ' + table.padEnd(12) + ' 源库没有这张表，跳过');
        continue;
      }
      if (!rows.length) {
        log('  ' + table.padEnd(12) + ' 0 行，跳过');
        continue;
      }

      const cols = Object.keys(rows[0]);
      const values = rows.map(r => cols.map(c => r[c]));

      if (DRY) {
        log('  ' + table.padEnd(12) + values.length + ' 行（预演，未写入）');
        total += values.length;
        continue;
      }

      const sql = upsertSql(table, cols);
      for (let i = 0; i < values.length; i += BATCH) {
        await dst.query(sql, [values.slice(i, i + BATCH)]);
      }
      log('  ' + table.padEnd(12) + values.length + ' 行 已写入');
      total += values.length;
    }

    log('\n[4] 校验');
    for (const table of TABLES) {
      try {
        const [[a]] = await src.query('SELECT COUNT(*) n FROM `' + table + '`');
        const [[b]] = await dst.query('SELECT COUNT(*) n FROM `' + table + '`');
        const ok = a.n === b.n;
        log('  ' + table.padEnd(12) + '源 ' + String(a.n).padStart(3) + ' / 目标 ' + String(b.n).padStart(3) + (ok ? '  OK' : '  不一致'));
      } catch { /* 源库没这张表 */ }
    }

    log('\n完成，共 ' + total + ' 行。\n');
    log('下一步：把 .env.remote 里的 DB_HOST / DB_PORT / DB_USER / DB_PASS / DB_NAME / DB_SSL');
    log('填进 Render 的环境变量，再补一个 DEEPSEEK_API_KEY。\n');
  } finally {
    await src.end().catch(() => {});
    await dst.end().catch(() => {});
  }

  /* mysql2 在部分环境下会留下不释放的句柄，显式退出，避免命令行挂着不动 */
  process.exit(0);
})().catch(e => {
  console.error('\n迁移失败：' + (e.code || '') + ' ' + e.message + '\n');
  process.exit(1);
});
