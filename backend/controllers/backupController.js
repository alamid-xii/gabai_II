import fs from 'node:fs/promises';
import bcrypt from 'bcrypt';
import multer from 'multer';
import { User } from '../models/userModel.js';
import { SystemLog } from '../models/systemLogModel.js';
import { extractClientIp } from '../services/systemLogger.js';
import {
  getBackupSummary,
  createSqlSnapshot,
  streamFullZipBackup,
  resolveSafeBackupPath,
  validateSqlBackupBuffer,
  restoreFromSql,
} from '../services/backupService.js';

export const restoreUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB max SQL dump
  fileFilter: (_req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    if (!name.endsWith('.sql')) {
      return cb(new Error('Only .sql backup files are allowed for database restore.'));
    }
    cb(null, true);
  },
});

// Rate limiter for sensitive backup/restore actions (default: 15 requests per 15 minutes)
export function createBackupLimiter({ limit = 15, windowMs = 15 * 60 * 1000 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [k, b] of buckets) {
      if (b.until <= now) buckets.delete(k);
    }
    const key = `${req.user?.id || 'anon'}:${extractClientIp(req) || req.ip || 'unknown'}`;
    const bucket = buckets.get(key) || { count: 0, until: now + windowMs };
    if (bucket.count >= limit) {
      const retrySec = Math.max(1, Math.ceil((bucket.until - now) / 1000));
      res.set('Retry-After', String(retrySec));
      return res.status(429).json({ error: 'Too many backup/restore requests. Please wait a few minutes and try again.' });
    }
    bucket.count += 1;
    buckets.set(key, bucket);
    next();
  };
}

async function logBackupAudit(req, { action, severity = 'info', description, targetId = null, statusCode = 200 }) {
  try {
    await SystemLog.create({
      userId: req.user?.id || null,
      userName: req.user?.name || null,
      userEmail: req.user?.email || null,
      userRole: req.user?.role || 'admin',
      category: 'system_settings',
      action,
      severity,
      description,
      targetType: 'database_backup',
      targetId: targetId ? String(targetId).slice(0, 100) : null,
      ipAddress: extractClientIp(req) || req.ip || null,
      method: req.method,
      endpoint: (req.originalUrl || req.url || '').slice(0, 255),
      statusCode,
    });
  } catch {
    // Non-blocking audit log
  }
}

async function verifyAdminStepUp(req, actionLabel) {
  const adminUser = await User.findByPk(req.user?.id);
  if (!adminUser || adminUser.role !== 'admin' || !adminUser.isActive) {
    throw Object.assign(new Error('Active administrator privileges required.'), { status: 403 });
  }

  const password = String(req.body?.password || '');
  if (adminUser.password) {
    if (!password) {
      throw Object.assign(new Error(`Enter your administrator password to confirm ${actionLabel}.`), { status: 400 });
    }
    const valid = await bcrypt.compare(password, adminUser.password);
    if (!valid) {
      await logBackupAudit(req, {
        action: 'backup_auth_failed',
        severity: 'warning',
        description: `Failed administrator password confirmation while attempting ${actionLabel}.`,
        statusCode: 401,
      });
      throw Object.assign(new Error('Incorrect administrator password.'), { status: 401 });
    }
  } else if (String(req.body?.confirmText || '').trim().toUpperCase() !== 'CONFIRM') {
    throw Object.assign(new Error('Type CONFIRM to authorize this action.'), { status: 400 });
  }

  return adminUser;
}

function setNoCacheHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export async function getBackupOverview(_req, res) {
  try {
    const summary = await getBackupSummary();
    res.json(summary);
  } catch (err) {
    console.error('Backup overview error:', err);
    res.status(500).json({ error: 'Failed to load database backup summary.' });
  }
}

export async function downloadSqlBackup(req, res) {
  try {
    await verifyAdminStepUp(req, 'SQL database backup download');
    const snapshot = await createSqlSnapshot('gabai_db_backup');
    await logBackupAudit(req, {
      action: 'database_backup_sql',
      severity: 'info',
      description: `Created and downloaded SQL database backup (${snapshot.filename}; ${snapshot.tableCount} tables, ${snapshot.rowCount} rows).`,
      targetId: snapshot.filename,
      statusCode: 200,
    });
    setNoCacheHeaders(res);
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${snapshot.filename}"`);
    res.setHeader('X-Backup-Filename', snapshot.filename);
    res.send(snapshot.sql);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('SQL backup error:', err);
    res.status(500).json({ error: 'Failed to generate SQL database backup.' });
  }
}

export async function downloadFullBackup(req, res) {
  try {
    await verifyAdminStepUp(req, 'full system package (.zip) download');
    setNoCacheHeaders(res);
    const meta = await streamFullZipBackup(res);
    await logBackupAudit(req, {
      action: 'database_backup_full_zip',
      severity: 'info',
      description: `Downloaded full system migration backup package (${meta.filename}; ${meta.tableCount} tables, ${meta.rowCount} rows + uploads).`,
      targetId: meta.filename,
      statusCode: 200,
    });
  } catch (err) {
    if (!res.headersSent) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      console.error('Full ZIP backup error:', err);
      res.status(500).json({ error: 'Failed to generate full system backup package.' });
    }
  }
}

export async function downloadSavedBackup(req, res) {
  try {
    await verifyAdminStepUp(req, 'saved backup snapshot download');
    const { filename, fullPath } = resolveSafeBackupPath(req.params.filename);
    await fs.access(fullPath);
    await logBackupAudit(req, {
      action: 'database_backup_download',
      severity: 'info',
      description: `Downloaded saved server backup snapshot (${filename}).`,
      targetId: filename,
      statusCode: 200,
    });
    setNoCacheHeaders(res);
    res.download(fullPath, filename);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === 'ENOENT') return res.status(404).json({ error: 'Backup file not found.' });
    console.error('Download saved backup error:', err);
    res.status(500).json({ error: 'Failed to download backup file.' });
  }
}

export async function deleteSavedBackup(req, res) {
  try {
    await verifyAdminStepUp(req, 'saved backup snapshot deletion');
    const { filename, fullPath } = resolveSafeBackupPath(req.params.filename);
    await fs.unlink(fullPath);
    await logBackupAudit(req, {
      action: 'database_backup_deleted',
      severity: 'warning',
      description: `Deleted saved server backup snapshot (${filename}).`,
      targetId: filename,
      statusCode: 200,
    });
    res.json({ message: `Deleted backup snapshot ${filename}` });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === 'ENOENT') return res.status(404).json({ error: 'Backup file not found.' });
    console.error('Delete saved backup error:', err);
    res.status(500).json({ error: 'Failed to delete backup snapshot.' });
  }
}

export async function restoreDatabase(req, res) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Please select a .sql backup file to restore.' });
    }

    await verifyAdminStepUp(req, 'database restore');
    validateSqlBackupBuffer(req.file.buffer);

    const sqlContent = req.file.buffer.toString('utf8');
    const result = await restoreFromSql(sqlContent);
    await logBackupAudit(req, {
      action: 'database_restored',
      severity: 'critical',
      description: `Restored database from ${req.file.originalname} (${result.executedStatements} statements executed). Safety snapshot saved as ${result.safetyBackupFilename}.`,
      targetId: req.file.originalname,
      statusCode: 200,
    });
    res.json({
      message: `Database restored successfully (${result.executedStatements} statements executed). Safety snapshot saved as ${result.safetyBackupFilename}.`,
      ...result,
    });
  } catch (err) {
    if (err.code === 'MALICIOUS_SQL_BLOCKED') {
      await logBackupAudit(req, {
        action: 'database_restore_blocked',
        severity: 'critical',
        description: `Blocked suspicious SQL restore upload (${req.file?.originalname || 'unknown'}): ${err.message}`,
        targetId: req.file?.originalname || null,
        statusCode: 400,
      });
    }
    console.error('Restore database error:', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to restore database.' });
  }
}
