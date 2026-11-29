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
    // Use a JOIN to get accurate real-time counts directly from enrollment_records
    const [sections] = await sequelize.query(`
      SELECT s.id, s.code, s.course, s.yearLevel, s.strand, s.semester,
             s.schoolYear, s.instructor, s.schedule, s.room,
             s.capacity, s.minGrade, s.maxGrade, s.teacherId, s.createdAt, s.updatedAt,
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
      WHERE s.isActive = 1
      GROUP BY s.id
      ORDER BY s.code ASC
    `);

    res.json(sections || []);
  } catch (error) {
    console.error('Get sections error:', error);
    res.status(error.name === 'SequelizeDatabaseError' ? 500 : 400).json({ message: error.message });
  }
};

// Create new section
export const createSection = async (req, res) => {
  try {
    const { code, course, yearLevel, strand, semester, schoolYear, instructor, schedule, room, capacity } = req.body;

    if (!code || !course || !yearLevel || !schoolYear) {
      return res.status(400).json({ 
        message: 'Code, course, yearLevel, and schoolYear are required' 
      });
    }

    const effectiveSemester = semester?.trim() || '1st Trimester';
    validateSectionConfiguration({ ...req.body, capacity: capacity ?? 40 });
    if (!ACADEMIC_TERMS.includes(effectiveSemester)) return res.status(400).json({ message: 'Select a valid academic term.' });
    let adviserId = req.body.teacherId ? Number(req.body.teacherId) : null;
    let adviserName = instructor || null;
    if (adviserId) {
      const teacher = await User.findOne({ where: { id: adviserId, role: 'teacher', isActive: true } });
      if (!teacher) return res.status(400).json({ message: 'Choose an active teacher as adviser.' });
      adviserName = teacher.name;
    }
    const section = await Section.create({
      code,
      course,
      yearLevel,
      strand: strand || null,
      semester: effectiveSemester,
      schoolYear,
      instructor: adviserName,
      teacherId: adviserId,
      schedule: schedule || null,
      room: room || null,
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
    if (code !== undefined)       updateData.code = code;
    if (course !== undefined)     updateData.course = course;
    if (yearLevel !== undefined)  updateData.yearLevel = Number(yearLevel);
    if (strand !== undefined)     updateData.strand = strand || null;  // empty string → null
    if (semester !== undefined)   updateData.semester = semester;
    if (schoolYear !== undefined) updateData.schoolYear = schoolYear;
    if (instructor !== undefined) updateData.instructor = instructor || null;
    if (schedule !== undefined)   updateData.schedule = schedule || null;
    if (room !== undefined)       updateData.room = room || null;
    if (capacity !== undefined)   updateData.capacity = Number(capacity);
    if (teacherId !== undefined)  updateData.teacherId = teacherId || null;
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
    }
    validateSectionConfiguration({ ...section.toJSON(), ...updateData });
    if (!ACADEMIC_TERMS.includes(updateData.semester ?? section.semester)) return res.status(400).json({ message: 'Select a valid academic term.' });
    await sequelize.transaction({ isolationLevel: 'READ COMMITTED' }, async transaction => {
      await Section.findByPk(section.id, { transaction, lock: transaction.LOCK.UPDATE });
      const count = await EnrollmentRecord.count({ where: { sectionId: section.id, status: ['enrolled', 'active'] }, transaction });
      if (updateData.capacity !== undefined && updateData.capacity < count) throw new Error('Capacity cannot be lower than the current number of students.');
      if (count && ['course', 'yearLevel', 'strand', 'schoolYear', 'semester'].some(key => key in updateData && String(updateData[key] ?? '') !== String(section[key] ?? ''))) throw new Error('Move enrolled students before changing the section program, grade, class, year, or term.');
      await section.update(updateData, { transaction });
    });
    res.json(section);
  } catch (error) {
    console.error('Update section error:', error);
    res.status(error.name === 'SequelizeDatabaseError' ? 500 : 400).json({ message: error.message });
  }
};

// Delete section
export const deleteSection = async (req, res) => {
  try {
    const section = await Section.findByPk(req.params.id);
    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    await section.update({ isActive: false });
    res.json({ message: 'Section deleted' });
  } catch (error) {
    console.error('Delete section error:', error);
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
      const [curriculumSubjects] = await sequelize.query(`SELECT sub.code, sub.description, sub.units,
        a.schedule, a.room, CASE WHEN a.id IS NULL THEN du.name ELSE au.name END AS instructor
        FROM subjects sub
        LEFT JOIN section_subject_assignments a ON a.sectionId = ? AND a.subjectCode = sub.code
        LEFT JOIN users du ON du.id = sub.teacherId AND du.role = 'teacher' AND du.isActive = 1
        LEFT JOIN users au ON au.id = a.teacherId AND au.role = 'teacher' AND au.isActive = 1
        WHERE sub.programCode = ? AND sub.gradeLevel = ? AND sub.semester = ? AND sub.isActive = 1
          AND (sub.strand = ? OR sub.strand IS NULL OR sub.strand = '') ORDER BY sub.code`, {
        replacements: [section.id, section.course, section.yearLevel, section.semester, section.strand || (section.course === 'JHS' ? 'Regular' : '')],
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
