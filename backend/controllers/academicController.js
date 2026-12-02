import { validateProgramGrade } from '../services/academicScope.js';
import { User } from "../models/userModel.js";
import { subjectInput } from "../services/academicTerms.js";
import { Program } from '../models/programModel.js';
import { Subject } from '../models/subjectModel.js';
import { Section } from '../models/sectionModel.js';
import { SchoolYear } from '../models/schoolYearModel.js';
import { sequelize } from '../models/db.js';
import { Op } from 'sequelize';

try { await sequelize.authenticate(); } catch (err) { console.warn("DB unavailable at import (academicController):", err.message); }

// ── Programs ──────────────────────────────────────────────
export const getPrograms = async (req, res) => {
  const programs = await Program.findAll({ where: { isActive: true } });
  res.json(programs);
};

// ── Subjects ──────────────────────────────────────────────
function serializeSubject(record) {
  const plain = typeof record.toJSON === 'function' ? record.toJSON() : { ...record };
  const isSHS = plain.programCode === 'SHS';
  return {
    id: plain.id,
    code: plain.code,
    name: plain.name || plain.description || '',
    description: plain.description || plain.name || '',
    details: plain.details || '',
    programCode: plain.programCode,
    gradeLevel: Number(plain.gradeLevel),
    track: isSHS ? (plain.track || 'Academic Track') : null,
    strand: isSHS ? null : (plain.strand || null),
    semester: isSHS ? (plain.semester || null) : null,
    schoolYear: plain.schoolYear || null,
    teacherId: plain.teacherId ?? null,
    isActive: plain.isActive !== false && Number(plain.isActive) !== 0,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export const getSubjects = async (req, res) => {
  const { programCode, gradeLevel, semester, track, schoolYear, status } = req.query;
  const statusParam = String(status || 'active').toLowerCase();
  const where = {};
  if (statusParam === 'disabled') where.isActive = false;
  else if (statusParam !== 'all') where.isActive = true;
  if (programCode) where.programCode = programCode;
  if (gradeLevel) where.gradeLevel = parseInt(gradeLevel, 10);
  if (semester) where.semester = semester;
  if (track) where.track = track;
  if (schoolYear) {
    where[Op.or] = [{ schoolYear }, { schoolYear: null }];
  }
  const subjects = await Subject.findAll({
    where,
    order: [['gradeLevel', 'ASC'], ['semester', 'ASC'], ['code', 'ASC']],
  });
  res.json(subjects.map(serializeSubject));
};

async function validateSubjectTeacher(input) {
  if (input.teacherId == null) return null;
  const teacher = await User.findOne({ where: { id: input.teacherId, role: 'teacher', isActive: true } });
  if (!teacher) throw new Error('Choose an active teacher account.');
  return teacher;
}

async function resolveDefaultSchoolYear() {
  try {
    const active = await SchoolYear.findOne({ where: { isActive: true } });
    return active?.year || null;
  } catch {
    return null;
  }
}

async function assertSubjectScopeUniqueness({ programCode, gradeLevel, track, semester, schoolYear, code, name, excludeId = null }) {
  const normalizedCode = String(code || '').trim().toLowerCase();
  const normalizedName = String(name || '').trim().toLowerCase();
  const normalizedYear = String(schoolYear || '').trim();

  const where = {
    isActive: true,
    programCode,
    gradeLevel: Number(gradeLevel),
  };
  if (excludeId != null) where.id = { [Op.ne]: Number(excludeId) };

  const activeSubjects = await Subject.findAll({
    where,
    attributes: ['id', 'code', 'name', 'description', 'programCode', 'gradeLevel', 'track', 'semester', 'schoolYear'],
  });

  const sameScope = activeSubjects.filter(s => {
    const rowYear = String(s.schoolYear || '').trim();
    if (normalizedYear && rowYear && rowYear !== normalizedYear) return false;
    if (programCode === 'SHS') {
      const rowTrack = String(s.track || 'Academic Track').trim();
      const targetTrack = String(track || 'Academic Track').trim();
      if (rowTrack !== targetTrack) return false;
      if (String(s.semester || '') !== String(semester || '')) return false;
    }
    return true;
  });

  const scopeLabel = programCode === 'SHS'
    ? `Grade ${gradeLevel} (${track || 'Academic Track'}, ${semester}${normalizedYear ? `, SY ${normalizedYear}` : ''})`
    : `Grade ${gradeLevel}${normalizedYear ? ` (SY ${normalizedYear})` : ''}`;

  if (normalizedCode) {
    const codeConflict = sameScope.find(s => String(s.code || '').trim().toLowerCase() === normalizedCode);
    if (codeConflict) {
      throw Object.assign(new Error(`Subject code "${String(code).trim()}" already exists for ${scopeLabel}.`), { status: 409 });
    }
  }

  if (normalizedName) {
    const nameConflict = sameScope.find(s => String(s.name || s.description || '').trim().toLowerCase() === normalizedName);
    if (nameConflict) {
      throw Object.assign(new Error(`Subject "${String(name).trim()}" already exists for ${scopeLabel} (${nameConflict.code}).`), { status: 409 });
    }
  }
}

export const createSubject = async (req, res) => {
  try {
    const input = subjectInput(req.body);
    await validateSubjectTeacher(input);
    if (!input.schoolYear) {
      input.schoolYear = await resolveDefaultSchoolYear();
    }
    await assertSubjectScopeUniqueness({
      programCode: input.programCode,
      gradeLevel: input.gradeLevel,
      track: input.track,
      semester: input.semester,
      schoolYear: input.schoolYear,
      code: input.code,
      name: input.name,
    });
    const subject = await Subject.create(input);
    res.status(201).json(serializeSubject(subject));
  } catch (err) {
    res.status(err.status || 400).json({ message: err.name === 'SequelizeUniqueConstraintError' ? 'A subject with this code already exists in this configuration.' : err.message });
  }
};

export const updateSubject = async (req, res) => {
  try {
    const input = subjectInput(req.body, true);
    await validateSubjectTeacher(input);
    const subject = await Subject.findByPk(req.params.id);
    if (!subject) return res.status(404).json({ message: 'Subject not found' });
    const finalProgram = input.programCode ?? subject.programCode;
    const finalGrade = input.gradeLevel ?? subject.gradeLevel;
    const finalTrack = finalProgram === 'SHS' ? (input.track ?? subject.track ?? 'Academic Track') : null;
    const finalSemester = finalProgram === 'SHS' ? (input.semester ?? subject.semester) : null;
    const finalSchoolYear = 'schoolYear' in input ? input.schoolYear : subject.schoolYear;
    const finalCode = input.code ?? subject.code;
    const finalName = input.name ?? subject.name ?? subject.description;

    if (finalProgram !== undefined && finalGrade !== undefined) validateProgramGrade(finalProgram, finalGrade);
    if (finalProgram === 'SHS' && !['1st Trimester', '2nd Trimester', '3rd Trimester'].includes(finalSemester)) {
      return res.status(400).json({ message: 'Select a valid SHS trimester (1st, 2nd, or 3rd Trimester).' });
    }
    if (finalProgram === 'JHS') {
      input.semester = null;
      input.track = null;
      if ('strand' in input && !input.strand) input.strand = null;
    } else if (finalProgram === 'SHS') {
      input.track = finalTrack;
      input.strand = null;
    }
    input.units = null;

    await assertSubjectScopeUniqueness({
      programCode: finalProgram,
      gradeLevel: finalGrade,
      track: finalTrack,
      semester: finalSemester,
      schoolYear: finalSchoolYear,
      code: finalCode,
      name: finalName,
      excludeId: subject.id,
    });
    await subject.update(input);
    res.json(serializeSubject(subject));
  } catch (err) {
    res.status(err.status || 400).json({ message: err.name === 'SequelizeUniqueConstraintError' ? 'A subject with this code already exists in this configuration.' : err.message });
  }
};

export const deleteSubject = async (req, res) => {
  const subject = await Subject.findByPk(req.params.id);
  if (!subject) return res.status(404).json({ message: 'Subject not found' });
  await subject.update({ isActive: false });
  res.json({ message: 'Subject disabled' });
};

export const enableSubject = async (req, res) => {
  try {
    const subject = await Subject.findByPk(req.params.id);
    if (!subject) return res.status(404).json({ message: 'Subject not found' });
    await assertSubjectScopeUniqueness({
      programCode: subject.programCode,
      gradeLevel: subject.gradeLevel,
      track: subject.track,
      semester: subject.semester,
      schoolYear: subject.schoolYear,
      code: subject.code,
      name: subject.name || subject.description,
      excludeId: subject.id,
    });
    await subject.update({ isActive: true });
    res.json({ message: 'Subject enabled', subject: serializeSubject(subject) });
  } catch (err) {
    res.status(err.status || 400).json({ message: err.message });
  }
};

// ── Sections ──────────────────────────────────────────────
export const getSections = async (req, res) => {
  const { programCode, yearLevel, semester, schoolYear } = req.query;
  const where = { isActive: true };
  if (programCode) where.programCode = programCode;
  if (yearLevel) where.yearLevel = parseInt(yearLevel);
  if (semester) where.semester = semester;
  if (schoolYear) where.schoolYear = schoolYear;
  const sections = await Section.findAll({ where, order: [['yearLevel', 'ASC'], ['course', 'ASC'], ['code', 'ASC']] });
  res.json(sections);
};

export { createSection, updateSection, deleteSection } from './sectionController.js';

// ── School Years ──────────────────────────────────────────
export const getSchoolYears = async (req, res) => {
  const years = await SchoolYear.findAll({ order: [['year', 'DESC']] });
  res.json(years.map(serializeSchoolYear));
};

export const DEFAULT_ENROLLMENT_TYPES = { new: true, old: true, transferee: true, returnee: true };
export const ENROLLMENT_TYPE_KEYS = ['new', 'old', 'transferee', 'returnee'];

export function normalizeEnrollmentTypes(raw) {
  let parsed = raw;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch { parsed = null; }
  }
  const source = parsed && typeof parsed === 'object' ? parsed : {};
  return Object.fromEntries(ENROLLMENT_TYPE_KEYS.map(key => [key, typeof source[key] === 'boolean' ? source[key] : true]));
}

export function serializeSchoolYear(record) {
  if (!record) return null;
  const plain = typeof record.toJSON === 'function' ? record.toJSON() : { ...record };
  const startMonth = Number.isInteger(Number(plain.startMonth)) && Number(plain.startMonth) >= 1 && Number(plain.startMonth) <= 12
    ? Number(plain.startMonth)
    : 6;
  const endMonth = Number.isInteger(Number(plain.endMonth)) && Number(plain.endMonth) >= 1 && Number(plain.endMonth) <= 12
    ? Number(plain.endMonth)
    : ((startMonth - 1 + 9) % 12) + 1;
  return {
    ...plain,
    startMonth,
    endMonth,
    activeEnrollmentTypes: normalizeEnrollmentTypes(plain.activeEnrollmentTypes),
  };
}

export function validateAcademicYearConfig({ year, startMonth, endMonth }, currentYear = new Date().getFullYear()) {
  const defaultYear = `${currentYear}-${currentYear + 1}`;
  if (year !== undefined && typeof year !== 'string') {
    throw Object.assign(new Error('Academic year must be in YYYY-YYYY consecutive format (e.g., 2026-2027).'), { status: 400 });
  }
  const cleanYear = year === undefined ? defaultYear : year.trim();
  const match = /^(\d{4})-(\d{4})$/.exec(cleanYear);
  if (!match) {
    throw Object.assign(new Error('Academic year must be in YYYY-YYYY consecutive format (e.g., 2026-2027).'), { status: 400 });
  }
  const startYr = Number(match[1]);
  const endYr = Number(match[2]);
  if (endYr !== startYr + 1) {
    throw Object.assign(new Error('Academic year must consist of two consecutive calendar years (e.g., 2026-2027).'), { status: 400 });
  }
  const minYear = currentYear - 5;
  const maxYear = currentYear + 10;
  if (startYr < minYear || startYr > maxYear) {
    throw Object.assign(new Error(`Academic start year must be between ${minYear} and ${maxYear}.`), { status: 400 });
  }
  const start = Number(startMonth ?? 6);
  if (!Number.isInteger(start) || start < 4 || start > 12) {
    throw Object.assign(new Error('Start month must be between April and December so the 10-month term ends in the following calendar year.'), { status: 400 });
  }
  const expectedEnd = ((start - 1 + 9) % 12) + 1;
  const end = endMonth === undefined || endMonth === null || endMonth === '' ? expectedEnd : Number(endMonth);
  if (!Number.isInteger(end) || end !== expectedEnd) {
    throw Object.assign(new Error('Start and end months must be 10 months apart, ending in the following calendar year.'), { status: 400 });
  }
  return { year: cleanYear, startMonth: start, endMonth: expectedEnd };
}

export const getActiveSchoolYear = async (req, res) => {
  const year = await SchoolYear.findOne({ where: { isActive: true } });
  res.json(serializeSchoolYear(year));
};
const validSchoolYear = year => typeof year === 'string' && /^\d{4}-\d{4}$/.test(year) && Number(year.slice(5)) === Number(year.slice(0, 4)) + 1;
const activeEnrollment = "er.status IN ('enrolled', 'active', 'subjects_enrolled') AND (er.lifeStatus IS NULL OR er.lifeStatus NOT IN ('dropped', 'transferred_out'))";
const reportingEnrollment = activeEnrollment.replace("'subjects_enrolled'", "'subjects_enrolled', 'completed'");

export const getYearEndSummary = async (req, res) => {
  try {
    const { schoolYear } = req.query;
    if (!validSchoolYear(schoolYear)) return res.status(400).json({ message: 'Select a valid school year.' });
    const [[summary]] = await sequelize.query(
      `SELECT COUNT(es.id) AS totalSubjects, COALESCE(SUM(es.finalGrade IS NOT NULL), 0) AS submitted
       FROM enrollment_subjects es JOIN enrollment_records er ON er.id = es.enrollmentId
       WHERE er.academicYear = ? AND ${reportingEnrollment} AND es.status = 'enrolled'`,
      { replacements: [schoolYear] }
    );
    const [[students]] = await sequelize.query(
      `SELECT COUNT(*) AS students, COALESCE(SUM(NOT EXISTS (SELECT 1 FROM enrollment_subjects es WHERE es.enrollmentId = er.id AND es.status = 'enrolled') OR EXISTS (SELECT 1 FROM enrollment_subjects es WHERE es.enrollmentId = er.id AND es.status = 'enrolled' AND es.finalGrade IS NULL)), 0) AS pendingStudents
       FROM enrollment_records er WHERE er.academicYear = ? AND ${activeEnrollment}`,
      { replacements: [schoolYear] }
    );
    res.json({ ...Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, Number(value)])), students: Number(students.students), pendingStudents: Number(students.pendingStudents) });
  } catch { res.status(500).json({ message: 'Could not load year-end progress.' }); }
};

export const closeSchoolYear = async (req, res) => {
  try {
    const { schoolYear } = req.body;
    if (!validSchoolYear(schoolYear)) return res.status(400).json({ message: 'Select a valid school year to complete.' });
    const completed = await sequelize.transaction(async transaction => {
      const year = await SchoolYear.findOne({ where: { year: schoolYear }, transaction, lock: transaction.LOCK.UPDATE });
      if (!year) throw Object.assign(new Error('School year not found.'), { status: 404 });
      const [[period]] = await sequelize.query("SELECT id, isOpen FROM grading_periods WHERE schoolYear = ? AND quarter = 'FINAL' FOR UPDATE", { replacements: [schoolYear], transaction });
      if (!period || period.isOpen) throw Object.assign(new Error('Set up year-end submissions and close the window to lock grades before completing the school year.'), { status: 409 });
      const [records] = await sequelize.query(`SELECT er.id FROM enrollment_records er WHERE er.academicYear = ? AND ${activeEnrollment} FOR UPDATE`, { replacements: [schoolYear], transaction });
      if (!records.length) return 0;
      const [[pending]] = await sequelize.query(
        `SELECT COUNT(*) AS count FROM enrollment_records er WHERE er.academicYear = ? AND ${activeEnrollment}
         AND (NOT EXISTS (SELECT 1 FROM enrollment_subjects es WHERE es.enrollmentId = er.id AND es.status = 'enrolled') OR EXISTS (SELECT 1 FROM enrollment_subjects es WHERE es.enrollmentId = er.id AND es.status = 'enrolled' AND es.finalGrade IS NULL))`,
        { replacements: [schoolYear], transaction }
      );
      if (Number(pending.count)) throw Object.assign(new Error(`${pending.count} student(s) still need subject assignments or final grades. Complete their records first.`), { status: 409 });
      await sequelize.query(
        `UPDATE enrollment_records er SET er.status = 'completed', er.lifeStatus = CASE WHEN er.lifeStatus = 'retained' THEN 'retained' ELSE 'completed' END, er.updatedAt = NOW() WHERE er.academicYear = ? AND ${activeEnrollment}`,
        { replacements: [schoolYear], transaction }
      );
      return records.length;
    });
    res.json({ message: `${schoolYear}: ${completed} enrollment(s) completed.`, completed });
  } catch (error) { res.status(error.status || 500).json({ message: error.status ? error.message : 'Could not complete the school year.' }); }
};

export const createSchoolYear = async (req, res) => {
  try {
    const config = validateAcademicYearConfig(req.body || {});
    const activeEnrollmentTypes = req.body?.activeEnrollmentTypes
      ? normalizeEnrollmentTypes(req.body.activeEnrollmentTypes)
      : { ...DEFAULT_ENROLLMENT_TYPES };
    const sy = await SchoolYear.create({
      ...config,
      activeEnrollmentTypes,
      isActive: false,
    });
    res.status(201).json(serializeSchoolYear(sy));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message: err.message });
    const attemptedYear = typeof req.body?.year === 'string' && req.body.year.trim() ? ` ${req.body.year.trim()}` : '';
    res.status(400).json({ message: err.name === 'SequelizeUniqueConstraintError' ? `School year${attemptedYear} already exists.` : 'Could not add the school year.' });
  }
};

export const updateSchoolYearEnrollmentTypes = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Invalid school year.' });
    const raw = req.body?.activeEnrollmentTypes;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return res.status(400).json({ message: 'Provide activeEnrollmentTypes for New, Continuing, Transferee, and Returnee.' });
    }
    const year = await SchoolYear.findByPk(id);
    if (!year) return res.status(404).json({ message: 'School year not found.' });
    const merged = normalizeEnrollmentTypes({ ...normalizeEnrollmentTypes(year.activeEnrollmentTypes), ...raw });
    await year.update({ activeEnrollmentTypes: merged });
    res.json(serializeSchoolYear(year));
  } catch {
    res.status(500).json({ message: 'Could not update enrollment types for the school year.' });
  }
};

export const setActiveSchoolYear = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Invalid school year.' });
    await sequelize.transaction(async transaction => {
      const years = await SchoolYear.findAll({ transaction, lock: transaction.LOCK.UPDATE, order: [['id', 'ASC']] });
      const targetYear = years.find(year => year.id === id);
      if (!targetYear) throw Object.assign(new Error('School year not found.'), { status: 404 });
      await SchoolYear.update({ isActive: false }, { where: {}, transaction });
      await SchoolYear.update({ isActive: true }, { where: { id }, transaction });
      await sequelize.query(
        `UPDATE enrollment_records SET academicYear = ? WHERE academicYear IS NULL OR academicYear = ''`,
        { replacements: [targetYear.year], transaction }
      );
    });
    res.json({ message: 'Active school year updated.' });
  } catch (error) { res.status(error.status || 500).json({ message: error.status ? error.message : 'Could not activate the school year.' }); }
};
