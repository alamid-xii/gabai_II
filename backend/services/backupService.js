import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import archiver from 'archiver';
import { sequelize } from '../models/db.js';

const BACKEND_ROOT = fileURLToPath(new URL('../', import.meta.url));
export const BACKUP_DIR = path.join(BACKEND_ROOT, 'backups');
const PUBLIC_UPLOADS_DIR = path.join(BACKEND_ROOT, 'public', 'uploads');
const EXTRA_UPLOADS_DIR = path.join(BACKEND_ROOT, 'uploads');
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+\.(sql|zip)$/;

function formatTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function escapeSqlString(str) {
  return `'${String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\x1a/g, '\\Z')}'`;
}

function formatSqlDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `'${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}'`;
}

function escapeSqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'NULL' : formatSqlDate(value);
  if (Buffer.isBuffer(value)) return `0x${value.toString('hex')}`;
  if (typeof value === 'object') return escapeSqlString(JSON.stringify(value));
  return escapeSqlString(value);
}

async function getDirectorySizeBytes(dirPath) {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += await getDirectorySizeBytes(fullPath);
      } else if (entry.isFile()) {
        const stat = await fs.stat(fullPath).catch(() => null);
        if (stat) total += stat.size;
      }
    }
    return total;
  } catch {
    return 0;
  }
}

export function resolveSafeBackupPath(filename) {
  const clean = path.basename(String(filename || '').trim());
  if (!clean || !SAFE_FILENAME_RE.test(clean)) {
    throw Object.assign(new Error('Invalid backup filename'), { status: 400 });
  }
  const fullPath = path.join(BACKUP_DIR, clean);
  if (!fullPath.startsWith(BACKUP_DIR)) {
    throw Object.assign(new Error('Invalid backup path'), { status: 400 });
  }
  return { filename: clean, fullPath };
}

export async function listSavedBackups() {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const entries = await fs.readdir(BACKUP_DIR, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !SAFE_FILENAME_RE.test(entry.name)) continue;
    const fullPath = path.join(BACKUP_DIR, entry.name);
    const stat = await fs.stat(fullPath).catch(() => null);
    if (!stat) continue;
    files.push({
      filename: entry.name,
      type: entry.name.endsWith('.zip') ? 'full' : 'sql',
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    });
  }
  return files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getBackupSummary() {
  const [[dbRow]] = await sequelize.query('SELECT DATABASE() AS dbName');
  const dbName = dbRow?.dbName || process.env.DB_NAME || 'backend';
  const [tableRows] = await sequelize.query(
    `SELECT TABLE_NAME AS tableName, TABLE_ROWS AS approxRows
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
     ORDER BY TABLE_NAME ASC`,
    { replacements: [dbName] }
  );

  let totalRows = 0;
  for (const t of tableRows || []) {
    try {
      const [[cnt]] = await sequelize.query(`SELECT COUNT(*) AS c FROM \`${String(t.tableName).replace(/`/g, '')}\``);
      totalRows += Number(cnt?.c) || 0;
    } catch {
      totalRows += Number(t.approxRows) || 0;
    }
  }

  const [publicUploadsBytes, extraUploadsBytes, backups] = await Promise.all([
    getDirectorySizeBytes(PUBLIC_UPLOADS_DIR),
    getDirectorySizeBytes(EXTRA_UPLOADS_DIR),
    listSavedBackups(),
  ]);

  return {
    dbName,
    tableCount: (tableRows || []).length,
    totalRows,
    uploadsSizeBytes: publicUploadsBytes + extraUploadsBytes,
    backups,
  };
}

export async function generateSqlDump() {
  const [[dbRow]] = await sequelize.query('SELECT DATABASE() AS dbName');
  const dbName = dbRow?.dbName || process.env.DB_NAME || 'backend';
  const [tablesResult] = await sequelize.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
  const tableNames = (tablesResult || [])
    .map((row) => Object.values(row)[0])
    .filter(Boolean)
    .sort();

  const chunks = [
    '-- ============================================================\n',
    '-- GabAI Academic Portal — MySQL Database Backup\n',
    `-- Database: ${dbName}\n`,
    `-- Generated At: ${new Date().toISOString()}\n`,
    `-- Tables: ${tableNames.length}\n`,
    '-- ============================================================\n\n',
    'SET NAMES utf8mb4;\n',
    'SET FOREIGN_KEY_CHECKS = 0;\n',
    "SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';\n\n",
  ];

  let totalRows = 0;

  for (const tableName of tableNames) {
    const safeTable = String(tableName).replace(/`/g, '``');
    const [[createRow]] = await sequelize.query(`SHOW CREATE TABLE \`${safeTable}\``);
    const createSql = createRow?.['Create Table'] || Object.values(createRow || {})[1];
    if (!createSql) continue;

    chunks.push(`-- ------------------------------------------------------------\n`);
    chunks.push(`-- Table structure for \`${safeTable}\`\n`);
    chunks.push(`-- ------------------------------------------------------------\n`);
    chunks.push(`DROP TABLE IF EXISTS \`${safeTable}\`;\n`);
    chunks.push(`${createSql};\n\n`);

    const [rows] = await sequelize.query(`SELECT * FROM \`${safeTable}\``);
    if (rows && rows.length > 0) {
      totalRows += rows.length;
      const columns = Object.keys(rows[0]);
      const colList = columns.map((c) => `\`${String(c).replace(/`/g, '``')}\``).join(', ');
      const batchSize = 100;

      chunks.push(`-- Dumping ${rows.length} row(s) for \`${safeTable}\`\n`);
      for (let i = 0; i < rows.length; i += batchSize) {
        const batch = rows.slice(i, i + batchSize);
        const valuesSql = batch
          .map((row) => `(${columns.map((col) => escapeSqlValue(row[col])).join(', ')})`)
          .join(',\n  ');
        chunks.push(`INSERT INTO \`${safeTable}\` (${colList}) VALUES\n  ${valuesSql};\n`);
      }
      chunks.push('\n');
    }
  }

  chunks.push('SET FOREIGN_KEY_CHECKS = 1;\n');
  chunks.push(`-- End of backup (${tableNames.length} tables, ${totalRows} rows)\n`);

  return {
    sql: chunks.join(''),
    dbName,
    tableCount: tableNames.length,
    rowCount: totalRows,
  };
}

export async function createSqlSnapshot(prefix = 'gabai_db_backup') {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const dump = await generateSqlDump();
  const filename = `${prefix}_${formatTimestamp()}.sql`;
  const fullPath = path.join(BACKUP_DIR, filename);
  await fs.writeFile(fullPath, dump.sql, 'utf8');
  const stat = await fs.stat(fullPath);
  return {
    filename,
    fullPath,
    sizeBytes: stat.size,
    ...dump,
  };
}

export async function streamFullZipBackup(res) {
  const dump = await generateSqlDump();
  const timestamp = formatTimestamp();
  const filename = `gabai_full_backup_${timestamp}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const archive = archiver('zip', { zlib: { level: 6 } });
  const donePromise = new Promise((resolve, reject) => {
    archive.on('error', reject);
    res.on('close', resolve);
    res.on('finish', resolve);
  });

  archive.pipe(res);

  const manifest = {
    generator: 'GabAI Backup Service',
    createdAt: new Date().toISOString(),
    database: dump.dbName,
    tableCount: dump.tableCount,
    rowCount: dump.rowCount,
    contents: [
      'database.sql — Full MySQL schema and data dump',
      'uploads/ — Student documents, campus panoramas, and voiceover audio files',
    ],
  };

  archive.append(dump.sql, { name: 'database.sql' });
  archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });

  if (fsSync.existsSync(PUBLIC_UPLOADS_DIR)) {
    archive.directory(PUBLIC_UPLOADS_DIR, 'uploads');
  }
  if (fsSync.existsSync(EXTRA_UPLOADS_DIR)) {
    archive.directory(EXTRA_UPLOADS_DIR, 'extra_uploads');
  }

  await archive.finalize();
  await donePromise;

  return {
    filename,
    dbName: dump.dbName,
    tableCount: dump.tableCount,
    rowCount: dump.rowCount,
  };
}

export function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '-' && next === '-' && (sql[i + 2] === ' ' || sql[i + 2] === '\t' || sql[i + 2] === '\r' || sql[i + 2] === '\n' || sql[i + 2] === '-')) {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === '#') {
        inLineComment = true;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i++;
        continue;
      }
    }

    if (inSingle) {
      current += ch;
      if (ch === '\\' && next !== undefined) {
        current += next;
        i++;
      } else if (ch === "'" && next === "'") {
        current += next;
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      current += ch;
      if (ch === '\\' && next !== undefined) {
        current += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (inBacktick) {
      current += ch;
      if (ch === '`') inBacktick = false;
      continue;
    }

    if (ch === "'") { inSingle = true; current += ch; continue; }
    if (ch === '"') { inDouble = true; current += ch; continue; }
    if (ch === '`') { inBacktick = true; current += ch; continue; }

    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      continue;
    }

    current += ch;
  }

  const trailing = current.trim();
  if (trailing) statements.push(trailing);
  return statements;
}

const ALLOWED_SQL_STATEMENT_RE = /^(?:SET\s+(?:NAMES|FOREIGN_KEY_CHECKS|SQL_MODE|TIME_ZONE|CHARACTER_SET_CLIENT|CHARACTER_SET_RESULTS|COLLATION_CONNECTION|SQL_NOTES|UNIQUE_CHECKS|AUTOCOMMIT)\b|DROP\s+TABLE\s+IF\s+EXISTS\s+`?[a-zA-Z0-9_]+`?\s*$|CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?[a-zA-Z0-9_]+`?\b|INSERT\s+(?:IGNORE\s+)?INTO\s+`?[a-zA-Z0-9_]+`?\b|LOCK\s+TABLES\b|UNLOCK\s+TABLES\b)/i;

const DANGEROUS_SQL_RE = /\b(?:INTO\s+(?:OUTFILE|DUMPFILE)|LOAD_FILE\s*\(|LOAD\s+DATA\b|GRANT\b|REVOKE\b|CREATE\s+(?:USER|DATABASE|SCHEMA|TRIGGER|PROCEDURE|FUNCTION|EVENT|DEFINER)\b|ALTER\s+(?:USER|DATABASE|EVENT)\b|DROP\s+(?:USER|DATABASE|SCHEMA|TRIGGER|PROCEDURE|FUNCTION|EVENT)\b|USE\s+`?[a-zA-Z0-9_]+`?|SET\s+(?:GLOBAL|PERSIST|@@GLOBAL)\b|INSTALL\s+PLUGIN\b|UNINSTALL\s+PLUGIN\b|SHUTDOWN\b|PREPARE\b|DEALLOCATE\b)/i;

function stripSqlStringLiterals(stmt) {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < stmt.length; i++) {
    const ch = stmt[i];
    const next = stmt[i + 1];
    if (inSingle) {
      if (ch === '\\' && next !== undefined) { i++; continue; }
      if (ch === "'" && next === "'") { i++; continue; }
      if (ch === "'") { inSingle = false; out += "''"; }
      continue;
    }
    if (inDouble) {
      if (ch === '\\' && next !== undefined) { i++; continue; }
      if (ch === '"') { inDouble = false; out += '""'; }
      continue;
    }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }
    out += ch;
  }
  return out;
}

export function validateSqlBackupBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw Object.assign(new Error('Uploaded SQL file is empty.'), { status: 400 });
  }
  // Reject binary/executable/archive files renamed to .sql (NUL bytes or common binary magic bytes)
  const head = buffer.subarray(0, 8);
  const isExe = head[0] === 0x4d && head[1] === 0x5a; // MZ
  const isZip = head[0] === 0x50 && head[1] === 0x4b; // PK
  const isPdf = head.subarray(0, 4).toString('ascii') === '%PDF';
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isElf = head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46;
  const sample = buffer.subarray(0, Math.min(buffer.length, 65536));
  const hasNul = sample.includes(0x00);

  if (isExe || isZip || isPdf || isPng || isJpg || isElf || hasNul) {
    throw Object.assign(
      new Error('Rejected: uploaded file appears to be binary or non-SQL content.'),
      { status: 400, code: 'MALICIOUS_SQL_BLOCKED' }
    );
  }
}

export function validateSqlStatements(statements) {
  if (!Array.isArray(statements) || statements.length === 0) {
    throw Object.assign(new Error('No valid SQL statements found in backup file.'), { status: 400 });
  }
  const hasValidDdlOrDml = statements.some((s) => /^(CREATE\s+TABLE|INSERT\s+INTO|DROP\s+TABLE)/i.test(s));
  if (!hasValidDdlOrDml) {
    throw Object.assign(new Error('Invalid SQL backup file. Expected CREATE TABLE or INSERT INTO statements.'), { status: 400 });
  }
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    const stripped = stripSqlStringLiterals(stmt);
    if (DANGEROUS_SQL_RE.test(stripped)) {
      throw Object.assign(
        new Error(`Security policy blocked a disallowed SQL directive at statement #${i + 1}.`),
        { status: 400, code: 'MALICIOUS_SQL_BLOCKED' }
      );
    }
    if (!ALLOWED_SQL_STATEMENT_RE.test(stripped.trim())) {
      throw Object.assign(
        new Error(`Unsupported or disallowed SQL statement type at statement #${i + 1}. Only standard table backup statements are permitted.`),
        { status: 400, code: 'MALICIOUS_SQL_BLOCKED' }
      );
    }
  }
}

export async function restoreFromSql(sqlContent) {
  if (typeof sqlContent !== 'string' || !sqlContent.trim()) {
    throw Object.assign(new Error('Uploaded SQL file is empty.'), { status: 400 });
  }
  const statements = splitSqlStatements(sqlContent);
  validateSqlStatements(statements);

  // Always save a pre-restore safety snapshot before overwriting the database
  const safety = await createSqlSnapshot('pre_restore_safety');

  const connection = await sequelize.connectionManager.getConnection();
  let executed = 0;
  try {
    const queryConn = (stmt) =>
      new Promise((resolve, reject) => {
        connection.query(stmt, (err, results) => (err ? reject(err) : resolve(results)));
      });

    await queryConn('SET FOREIGN_KEY_CHECKS = 0');
    for (const stmt of statements) {
      await queryConn(stmt);
      executed++;
    }
    await queryConn('SET FOREIGN_KEY_CHECKS = 1');
  } catch (err) {
    try {
      await new Promise((resolve) => connection.query('SET FOREIGN_KEY_CHECKS = 1', () => resolve()));
    } catch {}
    throw Object.assign(
      new Error(`Restore failed at statement #${executed + 1}: ${err.message}. A pre-restore safety snapshot was saved as ${safety.filename}.`),
      { status: 500 }
    );
  } finally {
    await sequelize.connectionManager.releaseConnection(connection);
  }

  return {
    executedStatements: executed,
    safetyBackupFilename: safety.filename,
  };
}
