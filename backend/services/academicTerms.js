import { validateProgramGrade } from './academicScope.js';
export const ACADEMIC_TERMS = ['1st', '2nd', 'Summer', '1st Trimester', '2nd Trimester', '3rd Trimester'];
export const SHS_TRIMESTERS = ['1st Trimester', '2nd Trimester', '3rd Trimester'];
export const SHS_TRACKS = ['Academic Track'];

// Expand existing enums without rewriting or removing legacy semester values.
export async function ensureAcademicTerms(db) {
  for (const table of ['subjects', 'sections']) {
    const columns = await db.getQueryInterface().describeTable(table);
    const type = columns.semester?.type || '';
    const nullable = table === 'subjects';
    const needsNullChange = nullable && !columns.semester?.allowNull;
    if (ACADEMIC_TERMS.every(term => type.includes(`'${term}'`)) && !needsNullChange) continue;
    await db.query(
      `ALTER TABLE ${table} MODIFY COLUMN semester ENUM(${ACADEMIC_TERMS.map(term => `'${term}'`).join(',')}) ${nullable ? 'NULL' : 'NOT NULL'}`
    );
  }
}

export async function ensureSubjectManagementColumns(db) {
  const columns = await db.getQueryInterface().describeTable('subjects');
  if (!columns.name) await db.query('ALTER TABLE subjects ADD COLUMN name VARCHAR(200) NULL AFTER code');
  if (!columns.details) await db.query('ALTER TABLE subjects ADD COLUMN details TEXT NULL AFTER description');
  if (!columns.track) await db.query('ALTER TABLE subjects ADD COLUMN track VARCHAR(100) NULL AFTER programCode');
  if (!columns.schoolYear) await db.query('ALTER TABLE subjects ADD COLUMN schoolYear VARCHAR(20) NULL AFTER semester');
  if (columns.units && !columns.units.allowNull) {
    await db.query('ALTER TABLE subjects MODIFY COLUMN units DECIMAL(4,1) NULL DEFAULT NULL');
  }
  // Non-destructive backfill for existing records
  await db.query(`UPDATE subjects SET name = description WHERE name IS NULL AND description IS NOT NULL`);
  await db.query(`UPDATE subjects SET track = 'Academic Track' WHERE programCode = 'SHS' AND (track IS NULL OR track = '')`);
}

export function subjectInput(body, partial = false) {
  const result = {};

  if (body.code !== undefined) {
    result.code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : body.code;
  }

  // Support both `name` (new Subject Management UI) and `description` (legacy callers)
  const rawName = body.name !== undefined ? body.name : (body.details === undefined ? body.description : undefined);
  if (rawName !== undefined) {
    const cleanName = typeof rawName === 'string' ? rawName.trim() : rawName;
    result.name = cleanName;
    result.description = cleanName;
  }

  if (body.details !== undefined) {
    const cleanDetails = typeof body.details === 'string' ? body.details.trim() : body.details;
    result.details = cleanDetails || null;
  }

  for (const key of ['programCode', 'track', 'strand', 'semester', 'schoolYear']) {
    if (body[key] !== undefined) {
      result[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
    }
  }

  if (body.gradeLevel !== undefined) {
    result.gradeLevel = Number(body.gradeLevel);
  }

  if ((!partial || 'code' in result) && (typeof result.code !== 'string' || !result.code || result.code.length > 20)) {
    throw new Error('Subject code is required (max 20 characters).');
  }
  if ((!partial || 'name' in result) && (typeof result.name !== 'string' || !result.name || result.name.length > 200)) {
    throw new Error('Subject name is required (max 200 characters).');
  }
  if ((!partial || 'programCode' in result) && !['JHS', 'SHS'].includes(result.programCode)) {
    throw new Error('School level must be JHS or SHS.');
  }
  if ((!partial || 'gradeLevel' in result) && (!Number.isInteger(result.gradeLevel) || result.gradeLevel < 7 || result.gradeLevel > 12)) {
    throw new Error('Select a valid grade level.');
  }
  if ('programCode' in result && 'gradeLevel' in result) {
    validateProgramGrade(result.programCode, result.gradeLevel);
  }

  // Enforce school-level specific rules
  if (result.programCode === 'JHS') {
    // JHS has NO trimester/semester and NO track; optional strand supports SSC-only or Regular-only subjects
    result.semester = null;
    result.track = null;
    if (!result.strand) {
      result.strand = null;
    } else if (!['SSC', 'Regular'].includes(result.strand)) {
      throw new Error('JHS class type must be All JHS, SSC, or Regular.');
    }
  } else if (result.programCode === 'SHS') {
    const effectiveTrack = result.track || 'Academic Track';
    if (!SHS_TRACKS.includes(effectiveTrack)) {
      throw new Error('Only the Academic Track is supported for SHS.');
    }
    result.track = effectiveTrack;
    result.strand = null;
    if (!partial || 'semester' in result) {
      if (!SHS_TRIMESTERS.includes(result.semester)) {
        throw new Error('Select a valid SHS trimester (1st, 2nd, or 3rd Trimester).');
      }
    }
  } else if ('semester' in result && result.semester !== null && result.semester !== '') {
    if (!ACADEMIC_TERMS.includes(result.semester)) {
      throw new Error('Select a valid trimester.');
    }
  }

  if ('schoolYear' in result) {
    if (result.schoolYear === '' || result.schoolYear === null) {
      result.schoolYear = null;
    } else if (typeof result.schoolYear !== 'string' || !/^\d{4}-\d{4}$/.test(result.schoolYear)) {
      throw new Error('Select a valid academic year (e.g., 2026-2027).');
    }
  }

  // Units are NEVER required or stored for JHS/SHS subjects
  if (!partial) {
    result.units = null;
  }

  if (body.teacherId !== undefined) {
    result.teacherId = body.teacherId === '' || body.teacherId === null ? null : Number(body.teacherId);
    if (result.teacherId !== null && (!Number.isSafeInteger(result.teacherId) || result.teacherId < 1 || !['number', 'string'].includes(typeof body.teacherId))) {
      throw new Error('Select a valid teacher.');
    }
  }

  return result;
}

export async function ensureYearEndGrading(db) {
  const columns = await db.getQueryInterface().describeTable('grading_periods');
  if (!columns.quarter.type.includes("'FINAL'")) {
    await db.query("ALTER TABLE grading_periods MODIFY COLUMN quarter ENUM('Q1','Q2','Q3','Q4','FINAL') NOT NULL");
  }
}

export async function ensureSubjectTeacher(db) {
  const columns = await db.getQueryInterface().describeTable('subjects');
  if (!columns.teacherId) await db.query('ALTER TABLE subjects ADD COLUMN teacherId INTEGER NULL');
}

export async function ensureSchoolYearColumns(db) {
  const columns = await db.getQueryInterface().describeTable('school_years');
  if (!columns.startMonth) await db.query('ALTER TABLE school_years ADD COLUMN startMonth INTEGER NULL DEFAULT 6');
  if (!columns.endMonth) await db.query('ALTER TABLE school_years ADD COLUMN endMonth INTEGER NULL DEFAULT 3');
  if (!columns.activeEnrollmentTypes) await db.query('ALTER TABLE school_years ADD COLUMN activeEnrollmentTypes JSON NULL');
  await db.query(
    `UPDATE school_years
     SET startMonth = COALESCE(startMonth, 6),
         endMonth = COALESCE(endMonth, 3),
         activeEnrollmentTypes = COALESCE(activeEnrollmentTypes, '{"new":true,"old":true,"transferee":true,"returnee":true}')
     WHERE startMonth IS NULL OR endMonth IS NULL OR activeEnrollmentTypes IS NULL`
  );
}

export async function ensureSectionGradeRangeColumns(db) {
  const columns = await db.getQueryInterface().describeTable('sections');
  if (!columns.minGrade) await db.query('ALTER TABLE sections ADD COLUMN minGrade DECIMAL(5,2) NULL');
  if (!columns.maxGrade) await db.query('ALTER TABLE sections ADD COLUMN maxGrade DECIMAL(5,2) NULL');
}
