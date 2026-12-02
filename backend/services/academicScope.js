export const gradeNumber = value => Number(String(value ?? '').replace(/^Grade\s+/i, ''));

export function validateProgramGrade(program, grade) {
  if (!['JHS', 'SHS'].includes(program)) throw new Error('Program must be JHS or SHS.');
  const number = gradeNumber(grade);
  if (!Number.isInteger(number) || (program === 'JHS' ? number < 7 || number > 10 : number < 11 || number > 12)) {
    throw new Error(program === 'JHS' ? 'JHS grades must be 7 to 10.' : 'SHS grades must be 11 or 12.');
  }
}

export function enrollmentTrack(enrollment) {
  return enrollment.educationLevel === 'SHS' ? enrollment.strand : enrollment.sscClass === 'SSC' ? 'SSC' : 'Regular';
}

export function assertSectionCompatible(enrollment, section) {
  validateProgramGrade(enrollment.educationLevel, enrollment.gradeLevel);
  if (section.course !== enrollment.educationLevel || Number(section.yearLevel) !== gradeNumber(enrollment.gradeLevel)
      || !enrollment.academicYear || section.schoolYear !== enrollment.academicYear) {
    throw new Error('The section must match the enrollment program, grade, and school year.');
  }
  const targetTrack = section.strand || (section.course === 'JHS' ? 'Regular' : '');
  if (targetTrack !== enrollmentTrack(enrollment)) throw new Error('The section must match the enrollment strand or class.');
}

export function subjectMatchesScope(subject, section) {
  if (subject.programCode !== section.course || Number(subject.gradeLevel) !== Number(section.yearLevel)) {
    return false;
  }
  if (subject.schoolYear && section.schoolYear && subject.schoolYear !== section.schoolYear) {
    return false;
  }
  // JHS subjects apply throughout the entire academic year to all sections of the same grade level (no trimester).
  if (subject.programCode === 'JHS') {
    return !subject.strand || subject.strand === (section.strand || 'Regular');
  }
  // SHS subjects apply to all sections of the same grade level and exact trimester (Academic Track).
  return subject.semester === section.semester
    && (!subject.strand || subject.strand === section.strand);
}

export function normalizeGradeBound(value) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error('Grade range values must be between 0 and 100.');
  }
  return Math.round(num * 100) / 100;
}

export function validateSectionConfiguration(input) {
  validateProgramGrade(input.course, input.yearLevel);
  if (typeof input.code !== 'string' || !input.code.trim() || input.code.length > 20) throw new Error('Section code is required and must be at most 20 characters.');
  if (!Number.isInteger(Number(input.capacity ?? 40)) || Number(input.capacity ?? 40) < 1 || Number(input.capacity ?? 40) > 100) throw new Error('Capacity must be a whole number between 1 and 100.');
  if (typeof input.schoolYear !== 'string' || !/^\d{4}-\d{4}$/.test(input.schoolYear) || Number(input.schoolYear.slice(5)) !== Number(input.schoolYear.slice(0, 4)) + 1) throw new Error('Use a valid consecutive school year.');
  if (input.course === 'JHS' && input.strand && !['Regular', 'SSC'].includes(input.strand)) throw new Error('JHS class must be Regular or SSC.');
  const minGrade = normalizeGradeBound(input.minGrade);
  const maxGrade = normalizeGradeBound(input.maxGrade);
  if (minGrade !== null && maxGrade !== null && minGrade > maxGrade) {
    throw new Error('Minimum grade cannot be higher than maximum grade.');
  }
}
