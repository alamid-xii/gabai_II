import test from 'node:test';
import assert from 'node:assert/strict';
import { sequelize } from '../models/db.js';
import { SchoolYear } from '../models/schoolYearModel.js';
const authenticate = sequelize.authenticate;
sequelize.authenticate = async () => {};
const { createSchoolYear, setActiveSchoolYear, closeSchoolYear, getYearEndSummary, createSubject, updateSubject } = await import('./academicController.js');
sequelize.authenticate = authenticate;
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
const tx = { LOCK: { UPDATE: 'UPDATE' } };

test('school years require consecutive years within valid range and cannot be made active through creation', async () => {
  const original = SchoolYear.create;
  try {
    const created = [];
    SchoolYear.create = async body => {
      created.push(body);
      return body;
    };
    const nowYear = new Date().getFullYear();
    for (const year of ['', '2026', '2026-2028', 2026, `${nowYear - 10}-${nowYear - 9}`, `${nowYear + 20}-${nowYear + 21}`]) {
      const res = response(); await createSchoolYear({ body: { year } }, res); assert.equal(res.code, 400);
    }
    const currentYear = `${nowYear}-${nowYear + 1}`;
    const res1 = response(); await createSchoolYear({ body: { year: ` ${currentYear} `, isActive: true } }, res1); assert.equal(res1.code, 201);
    const nextYear = `${nowYear + 1}-${nowYear + 2}`;
    const res2 = response(); await createSchoolYear({ body: { year: nextYear, startMonth: 8, endMonth: 5, isActive: true } }, res2); assert.equal(res2.code, 201);
    assert.deepEqual(created, [
      {
        year: currentYear,
        startMonth: 6,
        endMonth: 3,
        activeEnrollmentTypes: { new: true, old: true, transferee: true, returnee: true },
        isActive: false,
      },
      {
        year: nextYear,
        startMonth: 8,
        endMonth: 5,
        activeEnrollmentTypes: { new: true, old: true, transferee: true, returnee: true },
        isActive: false,
      },
    ]);
  } finally { SchoolYear.create = original; }
});
test('activating a nonexistent year never deactivates the existing year', async () => {
  const originals = { transaction: sequelize.transaction, findAll: SchoolYear.findAll, update: SchoolYear.update };
  try {
    sequelize.transaction = async fn => fn(tx);
    SchoolYear.findAll = async () => [{ id: 1 }];
    let writes = 0; SchoolYear.update = async () => { writes++; };
    const res = response(); await setActiveSchoolYear({ params: { id: '9' } }, res);
    assert.equal(res.code, 404); assert.equal(writes, 0);
  } finally { sequelize.transaction = originals.transaction; SchoolYear.findAll = originals.findAll; SchoolYear.update = originals.update; }
});
test('completion requires a selected year, locked submissions, and complete subject grades', async () => {
  const originals = { transaction: sequelize.transaction, query: sequelize.query, findOne: SchoolYear.findOne };
  try {
    sequelize.transaction = async fn => fn(tx);
    SchoolYear.findOne = async options => { assert.equal(options.where.year, '2026-2027'); return { id: 1 }; };
    for (const scenario of ['missing-window', 'open', 'incomplete', 'ready']) {
      let writes = 0;
      sequelize.query = async (sql, options) => {
        assert.deepEqual(options.replacements, ['2026-2027']); assert.equal(options.transaction, tx);
        if (sql.includes('FROM grading_periods')) return [scenario === 'missing-window' ? [] : [{ id: 1, isOpen: scenario === 'open' }]];
        assert.ok(sql.includes('er.academicYear = ?'));
        if (sql.startsWith('SELECT er.id')) return [[{ id: 1 }, { id: 2 }]];
        if (sql.startsWith('SELECT COUNT')) { assert.ok(sql.includes('es.finalGrade IS NULL')); return [[{ count: scenario === 'incomplete' ? 1 : 0 }]]; }
        assert.ok(sql.includes("WHEN er.lifeStatus = 'retained' THEN 'retained'"));
        assert.ok(sql.includes("'dropped', 'transferred_out'")); writes++; return [null, 2];
      };
      const res = response(); await closeSchoolYear({ body: { schoolYear: '2026-2027' } }, res);
      assert.equal(res.code, scenario === 'ready' ? 200 : 409);
      assert.equal(writes, scenario === 'ready' ? 1 : 0);
      if (scenario === 'ready') assert.equal(res.body.completed, 2);
    }
    const res = response(); await closeSchoolYear({ body: {} }, res); assert.equal(res.code, 400);
  } finally { sequelize.transaction = originals.transaction; sequelize.query = originals.query; SchoolYear.findOne = originals.findOne; }
});
test('submission progress counts only the selected school year and returns numeric totals', async () => {
  const original = sequelize.query;
  try {
    sequelize.query = async (sql, options) => {
      assert.deepEqual(options.replacements, ['2026-2027']); assert.ok(sql.includes('er.academicYear = ?'));
      return [sql.includes('totalSubjects') ? [{ totalSubjects: '10', submitted: '7' }] : [{ students: '5', pendingStudents: '2' }]];
    };
    const res = response(); await getYearEndSummary({ query: { schoolYear: '2026-2027' } }, res);
    assert.deepEqual(res.body, { totalSubjects: 10, submitted: 7, students: 5, pendingStudents: 2 });
  } finally { sequelize.query = original; }
});

test('subject teacher assignment requires an active teacher account and persists its ID', async () => {
  const { User } = await import('../models/userModel.js');
  const { Subject } = await import('../models/subjectModel.js');
  const originals = { findOne: User.findOne, create: Subject.create, findByPk: Subject.findByPk, findAll: Subject.findAll, syFindOne: SchoolYear.findOne };
  try {
    let available = false, written;
    User.findOne = async ({ where }) => { assert.deepEqual(where, { id: 7, role: 'teacher', isActive: true }); return available ? { id: 7, name: 'Teacher' } : null; };
    SchoolYear.findOne = async () => ({ year: '2026-2027' });
    Subject.findAll = async () => [];
    Subject.create = async input => { written = input; return { id: 1, ...input }; };
    const body = { code: 'MATH7', name: 'Math 7', programCode: 'JHS', gradeLevel: 7, teacherId: '7' };
    const denied = response(); await createSubject({ body }, denied); assert.equal(denied.code, 400); assert.equal(written, undefined);
    available = true;
    const allowed = response(); await createSubject({ body }, allowed); assert.equal(allowed.code, 201); assert.equal(written.teacherId, 7);
    assert.equal(written.semester, null);
    assert.equal(written.units, null);
    Subject.findByPk = async () => ({ id: 1, code: 'MATH7', name: 'Math 7', description: 'Math 7', programCode: 'JHS', gradeLevel: 7, schoolYear: '2026-2027', teacherId: 7, update: async input => { written = input; } });
    const cleared = response(); await updateSubject({ params: { id: 1 }, body: { teacherId: null } }, cleared); assert.equal(cleared.code, 200); assert.equal(written.teacherId, null);
  } finally { User.findOne = originals.findOne; Subject.create = originals.create; Subject.findByPk = originals.findByPk; Subject.findAll = originals.findAll; SchoolYear.findOne = originals.syFindOne; }
});

test('JHS and SHS subject validation enforces separate rules, no units, and scope-based uniqueness', async () => {
  const { User } = await import('../models/userModel.js');
  const { Subject } = await import('../models/subjectModel.js');
  const originals = { userFindOne: User.findOne, create: Subject.create, findAll: Subject.findAll, syFindOne: SchoolYear.findOne };
  try {
    User.findOne = async ({ where }) => ({ id: where.id, name: `Teacher ${where.id}` });
    SchoolYear.findOne = async () => ({ year: '2026-2027' });
    const store = [
      { id: 1, code: 'MATH7', name: 'Mathematics 7', description: 'Mathematics 7', programCode: 'JHS', gradeLevel: 7, track: null, semester: null, schoolYear: '2026-2027', teacherId: 7 },
      { id: 2, code: 'GENMATH', name: 'General Mathematics', description: 'General Mathematics', programCode: 'SHS', gradeLevel: 11, track: 'Academic Track', semester: '1st Trimester', schoolYear: '2026-2027', teacherId: 8 },
    ];
    Subject.findAll = async ({ where }) => store.filter(s =>
      s.programCode === where.programCode &&
      s.gradeLevel === where.gradeLevel &&
      (!where.id || s.id !== Object.values(where.id)[0])
    );
    Subject.create = async input => ({ id: store.length + 1, ...input });

    // Subject creation works without a teacher (teachers are assigned per section in Section Management)
    const noTeacher = response();
    await createSubject({ body: { code: 'ENG7', name: 'English 7', programCode: 'JHS', gradeLevel: 7, schoolYear: '2026-2027' } }, noTeacher);
    assert.equal(noTeacher.code, 201);
    assert.equal(noTeacher.body.strand, null);

    // JHS SSC-only subject persists strand = 'SSC'
    const sscOnly = response();
    await createSubject({ body: { code: 'RESEARCH7', name: 'Research 7', programCode: 'JHS', gradeLevel: 7, strand: 'SSC', schoolYear: '2026-2027' } }, sscOnly);
    assert.equal(sscOnly.code, 201);
    assert.equal(sscOnly.body.strand, 'SSC');

    // Duplicate JHS subject code or name in the SAME grade & year is blocked (409)
    const dupJhs = response();
    await createSubject({ body: { code: 'MATH7', name: 'Algebra 7', programCode: 'JHS', gradeLevel: 7, schoolYear: '2026-2027' } }, dupJhs);
    assert.equal(dupJhs.code, 409);

    // Same JHS subject code & name in a DIFFERENT grade (Grade 8) is allowed (201)
    const diffGradeJhs = response();
    await createSubject({ body: { code: 'MATH7', name: 'Mathematics 7', programCode: 'JHS', gradeLevel: 8, schoolYear: '2026-2027' } }, diffGradeJhs);
    assert.equal(diffGradeJhs.code, 201);

    // JHS ignores trimester and stores null units & null semester
    const okJhs = response();
    await createSubject({ body: { code: 'SCI7', name: 'Science 7', details: 'Integrated Science', programCode: 'JHS', gradeLevel: 7, semester: '1st Trimester', schoolYear: '2026-2027', teacherId: 7 } }, okJhs);
    assert.equal(okJhs.code, 201);
    assert.equal(okJhs.body.semester, null);
    assert.equal(okJhs.body.track, null);
    assert.equal(okJhs.body.teacherId, 7);
    assert.equal('units' in okJhs.body, false);

    // SHS rejects non-Academic Track
    const badTrack = response();
    await createSubject({ body: { code: 'TVL11', name: 'Cookery', programCode: 'SHS', gradeLevel: 11, track: 'TVL Track', semester: '1st Trimester', schoolYear: '2026-2027', teacherId: 8 } }, badTrack);
    assert.equal(badTrack.code, 400);

    // Duplicate SHS subject in the SAME grade + Academic Track + trimester + year is blocked (409)
    const dupShs = response();
    await createSubject({ body: { code: 'GENMATH', name: 'General Math Alt', programCode: 'SHS', gradeLevel: 11, track: 'Academic Track', semester: '1st Trimester', schoolYear: '2026-2027' } }, dupShs);
    assert.equal(dupShs.code, 409);

    // SHS same code in a DIFFERENT trimester is allowed
    const okShsTrim2 = response();
    await createSubject({ body: { code: 'GENMATH', name: 'General Mathematics', programCode: 'SHS', gradeLevel: 11, track: 'Academic Track', semester: '2nd Trimester', schoolYear: '2026-2027', teacherId: 8 } }, okShsTrim2);
    assert.equal(okShsTrim2.code, 201);
    assert.equal(okShsTrim2.body.track, 'Academic Track');
    assert.equal(okShsTrim2.body.semester, '2nd Trimester');
  } finally { User.findOne = originals.userFindOne; Subject.create = originals.create; Subject.findAll = originals.findAll; SchoolYear.findOne = originals.syFindOne; }
});
