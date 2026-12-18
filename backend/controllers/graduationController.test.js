import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGraduationEligibility,
  validateGraduationPayload,
  buildAttachment4History,
} from './graduationController.js';

test('evaluateGraduationEligibility: marks student eligible when all subjects passed', () => {
  const res = evaluateGraduationEligibility(
    { lifeStatus: 'enrolled', soNumber: null },
    [
      { subjectCode: 'MATH12', finalGrade: 88, remarks: 'Passed' },
      { subjectCode: 'ENG12', finalGrade: 92, remarks: 'Passed' },
    ]
  );
  assert.equal(res.eligibility, 'eligible');
  assert.equal(res.passedSubjects, 2);
  assert.equal(res.failedSubjects, 0);
  assert.equal(res.averageGrade, 90);
});

test('evaluateGraduationEligibility: marks pending when any subject lacks finalGrade', () => {
  const res = evaluateGraduationEligibility(
    { lifeStatus: 'enrolled', soNumber: null },
    [
      { subjectCode: 'MATH12', finalGrade: 88, remarks: 'Passed' },
      { subjectCode: 'ENG12', finalGrade: null, remarks: null },
    ]
  );
  assert.equal(res.eligibility, 'pending');
  assert.equal(res.gradedSubjects, 1);
  assert.equal(res.totalSubjects, 2);
});

test('evaluateGraduationEligibility: marks not_eligible when any subject failed or retained', () => {
  const failed = evaluateGraduationEligibility(
    { lifeStatus: 'enrolled', soNumber: null },
    [
      { subjectCode: 'MATH12', finalGrade: 72, remarks: 'Failed' },
      { subjectCode: 'ENG12', finalGrade: 85, remarks: 'Passed' },
    ]
  );
  assert.equal(failed.eligibility, 'not_eligible');
  assert.equal(failed.failedSubjects, 1);

  const retained = evaluateGraduationEligibility(
    { lifeStatus: 'retained', soNumber: null },
    [{ subjectCode: 'MATH12', finalGrade: 85, remarks: 'Passed' }]
  );
  assert.equal(retained.eligibility, 'not_eligible');
});

test('evaluateGraduationEligibility: requires SO number to be marked graduated', () => {
  const withoutSo = evaluateGraduationEligibility(
    { lifeStatus: 'completed', soNumber: '' },
    [{ subjectCode: 'MATH12', finalGrade: 90, remarks: 'Passed' }]
  );
  assert.equal(withoutSo.eligibility, 'eligible');

  const withSo = evaluateGraduationEligibility(
    { lifeStatus: 'completed', soNumber: 'SO No. 2027-00145' },
    [{ subjectCode: 'MATH12', finalGrade: 90, remarks: 'Passed' }]
  );
  assert.equal(withSo.eligibility, 'graduated');
});

test('validateGraduationPayload: enforces DepEd MIMAROPA SO Number format, valid date, and non-empty IDs', () => {
  // Invalid SO formats
  assert.equal(validateGraduationPayload({ enrollmentIds: [1], soNumber: '', graduationDate: '2027-04-15' }).valid, false);
  assert.equal(validateGraduationPayload({ enrollmentIds: [1], soNumber: 'asdas', graduationDate: '2027-04-15' }).valid, false);
  assert.equal(validateGraduationPayload({ enrollmentIds: [1], soNumber: '12345', graduationDate: '2027-04-15' }).valid, false);
  assert.equal(validateGraduationPayload({ enrollmentIds: [1], soNumber: 'SO (R-IVA) (A) No. 0123, s. 2027', graduationDate: '2027-04-15' }).valid, false);
  assert.equal(validateGraduationPayload({ enrollmentIds: [1], soNumber: 'SO (R-IVB) (A) No. 0123', graduationDate: '2027-04-15' }).valid, false);
  assert.equal(validateGraduationPayload({ enrollmentIds: [1], soNumber: 'SO (R-IVB) (A) No. 0123, s. 2027', graduationDate: 'invalid' }).valid, false);
  assert.equal(validateGraduationPayload({ enrollmentIds: [], soNumber: 'SO (R-IVB) (A) No. 0123, s. 2027', graduationDate: '2027-04-15' }).valid, false);

  // Valid DepEd MIMAROPA SO formats
  for (const validSo of [
    'SO (R-IVB) (A) No. 0123, s. 2027',
    'SO (R-IVB) (TVL) No. 0456, s. 2027',
    'SO (IV-B) No. 1234, s. 2027',
    'SO (MIMAROPA) No. 0089, s. 2027',
  ]) {
    const res = validateGraduationPayload({ enrollmentIds: [10, 10, 12], soNumber: `  ${validSo}  `, graduationDate: '2027-04-15' });
    assert.equal(res.valid, true, `Expected valid MIMAROPA SO: ${validSo}`);
    assert.deepEqual(res.enrollmentIds, [10, 12]);
    assert.equal(res.soNumber, validSo);
  }
});

test('buildAttachment4History: maps JHS & SHS semesters into Attachment 4 buckets', () => {
  const records = [
    { id: 1, gradeLevel: 'Grade 7', academicYear: '2021-2022', semester: '' },
    { id: 2, gradeLevel: 'Grade 12', academicYear: '2026-2027', semester: '1st Semester' },
  ];
  const subjMap = new Map([
    [1, [{ subjectCode: 'ENG7', subjectDescription: 'English 7', finalGrade: 88, remarks: 'Passed' }]],
    [2, [
      { subjectCode: 'PR2', subjectDescription: 'Practical Research 2', finalGrade: 91, remarks: 'Passed', subjectSemester: '1st Semester' },
      { subjectCode: 'III', subjectDescription: 'Inquiries, Investigation & Immersion', finalGrade: 93, remarks: 'Passed', subjectSemester: '2nd Semester' },
    ]],
  ]);

  const buckets = buildAttachment4History(records, subjMap);
  assert.equal(buckets.grade7.schoolYear, '2021-2022');
  assert.equal(buckets.grade7.subjects.length, 1);
  assert.equal(buckets.grade12Sem1.subjects.length, 1);
  assert.equal(buckets.grade12Sem2.subjects.length, 1);
  assert.equal(buckets.grade12Sem2.subjects[0].actionTaken, 'Passed');
});
