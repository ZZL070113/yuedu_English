/**
 * 教材库建表与灌数据（幂等）
 * 由 server.js 启动时调用；也可单独运行：node server/seed.js
 */
const fs = require('node:fs');
const path = require('node:path');

const DATA_FILE = path.join(__dirname, 'seed', 'curriculum.json');

const DDL = [
  `CREATE TABLE IF NOT EXISTS textbooks (
     id         VARCHAR(20) PRIMARY KEY,
     name       VARCHAR(60)  NOT NULL,
     org        VARCHAR(80)  NULL,
     note       VARCHAR(200) NULL,
     sort_order INT          NOT NULL DEFAULT 0
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS units (
     id          INT AUTO_INCREMENT PRIMARY KEY,
     textbook_id VARCHAR(20)  NOT NULL,
     grade       TINYINT      NOT NULL,
     term        TINYINT      NOT NULL DEFAULT 0,
     unit_no     TINYINT      NOT NULL,
     title       VARCHAR(120) NOT NULL,
     theme       VARCHAR(100) NOT NULL,
     UNIQUE KEY uk_tb_grade_term_no (textbook_id, grade, term, unit_no),
     CONSTRAINT fk_units_tb FOREIGN KEY (textbook_id) REFERENCES textbooks(id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS words (
     id      INT AUTO_INCREMENT PRIMARY KEY,
     unit_id INT         NOT NULL,
     ord     TINYINT     NOT NULL,
     word    VARCHAR(40) NOT NULL,
     ipa     VARCHAR(60) NULL,
     zh      VARCHAR(80) NULL,
     example VARCHAR(200) NULL,
     KEY idx_words_unit (unit_id),
     CONSTRAINT fk_words_unit FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  /* 注意：explain 是 MySQL 保留字，列名用 explain_text 规避，接口层再映射回 explain */
  `CREATE TABLE IF NOT EXISTS grammars (
     id           INT AUTO_INCREMENT PRIMARY KEY,
     unit_id      INT          NOT NULL,
     title        VARCHAR(120) NOT NULL,
     explain_text TEXT         NULL,
     examples     JSON         NULL,
     quiz         JSON         NULL,
     UNIQUE KEY uk_grammar_unit (unit_id),
     CONSTRAINT fk_grammar_unit FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS meta (
     k VARCHAR(40) PRIMARY KEY,
     v TEXT NULL
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

async function createTables(pool) {
  for (const sql of DDL) await pool.query(sql);
}

/* 表结构版本：改了 units 的列就 +1，旧表会被整体重建（教材表内只有种子数据） */
const SCHEMA_VERSION = '2';

async function migrateSchema(pool, log) {
  const [rows] = await pool.query("SELECT v FROM meta WHERE k = 'schema_version'");
  const cur = rows.length ? rows[0].v : null;
  if (cur === SCHEMA_VERSION) return;

  const [exists] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'units'"
  );
  if (exists[0].n > 0) {
    log('[SEED] 表结构升级（' + (cur || '1') + ' → ' + SCHEMA_VERSION + '），重建教材表…');
    await pool.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of ['grammars', 'words', 'units', 'textbooks', 'meta']) {
      await pool.query('DROP TABLE IF EXISTS `' + t + '`');
    }
    await pool.query('SET FOREIGN_KEY_CHECKS = 1');
  }
}

async function readSeedVersion(pool) {
  const [rows] = await pool.query("SELECT v FROM meta WHERE k = 'curriculum_version'");
  return rows.length ? rows[0].v : null;
}

async function seedCurriculum(pool, { force = false, log = console.log } = {}) {
  /* 顺序很重要：全新空库上 meta 还不存在，migrateSchema 会读 meta 而直接报
     ER_NO_SUCH_TABLE。所以先建一遍表 → 判断结构版本（可能整体 DROP）→ 再建一遍。 */
  await createTables(pool);
  await migrateSchema(pool, log);
  await createTables(pool);

  if (!fs.existsSync(DATA_FILE)) {
    log('[SEED] 未找到 curriculum.json，跳过。先运行：node server/seed/build.js');
    return { skipped: true };
  }

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  /* 版本号带内容指纹：改标题、改语法、改例句都会触发重灌，不用手动 --force */
  const fingerprint = require('node:crypto').createHash('md5')
    .update(JSON.stringify(data.units)).digest('hex').slice(0, 8);
  const version = String(data.version) + ':' + data.units.length + ':' +
    data.units.reduce((s, u) => s + u.words.length, 0) + ':' + fingerprint;

  const current = await readSeedVersion(pool);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM units');

  if (!force && current === version && n === data.units.length) {
    log('[SEED] 教材库已是最新（版本 ' + version + '，' + n + ' 个单元），跳过');
    return { skipped: true, version, units: n };
  }

  log('[SEED] 开始灌入教材数据（版本 ' + version + '）…');
  const conn = await pool.getConnection();
  let wordCount = 0;

  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('TRUNCATE TABLE words');
    await conn.query('TRUNCATE TABLE grammars');
    await conn.query('TRUNCATE TABLE units');
    await conn.query('TRUNCATE TABLE textbooks');
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    for (const tb of data.textbooks) {
      await conn.query(
        'INSERT INTO textbooks (id, name, org, note, sort_order) VALUES (?, ?, ?, ?, ?)',
        [tb.id, tb.name, tb.org, tb.note, tb.sort]
      );
    }

    /* 按教材逐本展开真实单元目录 */
    for (const unit of data.units) {
      const [r] = await conn.query(
        'INSERT INTO units (textbook_id, grade, term, unit_no, title, theme) VALUES (?, ?, ?, ?, ?, ?)',
        [unit.textbook, unit.grade, unit.term || 0, unit.no, unit.title || unit.theme, unit.theme]
      );
      const unitId = r.insertId;

      /* 批量插入单词 */
      if (unit.words.length) {
        const rows = unit.words.map((w, i) => [unitId, i + 1, w.w, w.ipa || '', w.zh || '', w.ex || '']);
        await conn.query(
          'INSERT INTO words (unit_id, ord, word, ipa, zh, example) VALUES ?',
          [rows]
        );
        wordCount += rows.length;
      }

      if (unit.grammar) {
        await conn.query(
          'INSERT INTO grammars (unit_id, title, explain_text, examples, quiz) VALUES (?, ?, ?, ?, ?)',
          [
            unitId,
            unit.grammar.title || '',
            unit.grammar.explain || '',
            JSON.stringify(unit.grammar.examples || []),
            JSON.stringify(unit.grammar.quiz || {})
          ]
        );
      }
    }

    await conn.query(
      'INSERT INTO meta (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)',
      ['curriculum_version', version]
    );
    await conn.query(
      'INSERT INTO meta (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)',
      ['schema_version', SCHEMA_VERSION]
    );

    await conn.commit();
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }

  log('[SEED] 完成：' + data.textbooks.length + ' 套教材 · ' +
    data.units.length + ' 个单元 · ' + wordCount + ' 条词条');
  return { skipped: false, version, wordCount };
}

module.exports = { seedCurriculum, createTables };

/* 允许单独执行 */
if (require.main === module) {
  const mysql = require('mysql2/promise');
  const CFG = require('./config');
  (async () => {
    const pool = mysql.createPool({ ...CFG.mysql, connectionLimit: 3 });
    try {
      await seedCurriculum(pool, { force: process.argv.includes('--force') });
    } catch (e) {
      console.error('[SEED] 失败：' + e.message);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  })();
}
