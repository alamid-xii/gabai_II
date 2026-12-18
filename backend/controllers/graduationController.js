import { sequelize } from '../models/db.js';
import { SystemLog } from '../models/systemLogModel.js';
import { extractClientIp } from '../services/systemLogger.js';

/**
 * Pure helper: compute a Grade 12 student's SO / graduation eligibility
 * from their enrollment record and enrolled subjects.
 */
export function evaluateGraduationEligibility(record, subjects = []) {
  const totalSubjects = subjects.length;
  let gradedSubjects = 0;
  let passedSubjects = 0;
  let failedSubjects = 0;
  let gradeSum = 0;

  for (const subj of subjects) {
    const raw = subj.finalGrade;
    const hasNumeric = raw !== null && raw !== undefined && String(raw).trim() !== '' && Number.isFinite(Number(raw));
    const num = hasNumeric ? Number(raw) : null;
    const remarks = String(subj.remarks || '').trim().toLowerCase();

    if (hasNumeric) {
      gradedSubjects += 1;
      gradeSum += num;
      if (num >= 75 && remarks !== 'failed') {
        passedSubjects += 1;
      } else {
        failedSubjects += 1;
      }
    } else if (remarks === 'passed') {
      gradedSubjects += 1;
      passedSubjects += 1;
    } else if (remarks === 'failed') {
      gradedSubjects += 1;
      failedSubjects += 1;
    }
  }

  const averageGrade = gradedSubjects > 0 && gradeSum > 0
    ? Math.round((gradeSum / gradedSubjects) * 100) / 100
    : null;

  const lifeStatus = String(record?.lifeStatus || 'enrolled').toLowerCase();
  const hasSo = Boolean(String(record?.soNumber || '').trim());

  let eligibility = 'pending';
  let eligibilityReason = '';

  if (lifeStatus === 'completed' && hasSo) {
    eligibility = 'graduated';
    eligibilityReason = `Graduated under ${String(record.soNumber).trim()}`;
  } else if (['dropped', 'transferred_out', 'retained'].includes(lifeStatus)) {
    eligibility = 'not_eligible';
    eligibilityReason = `Life status is ${lifeStatus.replace('_', ' ')}`;
  } else if (failedSubjects > 0) {
    eligibility = 'not_eligible';
    eligibilityReason = `${failedSubjects} failed subject${failedSubjects > 1 ? 's' : ''}`;
  } else if (totalSubjects === 0) {
    eligibility = 'pending';
    eligibilityReason = 'No enrolled subjects assigned yet';
  } else if (gradedSubjects < totalSubjects) {
    const missing = totalSubjects - gradedSubjects;
    eligibility = 'pending';
    eligibilityReason = `${missing} subject${missing > 1 ? 's' : ''} missing final grade`;
  } else {
    eligibility = 'eligible';
    eligibilityReason = 'All Grade 12 subjects passed — Ready for DepEd SO';
  }

  return {
    eligibility,
    eligibilityReason,
    totalSubjects,
    gradedSubjects,
    passedSubjects,
    failedSubjects,
    averageGrade,
  };
}

const MIMAROPA_SO_REGEX = /^SO\s*\((R-?IV-?B|IV-?B|MIMAROPA)\)\s*(\([A-Z]{1,5}\)\s*)?No\.\s*\d+,\s*s\.\s*\d{4}$/i;

/**
 * Pure helper: validate SO Number and Graduation Date inputs for batch graduation.
 */
export function validateGraduationPayload({ enrollmentIds, soNumber, graduationDate }) {
  if (!Array.isArray(enrollmentIds) || enrollmentIds.length === 0) {
    return { valid: false, error: 'Select at least one eligible Grade 12 student.' };
  }
  const cleanIds = [...new Set(enrollmentIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (cleanIds.length === 0) {
    return { valid: false, error: 'Invalid student enrollment IDs provided.' };
  }

  const cleanSo = String(soNumber || '').trim();
  if (!cleanSo) {
    return { valid: false, error: 'DepEd Special Order (SO) Number is required before marking students as graduated.' };
  }
  if (cleanSo.length > 100 || !MIMAROPA_SO_REGEX.test(cleanSo)) {
    return {
      valid: false,
      error: 'Invalid DepEd MIMAROPA SO Number format. Expected: SO (R-IVB) (Track) No. XXXX, s. YYYY (e.g., SO (R-IVB) (A) No. 0123, s. 2027).',
    };
  }

  const cleanDate = String(graduationDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || Number.isNaN(new Date(`${cleanDate}T00:00:00Z`).getTime())) {
    return { valid: false, error: 'A valid Graduation Date (YYYY-MM-DD) is required.' };
  }

  return {
    valid: true,
    enrollmentIds: cleanIds,
    soNumber: cleanSo,
    graduationDate: cleanDate,
  };
}

/**
 * Pure helper: map historical enrollment records + subjects into DepEd Attachment 4 buckets.
 */
export function buildAttachment4History(records = [], subjectsByEnrollmentId = new Map()) {
  const buckets = {
    grade7: { schoolYear: '', subjects: [] },
    grade8: { schoolYear: '', subjects: [] },
    grade9: { schoolYear: '', subjects: [] },
    grade10: { schoolYear: '', subjects: [] },
    grade11Sem1: { schoolYear: '', subjects: [] },
    grade11Sem2: { schoolYear: '', subjects: [] },
    grade12Sem1: { schoolYear: '', subjects: [] },
    grade12Sem2: { schoolYear: '', subjects: [] },
  };

  for (const rec of records) {
    const gl = String(rec.gradeLevel || '').trim().toLowerCase();
    const recSem = String(rec.semester || '').trim().toLowerCase();
    const sy = rec.academicYear || '';
    const subjs = subjectsByEnrollmentId.get(rec.id) || [];

    const formatSubj = (s) => {
      const hasGrade = s.finalGrade !== null && s.finalGrade !== undefined && String(s.finalGrade).trim() !== '';
      const num = hasGrade ? Number(s.finalGrade) : null;
      const actionTaken = s.remarks
        ? String(s.remarks)
        : (num !== null && Number.isFinite(num) ? (num >= 75 ? 'Passed' : 'Failed') : '');
      return {
        code: s.subjectCode || '',
        description: s.subjectDescription || s.subjectCode || '',
        finalGrade: num !== null && Number.isFinite(num) ? num : '',
        actionTaken,
      };
    };

    if (gl === 'grade 7') {
      if (!buckets.grade7.schoolYear && sy) buckets.grade7.schoolYear = sy;
      buckets.grade7.subjects.push(...subjs.map(formatSubj));
    } else if (gl === 'grade 8') {
      if (!buckets.grade8.schoolYear && sy) buckets.grade8.schoolYear = sy;
      buckets.grade8.subjects.push(...subjs.map(formatSubj));
    } else if (gl === 'grade 9') {
      if (!buckets.grade9.schoolYear && sy) buckets.grade9.schoolYear = sy;
      buckets.grade9.subjects.push(...subjs.map(formatSubj));
    } else if (gl === 'grade 10') {
      if (!buckets.grade10.schoolYear && sy) buckets.grade10.schoolYear = sy;
      buckets.grade10.subjects.push(...subjs.map(formatSubj));
    } else if (gl === 'grade 11' || gl === 'grade 12') {
      const prefix = gl === 'grade 11' ? 'grade11' : 'grade12';
      for (const s of subjs) {
        const subjSem = String(s.subjectSemester || recSem || '').trim().toLowerCase();
        const isSecondSem = subjSem.includes('2') || subjSem.includes('second');
        const key = isSecondSem ? `${prefix}Sem2` : `${prefix}Sem1`;
        if (!buckets[key].schoolYear && sy) buckets[key].schoolYear = sy;
        buckets[key].subjects.push(formatSubj(s));
      }
      // Ensure school year is set even if no subjects yet
      if (subjs.length === 0 && sy) {
        const isSecondSem = recSem.includes('2') || recSem.includes('second');
        const key = isSecondSem ? `${prefix}Sem2` : `${prefix}Sem1`;
        if (!buckets[key].schoolYear) buckets[key].schoolYear = sy;
      }
    }
  }

  return buckets;
}

/**
 * GET /api/registrar/graduation/candidates
 * Lists Grade 12 students with computed SO eligibility, grouped/filterable by
 * academicYear, sectionId, strand, eligibility, and search.
 */
export const getGraduationCandidates = async (req, res) => {
  try {
    const { academicYear, sectionId, strand, eligibility, search } = req.query;

    // Resolve default academic year to active SY if not specified
    let selectedYear = academicYear || '';
    const [schoolYears] = await sequelize.query(
      `SELECT year, isActive FROM school_years ORDER BY year DESC`
    );
    if (!selectedYear && academicYear !== 'all') {
      const active = (schoolYears || []).find((sy) => sy.isActive);
      if (active?.year) selectedYear = active.year;
    }

    const whereClauses = [
      `er.gradeLevel = 'Grade 12'`,
      `er.status IN ('enrolled', 'active', 'completed')`,
      `COALESCE(er.lifeStatus, 'enrolled') NOT IN ('dropped', 'transferred_out')`,
    ];
    const replacements = [];

    if (selectedYear && selectedYear !== 'all') {
      whereClauses.push(`er.academicYear = ?`);
      replacements.push(selectedYear);
    }

    const [records] = await sequelize.query(
      `SELECT
         er.id,
         er.userId,
         er.studentNumber,
         er.lrn,
         er.firstName,
         er.middleName,
         er.familyName,
         er.sex,
         er.dateOfBirth,
         er.gradeLevel,
         er.strand,
         er.sectionId,
         er.sectionName,
         er.academicYear,
         er.status,
         er.lifeStatus,
         er.soNumber,
         er.graduationDate,
         s.code AS resolvedSectionName,
         s.strand AS resolvedSectionStrand
       FROM enrollment_records er
       LEFT JOIN sections s ON s.id = er.sectionId
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY COALESCE(s.code, er.sectionName, 'Unassigned') ASC, er.familyName ASC, er.firstName ASC`,
      { replacements }
    );

    const enrollmentIds = (records || []).map((r) => r.id);
    const subjectsMap = new Map();

    if (enrollmentIds.length > 0) {
      const [subjects] = await sequelize.query(
        `SELECT enrollmentId, subjectCode, subjectDescription, finalGrade, remarks
         FROM enrollment_subjects
         WHERE enrollmentId IN (?) AND status = 'enrolled'`,
        { replacements: [enrollmentIds] }
      );
      for (const s of subjects || []) {
        if (!subjectsMap.has(s.enrollmentId)) subjectsMap.set(s.enrollmentId, []);
        subjectsMap.get(s.enrollmentId).push(s);
      }
    }

    const allCandidates = (records || []).map((rec) => {
      const evalResult = evaluateGraduationEligibility(rec, subjectsMap.get(rec.id) || []);
      return {
        id: rec.id,
        userId: rec.userId,
        studentNumber: rec.studentNumber || '',
        lrn: rec.lrn || '',
        firstName: rec.firstName || '',
        middleName: rec.middleName || '',
        familyName: rec.familyName || '',
        suffix: rec.suffix || '',
        fullName: [rec.familyName, [rec.firstName, rec.middleName, rec.suffix].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', '),
        sex: rec.sex || '',
        dateOfBirth: rec.dateOfBirth || null,
        gradeLevel: rec.gradeLevel,
        strand: rec.strand || rec.resolvedSectionStrand || '',
        sectionId: rec.sectionId || null,
        sectionName: rec.resolvedSectionName || rec.sectionName || 'Unassigned',
        academicYear: rec.academicYear || '',
        status: rec.status,
        lifeStatus: rec.lifeStatus || 'enrolled',
        soNumber: rec.soNumber || null,
        graduationDate: rec.graduationDate || null,
        ...evalResult,
      };
    });

    // Build section & strand filter options from all Grade 12 candidates of that year
    const sectionMap = new Map();
    const strandSet = new Set();
    for (const c of allCandidates) {
      if (c.strand) strandSet.add(c.strand);
      if (c.sectionId) {
        if (!sectionMap.has(c.sectionId)) {
          sectionMap.set(c.sectionId, {
            id: c.sectionId,
            name: c.sectionName,
            strand: c.strand,
            total: 0,
            eligible: 0,
            graduated: 0,
            pending: 0,
            notEligible: 0,
          });
        }
        const entry = sectionMap.get(c.sectionId);
        entry.total += 1;
        if (c.eligibility === 'eligible') entry.eligible += 1;
        else if (c.eligibility === 'graduated') entry.graduated += 1;
        else if (c.eligibility === 'pending') entry.pending += 1;
        else entry.notEligible += 1;
      }
    }

    // Apply optional filters
    let filtered = allCandidates;
    if (sectionId && sectionId !== 'all') {
      filtered = filtered.filter((c) => String(c.sectionId) === String(sectionId));
    }
    if (strand && strand !== 'all') {
      filtered = filtered.filter((c) => String(c.strand).toLowerCase() === String(strand).toLowerCase());
    }
    if (eligibility && eligibility !== 'all') {
      filtered = filtered.filter((c) => c.eligibility === eligibility);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter((c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.lrn.toLowerCase().includes(q) ||
        c.studentNumber.toLowerCase().includes(q) ||
        String(c.soNumber || '').toLowerCase().includes(q)
      );
    }

    const summary = {
      total: allCandidates.length,
      eligible: allCandidates.filter((c) => c.eligibility === 'eligible').length,
      pending: allCandidates.filter((c) => c.eligibility === 'pending').length,
      notEligible: allCandidates.filter((c) => c.eligibility === 'not_eligible').length,
      graduated: allCandidates.filter((c) => c.eligibility === 'graduated').length,
    };

    res.json({
      academicYear: selectedYear || 'all',
      schoolYears: (schoolYears || []).map((sy) => sy.year),
      sections: Array.from(sectionMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      strands: Array.from(strandSet).sort(),
      summary,
      candidates: filtered,
    });
  } catch (err) {
    console.error('getGraduationCandidates error:', err);
    res.status(500).json({ error: 'Failed to load Grade 12 graduation candidates' });
  }
};

/**
 * GET /api/registrar/graduation/batch-so
 * Returns full Attachment 4 (DepEd Student's Graduation Form) data for:
 *  - a Track/Strand across all its Grade 12 sections (`strand`)
 *  - a specific Grade 12 section (`sectionId`)
 *  - a specific checked batch (`enrollmentIds`, comma-separated)
 *  - or a single student (`enrollmentId`, for quick preview)
 */
export const getBatchSoData = async (req, res) => {
  try {
    const { sectionId, strand, enrollmentId, enrollmentIds, academicYear, includePending } = req.query;
    const allowPending = String(includePending || 'false').toLowerCase() === 'true';

    const parsedIds = enrollmentIds
      ? String(enrollmentIds).split(',').map((v) => Number(v.trim())).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    if (!sectionId && !strand && !enrollmentId && parsedIds.length === 0) {
      return res.status(400).json({ error: 'Select a Strand, Section, or checked students to generate Attachment 4 SO data.' });
    }

    const whereClauses = [
      `er.gradeLevel = 'Grade 12'`,
      `er.status IN ('enrolled', 'active', 'completed')`,
      `COALESCE(er.lifeStatus, 'enrolled') NOT IN ('dropped', 'transferred_out')`,
    ];
    const replacements = [];

    if (enrollmentId) {
      whereClauses.push(`er.id = ?`);
      replacements.push(Number(enrollmentId));
    } else if (parsedIds.length > 0) {
      whereClauses.push(`er.id IN (?)`);
      replacements.push(parsedIds);
    } else {
      if (sectionId && sectionId !== 'all') {
        whereClauses.push(`er.sectionId = ?`);
        replacements.push(Number(sectionId));
      }
      if (strand && strand !== 'all') {
        whereClauses.push(`LOWER(COALESCE(er.strand, s.strand, '')) = LOWER(?)`);
        replacements.push(String(strand).trim());
      }
      if (academicYear && academicYear !== 'all') {
        whereClauses.push(`er.academicYear = ?`);
        replacements.push(academicYear);
      }
    }

    const [targetRecords] = await sequelize.query(
      `SELECT
         er.*,
         s.code AS resolvedSectionName,
         s.strand AS resolvedSectionStrand,
         s.instructor AS sectionAdviser
       FROM enrollment_records er
       LEFT JOIN sections s ON s.id = er.sectionId
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY er.familyName ASC, er.firstName ASC`,
      { replacements }
    );

    if (!targetRecords || targetRecords.length === 0) {
      return res.status(404).json({ error: 'No Grade 12 students found for the selected section or record.' });
    }

    // Fetch current Grade 12 subjects to evaluate eligibility
    const targetIds = targetRecords.map((r) => r.id);
    const [currentSubjects] = await sequelize.query(
      `SELECT enrollmentId, subjectCode, subjectDescription, finalGrade, remarks
       FROM enrollment_subjects
       WHERE enrollmentId IN (?) AND status = 'enrolled'`,
      { replacements: [targetIds] }
    );
    const currentSubjMap = new Map();
    for (const s of currentSubjects || []) {
      if (!currentSubjMap.has(s.enrollmentId)) currentSubjMap.set(s.enrollmentId, []);
      currentSubjMap.get(s.enrollmentId).push(s);
    }

    // Filter eligible students for batch mode (single enrollmentId preview always shows that student)
    const eligibleTargets = [];
    const skippedStudents = [];

    for (const rec of targetRecords) {
      const evalResult = evaluateGraduationEligibility(rec, currentSubjMap.get(rec.id) || []);
      const include =
        Boolean(enrollmentId) ||
        evalResult.eligibility === 'eligible' ||
        evalResult.eligibility === 'graduated' ||
        (allowPending && evalResult.eligibility === 'pending');

      if (include) {
        eligibleTargets.push({ rec, evalResult });
      } else {
        skippedStudents.push({
          id: rec.id,
          fullName: `${rec.familyName || ''}, ${rec.firstName || ''}`.trim(),
          eligibility: evalResult.eligibility,
          reason: evalResult.eligibilityReason,
        });
      }
    }

    if (eligibleTargets.length === 0) {
      return res.status(400).json({
        error: 'No eligible Grade 12 students found in this section. Ensure all subject final grades are encoded and passed (or enable "Include Pending Grades" for draft preview).',
        skippedStudents,
      });
    }

    // Fetch ALL historical enrollment records (Grade 7 - Grade 12) for these students
    const userIds = [...new Set(eligibleTargets.map((t) => t.rec.userId).filter(Boolean))];
    const lrns = [...new Set(eligibleTargets.map((t) => String(t.rec.lrn || '').trim()).filter(Boolean))];

    const historyWhere = [];
    const historyRepl = [];
    if (userIds.length > 0) {
      historyWhere.push(`userId IN (?)`);
      historyRepl.push(userIds);
    }
    if (lrns.length > 0) {
      historyWhere.push(`(lrn IS NOT NULL AND lrn <> '' AND lrn IN (?))`);
      historyRepl.push(lrns);
    }

    let allHistoryRecords = [];
    if (historyWhere.length > 0) {
      const [hist] = await sequelize.query(
        `SELECT id, userId, lrn, gradeLevel, semester, academicYear, strand, sectionName,
                grade6School, grade6SchoolAddress, grade6SYStart, grade6SYEnd, grade6Average
         FROM enrollment_records
         WHERE (${historyWhere.join(' OR ')})
           AND status IN ('enrolled', 'active', 'completed')
         ORDER BY academicYear ASC, id ASC`,
        { replacements: historyRepl }
      );
      allHistoryRecords = hist || [];
    }

    const histIds = allHistoryRecords.map((h) => h.id);
    const histSubjMap = new Map();
    if (histIds.length > 0) {
      const [histSubjs] = await sequelize.query(
        `SELECT es.enrollmentId, es.subjectCode, es.subjectDescription, es.finalGrade, es.remarks,
                subj.semester AS subjectSemester
         FROM enrollment_subjects es
         LEFT JOIN subjects subj ON subj.id = es.subjectId
         WHERE es.enrollmentId IN (?) AND es.status = 'enrolled'
         ORDER BY es.id ASC`,
        { replacements: [histIds] }
      );
      for (const s of histSubjs || []) {
        if (!histSubjMap.has(s.enrollmentId)) histSubjMap.set(s.enrollmentId, []);
        histSubjMap.get(s.enrollmentId).push(s);
      }
    }

    const students = eligibleTargets.map(({ rec, evalResult }) => {
      const recLrn = String(rec.lrn || '').trim();
      const studentHist = allHistoryRecords.filter(
        (h) => h.userId === rec.userId || (recLrn && String(h.lrn || '').trim() === recLrn)
      );
      // Fallback Grade 6 info from any historical record if missing on Grade 12 record
      const g6Source = studentHist.find((h) => h.grade6School || h.grade6Average) || rec;
      const historyBuckets = buildAttachment4History(studentHist, histSubjMap);

      return {
        enrollmentId: rec.id,
        studentNumber: rec.studentNumber || '',
        lrn: rec.lrn || '',
        familyName: rec.familyName || '',
        firstName: rec.firstName || '',
        middleName: rec.middleName || '',
        suffix: rec.suffix || '',
        fullName: [rec.familyName, [rec.firstName, rec.middleName, rec.suffix].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', '),
        sex: rec.sex || '',
        dateOfBirth: rec.dateOfBirth || '',
        strand: rec.strand || rec.resolvedSectionStrand || '',
        sectionName: rec.resolvedSectionName || rec.sectionName || '',
        academicYear: rec.academicYear || '',
        soNumber: rec.soNumber || '',
        graduationDate: rec.graduationDate || '',
        eligibility: evalResult.eligibility,
        averageGrade: evalResult.averageGrade,
        elementary: {
          school: rec.grade6School || g6Source?.grade6School || '',
          schoolAddress: rec.grade6SchoolAddress || g6Source?.grade6SchoolAddress || '',
          schoolYear: [
            rec.grade6SYStart || g6Source?.grade6SYStart,
            rec.grade6SYEnd || g6Source?.grade6SYEnd,
          ].filter(Boolean).join('-'),
          average: rec.grade6Average || g6Source?.grade6Average || '',
        },
        history: historyBuckets,
      };
    });

    const firstRec = eligibleTargets[0].rec;
    const batchLabel = sectionId && sectionId !== 'all'
      ? (firstRec.resolvedSectionName || firstRec.sectionName || 'Grade 12')
      : strand && strand !== 'all'
        ? `Grade 12 — ${String(strand).toUpperCase()} Batch`
        : parsedIds.length > 0
          ? `Selected Grade 12 Batch (${students.length})`
          : (firstRec.resolvedSectionName || firstRec.sectionName || 'Grade 12');

    res.json({
      section: {
        id: sectionId && sectionId !== 'all' ? (firstRec.sectionId || null) : null,
        name: batchLabel,
        strand: (strand && strand !== 'all' ? strand : (firstRec.strand || firstRec.resolvedSectionStrand || '')),
        academicYear: firstRec.academicYear || academicYear || '',
        adviser: firstRec.sectionAdviser || '',
      },
      school: {
        name: 'EASTERN MINDORO COLLEGE, INC.',
        address: 'Bagong Bayan II, Bongabong, Oriental Mindoro',
        principal: 'CORAZON V. MACARAEG',
        principalTitle: 'High School Principal',
      },
      students,
      skippedStudents,
    });
  } catch (err) {
    console.error('getBatchSoData error:', err);
    res.status(500).json({ error: 'Failed to load Attachment 4 SO data' });
  }
};

/**
 * POST /api/registrar/graduation/mark-graduated
 * Strictly requires DepEd SO Number + Graduation Date, verifies every selected
 * Grade 12 student is Eligible (all subjects passed, none pending/failed), and
 * permanently marks them Graduated (`status = 'completed'`, `lifeStatus = 'completed'`,
 * `soNumber`, `graduationDate`).
 */
export const markBatchGraduated = async (req, res) => {
  try {
    const check = validateGraduationPayload(req.body || {});
    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }

    const { enrollmentIds, soNumber, graduationDate } = check;

    const [records] = await sequelize.query(
      `SELECT id, userId, firstName, familyName, gradeLevel, status, lifeStatus, soNumber, sectionName, academicYear
       FROM enrollment_records
       WHERE id IN (?)`,
      { replacements: [enrollmentIds] }
    );

    if (!records || records.length !== enrollmentIds.length) {
      return res.status(404).json({ error: 'One or more selected enrollment records were not found.' });
    }

    const [subjects] = await sequelize.query(
      `SELECT enrollmentId, subjectCode, finalGrade, remarks
       FROM enrollment_subjects
       WHERE enrollmentId IN (?) AND status = 'enrolled'`,
      { replacements: [enrollmentIds] }
    );
    const subjMap = new Map();
    for (const s of subjects || []) {
      if (!subjMap.has(s.enrollmentId)) subjMap.set(s.enrollmentId, []);
      subjMap.get(s.enrollmentId).push(s);
    }

    const ineligible = [];
    const readyIds = [];

    for (const rec of records) {
      const label = `${rec.familyName || ''}, ${rec.firstName || ''}`.trim() || `ID #${rec.id}`;
      if (String(rec.gradeLevel || '').trim() !== 'Grade 12') {
        ineligible.push(`${label} (not Grade 12)`);
        continue;
      }
      const evalResult = evaluateGraduationEligibility(rec, subjMap.get(rec.id) || []);
      if (evalResult.eligibility === 'graduated') {
        ineligible.push(`${label} (already graduated under ${rec.soNumber})`);
        continue;
      }
      if (evalResult.eligibility !== 'eligible') {
        ineligible.push(`${label} (${evalResult.eligibilityReason})`);
        continue;
      }
      readyIds.push(rec.id);
    }

    if (ineligible.length > 0) {
      return res.status(400).json({
        error: `Cannot mark as graduated. The following student(s) are not eligible: ${ineligible.join('; ')}`,
        ineligible,
      });
    }

    const tx = await sequelize.transaction();
    try {
      await sequelize.query(
        `UPDATE enrollment_records
         SET status = 'completed',
             lifeStatus = 'completed',
             lifeStatusReason = ?,
             lifeStatusDate = ?,
             lifeStatusUpdatedBy = ?,
             soNumber = ?,
             graduationDate = ?,
             updatedAt = NOW()
         WHERE id IN (?)`,
        {
          replacements: [
            `Graduated (SHS) — ${soNumber}`,
            graduationDate,
            req.user.id,
            soNumber,
            graduationDate,
            readyIds,
          ],
          transaction: tx,
        }
      );
      await tx.commit();
    } catch (txErr) {
      await tx.rollback();
      throw txErr;
    }

    // Write audit log
    try {
      await SystemLog.create({
        userId: req.user.id,
        userName: req.user.name || req.user.email || 'Registrar',
        userRole: req.user.role || 'registrar',
        action: 'BATCH_GRADUATE_SO',
        category: 'graduation',
        severity: 'info',
        description: `Marked ${readyIds.length} Grade 12 student(s) as Graduated under ${soNumber} (Graduation Date: ${graduationDate}).`,
        ipAddress: extractClientIp(req),
        metadata: {
          soNumber,
          graduationDate,
          count: readyIds.length,
          enrollmentIds: readyIds,
          sectionName: records[0]?.sectionName || null,
          academicYear: records[0]?.academicYear || null,
        },
      });
    } catch (logErr) {
      console.warn('SystemLog write failed (BATCH_GRADUATE_SO):', logErr.message);
    }

    res.json({
      message: `Successfully marked ${readyIds.length} Grade 12 student(s) as Graduated under ${soNumber}.`,
      graduatedCount: readyIds.length,
      soNumber,
      graduationDate,
      enrollmentIds: readyIds,
    });
  } catch (err) {
    console.error('markBatchGraduated error:', err);
    res.status(500).json({ error: 'Failed to mark students as graduated' });
  }
};
