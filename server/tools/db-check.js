/**
 * 远程数据库连通性检查 + 建表
 *
 * 用法：
 *   node server/tools/db-check.js               # 读 .env.remote
 *   node server/tools/db-check.js .env.other    # 指定配置文件
 *   node server/tools/db-check.js --no-schema   # 只测连接，不建表
 */

const mysql = require('mysql2/promise');
const path = require('node:path');
const { readEnv, connOpts, mask, openConnection } = require('./env');

const argv = process.argv.slice(2);
const file = argv.find(a => !a.startsWith('--')) || '.env.remote';
const withSchema = !argv.includes('--no-schema');

(async () => {
  const env = readEnv(file);
  if (!env.exists) {
    console.error('\n找不到配置文件：' + env.path);
    console.error('先复制 .env.remote.example 为 .env.remote，填入托管库的连接信息。\n');
    process.exit(1);
  }

  const opts = connOpts(env.vars);
  console.log('\n配置文件 : ' + path.basename(env.path));
  console.log('目标地址 : ' + opts.host + ':' + opts.port);
  console.log('账号     : ' + mask(opts).user + '  SSL: ' + (opts.ssl ? '开' : '关'));
  console.log('库名     : ' + (opts.database || '(未指定)'));

  let conn;
  try {
    conn = await openConnection(opts);
  } catch (e) {
    console.error('\n连接失败：' + (e.code || '') + ' ' + e.message);
    if (/HANDSHAKE|SSL|TLS|certificate/i.test(e.message)) {
      console.error('提示：托管库大多强制 TLS，把配置里的 DB_SSL 改成 true 再试。');
    }
    if (e.code === 'ER_BAD_DB_ERROR') {
      console.error('提示：这个库不存在。在控件的 SQL 编辑器里执行 CREATE DATABASE `' + opts.database + '`; 或用自带库名。');
    }
    if (/Access denied/i.test(e.message)) {
      console.error('提示：用户名或密码不对。TiDB Cloud 的用户名带数字前缀，形如 3xxxxxx.root，不能只写 root。');
    }
    console.error('');
    process.exit(1);
  }

  try {
    const [[ver]] = await conn.query('SELECT VERSION() v, DATABASE() db');
    console.log('\n连接成功');
    console.log('  服务版本 : ' + ver.v);
    console.log('  当前库   : ' + ver.db);

    if (withSchema) {
      const realPool = mysql.createPool(opts);
      try {
        await require('../schema').ensureSchema(realPool);
      } finally {
        await realPool.end();
      }
      console.log('  数据表   : 已就绪（幂等，不会动已有数据）');
    }

    const [tables] = await conn.query('SHOW TABLES');
    const names = tables.map(r => Object.values(r)[0]);
    console.log('  现有表   : ' + (names.length ? names.join(', ') : '(空)'));

    for (const t of ['users', 'sessions', 'progress', 'login_logs', 'ai_messages']) {
      if (!names.includes(t)) continue;
      const [[c]] = await conn.query('SELECT COUNT(*) n FROM `' + t + '`');
      console.log('  ' + t.padEnd(12) + ' ' + c.n + ' 行');
    }
    console.log('\n可以执行迁移了：node server/tools/db-migrate.js\n');
  } finally {
    await conn.end().catch(() => {});
  }
  process.exit(0);
})().catch(e => {
  console.error('\n检查中断：' + e.message + '\n');
  process.exit(1);
});
