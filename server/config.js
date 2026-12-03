/**
 * 数据库与服务器配置
 * 云端部署：全部走平台环境变量（README「部署到 Render」一节）
 * 本地开发：可写 .env 文件（已被 git 忽略），或直接用下面的默认值
 */

/* 极简 .env 加载（零依赖）：只在本地存在 .env 时生效，已存在的环境变量优先 */
const fs = require('node:fs');
const path = require('node:path');
(function loadEnvFile() {
  const file = path.join(__dirname, '..', '.env');
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of raw.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i < 1) continue;
    const k = s.slice(0, i).trim();
    let v = s.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!(k in process.env)) process.env[k] = v;
  }
})();

const MYSQL_SSL = String(process.env.DB_SSL || '').toLowerCase() === 'true';

module.exports = {
  mysql: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || 'root',
    database: process.env.DB_NAME || 'EnglishUser',
    /* MySQL 8 默认 caching_sha2_password：本地回环连接需要允许取公钥，否则握手直接失败 */
    allowPublicKeyRetrieval: true,
    /* 托管数据库多半强制 TLS；托管商自带证书链，这里不校验 CA */
    ssl: MYSQL_SSL ? { minVersion: 'TLSv1.2', rejectUnauthorized: false } : undefined,
    /* 免费数据库常会自动休眠，首次连接给足时间 */
    connectTimeout: 20000,
    /* 是否允许启动时自行 CREATE DATABASE（托管库通常不给这个权限） */
    autoCreate: String(process.env.DB_AUTO_CREATE || 'true').toLowerCase() !== 'false'
  },

  /* DeepSeek 大模型（学习陪伴 AI） */
  ai: {
    baseUrl: process.env.AI_BASE_URL || 'https://api.deepseek.com/v1',
    /* 密钥只从环境变量读，禁止写死在代码里 */
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    model: process.env.AI_MODEL || 'deepseek-chat',
    timeoutMs: 60000,
    /* 单用户频率限制：每分钟 N 次、每天 N 次，防止 key 被刷爆 */
    perMinute: 12,
    perDay: 300
  },
  port: Number(process.env.PORT) || 3000,
  sessionDays: 7,
  homeFile: '悦读英语.html'
};
