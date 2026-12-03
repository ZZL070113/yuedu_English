/**
 * 数据库结构定义（全部幂等）
 * server.js 启动时、迁移工具执行时共用同一份 DDL，避免两处不一致。
 */

const AI = require('./ai');

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
     id            INT AUTO_INCREMENT PRIMARY KEY,
     username      VARCHAR(50)  NOT NULL,
     password_hash CHAR(128)    NOT NULL,
     salt          CHAR(32)     NOT NULL,
     created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
     last_login_at DATETIME     NULL,
     UNIQUE KEY uk_username (username)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sessions (
     token      CHAR(64) PRIMARY KEY,
     user_id    INT      NOT NULL,
     created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     expires_at DATETIME NOT NULL,
     KEY idx_sessions_user (user_id),
     KEY idx_sessions_exp (expires_at),
     CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS progress (
     id         INT AUTO_INCREMENT PRIMARY KEY,
     user_id    INT          NOT NULL,
     unit_key   VARCHAR(64)  NOT NULL,
     textbook   VARCHAR(100) NULL,
     grade      VARCHAR(50)  NULL,
     theme      VARCHAR(100) NULL,
     score      INT          NOT NULL DEFAULT 0,
     updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uk_user_unit (user_id, unit_key),
     KEY idx_progress_user (user_id),
     CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS login_logs (
     id         INT AUTO_INCREMENT PRIMARY KEY,
     user_id    INT         NULL,
     username   VARCHAR(50) NULL,
     action     VARCHAR(20) NOT NULL,
     ip         VARCHAR(64) NULL,
     created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
     KEY idx_logs_user (user_id)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

/* 按外键依赖顺序：users 必须在 sessions / progress / ai_messages 之前 */
const USER_TABLES = ['users', 'sessions', 'progress', 'login_logs', 'ai_messages'];

async function ensureSchema(pool) {
  for (const sql of DDL) await pool.query(sql);
  await AI.ensureTable(pool);
}

module.exports = { ensureSchema, USER_TABLES };
