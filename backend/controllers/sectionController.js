import { validateSectionConfiguration, subjectMatchesScope, normalizeGradeBound } from '../services/academicScope.js';
import { ACADEMIC_TERMS } from '../services/academicTerms.js';
import { User } from '../models/userModel.js';
import { Section } from '../models/sectionModel.js';
import { EnrollmentRecord } from '../models/enrollmentRecordModel.js';
import { EnrollmentSubject } from '../models/enrollmentSubjectModel.js';
import { Subject } from '../models/subjectModel.js';
import { sequelize } from '../models/db.js';
import { Op } from 'sequelize';
import { removeFromSection, moveToSection, autoAssignSection } from '../services/sectionAssignment.js';

try { await sequelize.authenticate(); } catch (err) { console.warn("DB unavailable at import (sectionController):", err.message); }

// Get all sections with real-time student count from enrollment_records
export const getAllSections = async (req, res) => {
  try {
    const statusParam = String(req.query?.status || 'active').toLowerCase();
    const activeWhere = statusParam === 'disabled'
      ? 'WHERE s.isActive = 0'
      : statusParam === 'all'
        ? ''
        : 'WHERE s.isActive = 1';

    // Use a JOIN to get accurate real-time counts directly from enrollment_records
    const [sections] = await sequelize.query(`
      SELECT s.id, s.code, s.course, s.yearLevel, s.strand, s.semester,
             s.schoolYear, s.instructor, s.schedule, s.room,
             s.capacity, s.minGrade, s.maxGrade, s.teacherId, s.isActive, s.createdAt, s.updatedAt,
             COUNT(DISTINCT CASE
               WHEN er.userId IS NOT NULL AND er.userId <> 0 THEN CONCAT('user:', er.userId)
               ELSE CONCAT('record:', er.id)
             END) as currentEnrollment
      FROM sections s
      LEFT JOIN enrollment_records er
        ON er.sectionId = s.id
        AND er.academicYear = s.schoolYear
        AND er.status IN ('enrolled', 'active')
        AND COALESCE(er.lifeStatus, 'enrolled') NOT IN ('dropped', 'transferred_out', 'retained', 'completed')
      ${activeWhere}
      GROUP BY s.id
      ORDER BY s.yearLevel ASC, s.course ASC, s.code ASC
    `);

    res.json(sections || []);
  } catch (error) {
    console.error('Get sections error:', error);
    res.status(error.name === 'SequelizeDatabaseError' ? 500 : 400).json({ message: error.message });
  }
};

// Check uniqueness of section code (per course + grade level + SY), class adviser (per SY), and room (per SY)
async function findSectionUniquenessConflict({ code, course, yearLevel, teacherId, instructor, room, schoolYear, excludeId = null, transaction = undefined }) {
  const normalizedSchoolYear = String(schoolYear || '').trim();
  const normalizedCode = String(code || '').trim().toLowerCase();
  const normalizedCourse = String(course || '').trim().toUpperCase();
  const normalizedYearLevel = yearLevel !== undefined && yearLevel !== null ? Number(yearLevel) : null;
  const normalizedRoom = String(room || '').trim().toLowerCase();
  const normalizedTeacherId = teacherId ? Number(teacherId) : null;
  const normalizedInstructor = String(instructor || '').trim().toLowerCase();

  const where = { isActive: true, schoolYear: normalizedSchoolYear };
  if (excludeId) where.id = { [Op.ne]: Number(excludeId) };

  const siblings = await Section.findAll({
    where,
    attributes: ['id', 'code', 'course', 'yearLevel', 'teacherId', 'instructor', 'room', 'schoolYear'],
    transaction,
  });

  if (normalizedCode) {
    const codeConflict = siblings.find(s =>
      String(s.code || '').trim().toLowerCase() === normalizedCode &&
      (!normalizedCourse || String(s.course || '').trim().toUpperCase() === normalizedCourse) &&
      (normalizedYearLevel === null || Number(s.yearLevel) === normalizedYearLevel)
    );
    if (codeConflict) {
      return `Section code "${String(code).trim()}" is already taken for Grade ${codeConflict.yearLevel} (${codeConflict.course}) in SY ${normalizedSchoolYear}.`;
    }
  }

  if (normalizedTeacherId) {
    const adviserConflict = siblings.find(s => Number(s.teacherId || 0) === normalizedTeacherId);
    if (adviserConflict) {
      const adviserLabel = instructor || adviserConflict.instructor || 'This teacher';
      return `Class adviser "${adviserLabel}" is already assigned to section ${adviserConflict.code} for SY ${normalizedSchoolYear}.`;
    }
  } else if (normalizedInstructor) {
    const adviserConflict = siblings.find(s => String(s.instructor || '').trim().toLowerCase() === normalizedInstructor);
    if (adviserConflict) {
      return `Class adviser "${String(instructor).trim()}" is already assigned to section ${adviserConflict.code} for SY ${normalizedSchoolYear}.`;
    }
  }

  if (normalizedRoom) {
    const roomConflict = siblings.find(s => String(s.room || '').trim().toLowerCase() === normalizedRoom);
    if (roomConflict) {
      return `Room "${String(room).trim()}" is already occupied by section ${roomConflict.code} for SY ${normalizedSchoolYear}.`;
    }
  }

  return null;
}

// Create new section
export const createSection = async (req, res) => {
  try {
    const { code, course, yearLevel, strand, semester, schoolYear, instructor, schedule, room, capacity } = req.body;
    const trimmedCode = String(code || '').trim();
    const trimmedSchoolYear = String(schoolYear || '').trim();
    const trimmedRoom = room ? String(room).trim() : '';

    if (!trimmedCode || !course || !yearLevel || !trimmedSchoolYear) {
      return res.status(400).json({ 
        message: 'Code, course, yearLevel, and schoolYear are required' 
      });
    }

    const effectiveSemester = semester?.trim() || '1st Trimester';
    validateSectionConfiguration({ ...req.body, code: trimmedCode, schoolYear: trimmedSchoolYear, capacity: capacity ?? 40 });
    if (!ACADEMIC_TERMS.includes(effectiveSemester)) return res.status(400).json({ message: 'Select a valid academic term.' });
    let adviserId = req.body.teacherId ? Number(req.body.teacherId) : null;
    let adviserName = instructor ? String(instructor).trim() : null;
    if (adviserId) {
      const teacher = await User.findOne({ where: { id: adviserId, role: 'teacher', isActive: true } });
      if (!teacher) return res.status(400).json({ message: 'Choose an active teacher as adviser.' });
      adviserName = teacher.name;
    }

    const conflictMessage = await findSectionUniquenessConflict({
      code: trimmedCode,
      course,
      yearLevel,
      teacherId: adviserId,
      instructor: adviserName,
      room: trimmedRoom,
      schoolYear: trimmedSchoolYear,
    });
    if (conflictMessage) {
      return res.status(409).json({ message: conflictMessage });
    }

    const section = await Section.create({
      code: trimmedCode,
      course,
      yearLevel,
      strand: strand || null,
      semester: effectiveSemester,
      schoolYear: trimmedSchoolYear,
      instructor: adviserName,
      teacherId: adviserId,
      schedule: schedule || null,
      room: trimmedRoom || null,
      capacity: capacity || 40,
      minGrade: course === 'SHS' ? null : normalizeGradeBound(req.body.minGrade),
      maxGrade: course === 'SHS' ? null : normalizeGradeBound(req.body.maxGrade),
      isActive: true
    });

    res.status(201).json(section);
  } catch (error) {
    console.error('Create section error:', error);
    res.status(error.name === 'SequelizeDatabaseError' ? 500 : 400).json({ message: error.message });
  }
};

// Update section
export const updateSection = async (req, res) => {
  try {
    const section = await Section.findByPk(req.params.id);
    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    // Explicit whitelist — prevents mass assignment
    const { code, course, yearLevel, strand, semester, schoolYear, instructor, schedule, room, capacity, teacherId, minGrade, maxGrade } = req.body;
    const updateData = {};
    if (code !== undefined)       updateData.code = String(code || '').trim();
    if (course !== undefined)     updateData.course = course;
    if (yearLevel !== undefined)  updateData.yearLevel = Number(yearLevel);
    if (strand !== undefined)     updateData.strand = strand || null;  // empty string → null
    if (semester !== undefined)   updateData.semester = semester;
    if (schoolYear !== undefined) updateData.schoolYear = String(schoolYear || '').trim();
    if (instructor !== undefined) updateData.instructor = instructor ? String(instructor).trim() : null;
    if (schedule !== undefined)   updateData.schedule = schedule || null;
    if (room !== undefined)       updateData.room = room ? String(room).trim() || null : null;
    if (capacity !== undefined)   updateData.capacity = Number(capacity);
    if (teacherId !== undefined)  updateData.teacherId = teacherId ? Number(teacherId) : null;
    const effectiveCourse = updateData.course ?? section.course;
    if (effectiveCourse === 'SHS') {
      updateData.minGrade = null;
      updateData.maxGrade = null;
    } else {
      if (minGrade !== undefined)   updateData.minGrade = normalizeGradeBound(minGrade);
      if (maxGrade !== undefined)   updateData.maxGrade = normalizeGradeBound(maxGrade);
    }

    if (teacherId !== undefined && teacherId) {
      const teacher = await User.findOne({ where: { id: Number(teacherId), role: 'teacher', isActive: true } });
      if (!teacher) return res.status(400).json({ message: 'Choose an active teacher as adviser.' });
      updateData.instructor = teacher.name;
    } else if (teacherId !== undefined && !teacherId && instructor === undefined) {
      updateData.instructor = null;
    }
    validateSectionConfiguration({ ...section.toJSON(), ...updateData });
    if (!ACADEMIC_TERMS.includes(updateData.semester ?? section.semester)) return res.status(400).json({ message: 'Select a valid academic term.' });
    await sequelize.transaction({ isolationLevel: 'READ COMMITTED' }, async transaction => {
      await Section.findByPk(section.id, { transaction, lock: transaction.LOCK.UPDATE });
      const conflictMessage = await findSectionUniquenessConflict({
        code: updateData.code ?? section.code,
        course: updateData.course ?? section.course,
        yearLevel: updateData.yearLevel ?? section.yearLevel,
        teacherId: 'teacherId' in updateData ? updateData.teacherId : section.teacherId,
        instructor: 'instructor' in updateData ? updateData.instructor : section.instructor,
        room: 'room' in updateData ? updateData.room : section.room,
        schoolYear: updateData.schoolYear ?? section.schoolYear,
        excludeId: section.id,
        transaction,
      });
      if (conflictMessage) {
        const conflictErr = new Error(conflictMessage);
        conflictErr.statusCode = 409;
        throw conflictErr;
      }
      const count = await EnrollmentRecord.count({ where: { sectionId: section.id, status: ['enrolled', 'active'] }, transaction });
      if (updateData.capacity !== undefined && updateData.capacity < count) throw new Error('Capacity cannot be lower than the current number of students.');
      if (count && ['course', 'yearLevel', 'strand', 'schoolYear', 'semester'].some(key => key in updateData && String(updateData[key] ?? '') !== String(section[key] ?? ''))) throw new Error('Move enrolled students before changing the section program, grade, class, year, or term.');
      await section.update(updateData, { transaction });
    });
    res.json(section);
  } catch (error) {
    console.error('Update section error:', error);
    res.status(error.statusCode || (error.name === 'SequelizeDatabaseError' ? 500 : 400)).json({ message: error.message });
  }
};

// Disable section (soft-delete)
export const deleteSection = async (req, res) => {
  try {
    const section = await Section.findByPk(req.params.id);
    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    await section.update({ isActive: false });
    res.json({ message: 'Section disabled' });
  } catch (error) {
    console.error('Disable section error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Re-enable a disabled section
export const enableSection = async (req, res) => {
  try {
    const section = await Section.findByPk(req.params.id);
    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    const conflictMessage = await findSectionUniquenessConflict({
      code: section.code,
      course: section.course,
      yearLevel: section.yearLevel,
      teacherId: section.teacherId,
      instructor: section.instructor,
      room: section.room,
      schoolYear: section.schoolYear,
      excludeId: section.id,
    });
    if (conflictMessage) {
      return res.status(409).json({ message: `Cannot enable section: ${conflictMessage}` });
    }

    await section.update({ isActive: true });
    res.json({ message: 'Section enabled', section });
  } catch (error) {
    console.error('Enable section error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get available students for a section
export const getAvailableStudents = async (req, res) => {
  try {
    const { sectionId } = req.params;

    // Get section details
    const section = await Section.findByPk(sectionId);
    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    // Get approved enrollments that don't have subjects assigned yet
    const students = await EnrollmentRecord.findAll({
      where: {
        status: 'approved'
      },
      attributes: ['id', 'firstName', 'familyName', 'studentNumber', 'course', 'educationLevel'],
      order: [['firstName', 'ASC']]
    });

    res.json(students);
  } catch (error) {
    console.error('Get available students error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get available subjects for a section
export const getAvailableSubjects = async (req, res) => {
  try {
    const { sectionId } = req.params;

    // Get section details
    const section = await Section.findByPk(sectionId);
    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    // Get subjects matching the section's course
    const subjects = await Subject.findAll({
      where: {
        isActive: true,
        programCode: section.course
      },
      attributes: ['id', 'code', 'description', 'units', 'programCode', 'gradeLevel', 'strand', 'semester'],
      order: [['code', 'ASC']]
    });

    res.json(subjects.filter(subject => subjectMatchesScope(subject, section)));
  } catch (error) {
    console.error('Get available subjects error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Assign student to section for a subject
export const assignStudentToSection = async (req, res) => {
  try {
    const { enrollmentId } = req.params;
    const { subjectId, sectionId } = req.body;

    if (!subjectId || !sectionId) {
      return res.status(400).json({ message: 'Subject and section are required' });
    }

    const result = await moveToSection(Number(enrollmentId), Number(sectionId));
    if (!result.success) return res.status(400).json({ message: result.reason });
    res.json({ message: 'Student assigned to section successfully', section: result.section });
  } catch (error) {
    console.error('Assign student error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ── Get students assigned to a specific section ───────────────────────────────
export const getSectionStudents = async (req, res) => {
  try {
    const { id } = req.params;

    const section = await Section.findByPk(id);
    if (!section) return res.status(404).json({ error: 'Section not found' });

    const [students] = await sequelize.query(
      `SELECT id, firstName, familyName, middleName, studentNumber, lrn, sex, gradeLevel, strand,
              educationLevel, educationLevel AS course, enrollmentType, status, lifeStatus, lifeStatusDate, sectionName, approved_at, createdAt
       FROM enrollment_records
       WHERE sectionId = ?
       ORDER BY familyName ASC, firstName ASC`,
      { replacements: [id] }
    );

    // Fetch subjects assigned to this section
    let [subjects] = await sequelize.query(
      `SELECT DISTINCT subjectCode AS code, subjectDescription AS description, units, schedule, instructor, room
       FROM enrollment_subjects
       WHERE sectionId = ?
       ORDER BY subjectCode ASC`,
      { replacements: [id] }
    );

    if (!subjects || subjects.length === 0) {
      const isJHS = section.course === 'JHS';
      const termClause = isJHS ? '' : 'AND sub.semester = ?';
      const replacements = isJHS
        ? [section.id, section.course, section.yearLevel, section.strand || 'Regular', section.schoolYear || null, section.schoolYear || null]
        : [section.id, section.course, section.yearLevel, section.strand || '', section.schoolYear || null, section.schoolYear || null, section.semester];
      const [curriculumSubjects] = await sequelize.query(`SELECT sub.code, COALESCE(sub.name, sub.description) AS description,
        a.schedule, a.room, CASE WHEN a.id IS NULL THEN du.name ELSE au.name END AS instructor
        FROM subjects sub
        LEFT JOIN section_subject_assignments a ON a.sectionId = ? AND a.subjectCode = sub.code
        LEFT JOIN users du ON du.id = sub.teacherId AND du.role = 'teacher' AND du.isActive = 1
        LEFT JOIN users au ON au.id = a.teacherId AND au.role = 'teacher' AND au.isActive = 1
        WHERE sub.programCode = ? AND sub.gradeLevel = ? AND sub.isActive = 1
          AND (sub.strand = ? OR sub.strand IS NULL OR sub.strand = '')
          AND (? IS NULL OR sub.schoolYear IS NULL OR sub.schoolYear = ?)
          ${termClause}
        ORDER BY sub.code`, {
        replacements,
      });
      subjects = curriculumSubjects || [];
    }

    res.json({ section: section.toJSON(), students: students || [], subjects: subjects || [] });
  } catch (error) {
    console.error('Get section students error:', error);
    res.status(500).json({ error: 'Failed to fetch section students' });
  }
};

// ── Get unassigned (approved but no section) students ─────────────────────────
export const getUnassignedStudents = async (req, res) => {
  try {
    const [students] = await sequelize.query(
      `SELECT id, firstName, familyName, studentNumber, educationLevel, educationLevel AS course, gradeLevel,
              enrollmentType, status, approved_at
       FROM enrollment_records
       WHERE status = 'approved' AND (sectionId IS NULL OR sectionId = '')
       ORDER BY approved_at ASC`,
      {}
    );

    res.json(students || []);
  } catch (error) {
    console.error('Get unassigned students error:', error);
    res.status(500).json({ error: 'Failed to fetch unassigned students' });
  }
};

// ── Remove student from section ───────────────────────────────────────────────
export const removeStudentFromSection = async (req, res) => {
  try {
    const { enrollmentId } = req.params;
    const result = await removeFromSection(parseInt(enrollmentId));
    if (!result.success) return res.status(400).json({ error: result.reason });
    res.json({ message: 'Student removed from section' });
  } catch (error) {
    console.error('Remove student error:', error);
    res.status(500).json({ error: 'Failed to remove student from section' });
  }
};

// ── Move student to a different section ──────────────────────────────────────
export const moveStudentToSection = async (req, res) => {
  try {
    const { enrollmentId } = req.params;
    const { sectionId } = req.body;

    if (!sectionId) return res.status(400).json({ error: 'sectionId is required' });

    const result = await moveToSection(parseInt(enrollmentId), parseInt(sectionId));
    if (!result.success) return res.status(400).json({ error: result.reason });

    res.json({ message: `Student moved to section ${result.section.code}`, section: result.section });
  } catch (error) {
    console.error('Move student error:', error);
    res.status(500).json({ error: 'Failed to move student' });
  }
};

// ── Manually assign an unassigned student to a section ───────────────────────
export const manualAssignStudent = async (req, res) => {
  try {
    const { enrollmentId } = req.params;
    const { sectionId } = req.body;

    if (!sectionId) return res.status(400).json({ error: 'sectionId is required' });

    const result = await moveToSection(parseInt(enrollmentId), parseInt(sectionId));
    if (!result.success) return res.status(400).json({ error: result.reason });

    res.json({ message: `Student assigned to section ${result.section.code}`, section: result.section });
  } catch (error) {
    console.error('Manual assign error:', error);
    res.status(500).json({ error: 'Failed to assign student' });
  }
};

// ── Re-run auto-assign for all unassigned approved students ──────────────────
export const autoAssignAll = async (req, res) => {
  try {
    const [unassigned] = await sequelize.query(
      `SELECT id FROM enrollment_records
       WHERE status = 'approved' AND (sectionId IS NULL OR sectionId = '')`,
      {}
    );

    let assigned = 0;
    let failed = 0;
    const failures = [];

    for (const row of unassigned) {
      const result = await autoAssignSection(row.id);
      if (result.assigned) {
        assigned++;
      } else {
        failed++;
        failures.push({ enrollmentId: row.id, reason: result.reason });
      }
    }

    res.json({
      message: `Auto-assign complete: ${assigned} assigned, ${failed} could not be assigned`,
      assigned,
      failed,
      failures
    });
  } catch (error) {
    console.error('Auto-assign all error:', error);
    res.status(500).json({ error: 'Failed to run auto-assign' });
  }
};
