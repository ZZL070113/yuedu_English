/**
 * 读取 .env 风格文件的工具（不写入 process.env，方便同时读两份配置）
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

function parseEnv(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return {}; }
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i < 1) continue;
    let v = s.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[s.slice(0, i).trim()] = v;
  }
  return out;
}

/** file: '.env' / '.env.remote' 等相对项目根的文件名，也接受绝对路径 */
function readEnv(file) {
  const p = path.isAbsolute(file) ? file : path.join(ROOT, file);
  return { path: p, exists: fs.existsSync(p), vars: parseEnv(p) };
}

/** 组装 mysql2 连接参数 */
function connOpts(vars) {
  if (!vars.DB_HOST) throw new Error('缺少 DB_HOST，请检查配置文件');
  const ssl = String(vars.DB_SSL || '').toLowerCase() === 'true';
  return {
    host: vars.DB_HOST,
    port: Number(vars.DB_PORT) || 3306,
    user: vars.DB_USER || 'root',
    password: vars.DB_PASS || '',
    database: vars.DB_NAME || undefined,
    connectTimeout: 20000,
    charset: 'utf8mb4_unicode_ci',
    /* 托管库的证书链校验对脚本没意义，统一放宽 */
    ssl: ssl ? { minVersion: 'TLSv1.2', rejectUnauthorized: false } : undefined,
    allowPublicKeyRetrieval: true,
    /* 读出来是字符串，避免时区二次转换 */
    dateStrings: true
  };
}

function mask(o) {
  return Object.assign({}, o, { password: o.password ? '***' : '(空)' });
}

/**
 * 连接；目标库还不存在时先建库再连（托管库没权限就报明确错误）
 */
async function openConnection(opts) {
  const mysql = require('mysql2/promise');
  try {
    return await mysql.createConnection(opts);
  } catch (e) {
    if (e.code !== 'ER_BAD_DB_ERROR' || !opts.database) throw e;
    const boot = await mysql.createConnection(Object.assign({}, opts, { database: undefined }));
    try {
      await boot.query(
        'CREATE DATABASE IF NOT EXISTS `' + opts.database + '` ' +
        'DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
      );
      console.log('已自动创建数据库：' + opts.database);
    } catch (err) {
      err.message = '数据库 ' + opts.database + ' 不存在，且当前账号无建库权限（' + (err.code || err.message) +
        '）。请在托管平台控制台手动建库后重试。';
      throw err;
    } finally {
      await boot.end().catch(() => {});
    }
    return await mysql.createConnection(opts);
  }
}

module.exports = { readEnv, connOpts, mask, openConnection, ROOT };
