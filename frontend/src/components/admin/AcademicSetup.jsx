import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, BookOpen, Calendar, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, GraduationCap, LockKeyhole, Plus, RefreshCw, Search, ShieldCheck, Trash2, Pencil, X } from 'lucide-react';
import { API } from '../../config/api';
import { confirmAction } from '../../utils/confirmAction';
import './AcademicSetup.css';

const TERMS = ['1st Trimester', '2nd Trimester', '3rd Trimester', '1st', '2nd', 'Summer'];
const STRANDS = ['STEM', 'ABM', 'HUMSS', 'TVL', 'Sports', 'Arts and Design'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ENROLLMENT_TYPE_OPTIONS = [
  { key: 'new', label: 'New' },
  { key: 'old', label: 'Continuing' },
  { key: 'transferee', label: 'Transferee' },
  { key: 'returnee', label: 'Returnee' },
];
const computeEndMonth = startMonth => ((Number(startMonth) - 1 + 9) % 12) + 1;
const formatSchoolYearSpan = year => {
  const [startYear, endYear] = String(year.year || '').split('-');
  const start = MONTH_NAMES[(year.startMonth || 6) - 1] || 'June';
  const end = MONTH_NAMES[(year.endMonth || computeEndMonth(year.startMonth || 6)) - 1] || 'March';
  return startYear && endYear ? `${start} ${startYear} – ${end} ${endYear}` : `${start} – ${end}`;
};
const emptySubject = () => ({ code: '', description: '', units: 1, programCode: 'JHS', gradeLevel: 7, semester: '1st Trimester', strand: '', teacherId: '' });
async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, { ...options, headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json', ...options.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || 'The request failed. Please try again.');
  return body;
}
const dateLabel = value => value ? new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet opened';
function Field({ label, children, hint }) {
  return <label className="academic-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
function Modal({ title, subtitle, busy, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="academic-modal" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="academic-modal-heading"><div><h3>{title}</h3><p>{subtitle}</p></div><button type="button" className="academic-icon" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button></div>
    {children}
  </dialog>;
}
function Empty({ title, children }) {
  return <div className="academic-empty"><BookOpen size={28} /><h3>{title}</h3><p>{children}</p></div>;
}

export function AcademicSetup({ mode = 'setup' } = {}) {
  const isSubjectsOnly = mode === 'subjects';
  const [tab, setTab] = useState(isSubjectsOnly ? 'subjects' : 'grading');
  const [subjects, setSubjects] = useState([]);
  const [years, setYears] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [period, setPeriod] = useState(null);
  const [progress, setProgress] = useState(null);
  const [loadedGradingKey, setLoadedGradingKey] = useState('');
  const [gradingError, setGradingError] = useState('');
  const [gradingRevision, setGradingRevision] = useState(0);
  const [busy, setBusy] = useState('');
  const [search, setSearch] = useState('');
  const [program, setProgram] = useState('');
  const [grade, setGrade] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [subjectForm, setSubjectForm] = useState(null);
  const [newYear, setNewYear] = useState(null);
  const [formError, setFormError] = useState('');
  const [codeOpen, setCodeOpen] = useState(false);
  const [titleOpen, setTitleOpen] = useState(false);
  const [teacherQuery, setTeacherQuery] = useState('');
  const [teacherOpen, setTeacherOpen] = useState(false);
  const codeBoxRef = useRef(null);
  const titleBoxRef = useRef(null);
  const teacherBoxRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (codeBoxRef.current && !codeBoxRef.current.contains(event.target)) {
        setCodeOpen(false);
      }
      if (titleBoxRef.current && !titleBoxRef.current.contains(event.target)) {
        setTitleOpen(false);
      }
      if (teacherBoxRef.current && !teacherBoxRef.current.contains(event.target)) {
        setTeacherOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const loading = loadedRevision !== revision;
  const gradingKey = `${selectedYear}:${gradingRevision}:${revision}`;
  const gradingLoading = Boolean(selectedYear && loadedGradingKey !== gradingKey);

  useEffect(() => {
    let cancelled = false;
    Promise.all([request('/academic/subjects'), request('/academic/school-years'), request('/admin/teachers')])
      .then(([subjectData, yearData, teacherData]) => {
        if (!Array.isArray(subjectData) || !Array.isArray(yearData) || !Array.isArray(teacherData)) throw new Error('Could not load academic records.');
        if (cancelled) return;
        setLoadError(''); setSubjects(subjectData); setYears(yearData); setTeachers(teacherData.filter(teacher => teacher.isActive === true || Number(teacher.isActive) === 1));
        setSelectedYear(previous => yearData.some(year => year.year === previous) ? previous : (yearData.find(year => year.isActive) || yearData[0])?.year || '');
      }).catch(error => { if (!cancelled) setLoadError(error.message); })
      .finally(() => { if (!cancelled) setLoadedRevision(revision); });
    return () => { cancelled = true; };
  }, [revision]);

  useEffect(() => {
    if (isSubjectsOnly || !selectedYear) return;
    let cancelled = false;
    const query = `?schoolYear=${encodeURIComponent(selectedYear)}`;
    Promise.all([request(`/admin/grading-periods${query}`), request(`/admin/academic/year-end-summary${query}`)])
      .then(([periods, summary]) => {
        if (!Array.isArray(periods)) throw new Error('Could not load year-end submission.');
        if (!cancelled) { setGradingError(''); setPeriod(periods.find(item => item.quarter === 'FINAL') || null); setProgress(summary); }
      }).catch(error => { if (!cancelled) setGradingError(error.message); })
      .finally(() => { if (!cancelled) setLoadedGradingKey(`${selectedYear}:${gradingRevision}:${revision}`); });
    return () => { cancelled = true; };
  }, [isSubjectsOnly, selectedYear, gradingRevision, revision]);

  const teacherNameById = useMemo(() => {
    const map = new Map();
    for (const t of teachers) map.set(String(t.id), t.name || '');
    return map;
  }, [teachers]);

  const filtered = useMemo(() => subjects.filter(subject => {
    const teacherName = subject.teacherId ? (teacherNameById.get(String(subject.teacherId)) || '') : '';
    return (!program || subject.programCode === program) && (!grade || Number(subject.gradeLevel) === Number(grade)) &&
      (!term || subject.semester === term) && (!search.trim() || `${subject.code} ${subject.description} ${subject.strand || ''} ${teacherName}`.toLowerCase().includes(search.trim().toLowerCase()));
  }), [subjects, teacherNameById, program, grade, term, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  const refresh = useCallback(() => { setRevision(value => value + 1); }, []);

  // Live uniqueness checks for Add / Edit curriculum subject modal
  const siblingSubjects = useMemo(() => {
    if (!subjectForm) return [];
    return subjects.filter(s => !subjectForm.id || Number(s.id) !== Number(subjectForm.id));
  }, [subjects, subjectForm]);

  const subjectCodeMatches = useMemo(() => {
    const q = String(subjectForm?.code || '').trim().toLowerCase();
    if (!q) return [];
    return siblingSubjects
      .filter(s => String(s.code || '').toLowerCase().includes(q) || String(s.description || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [siblingSubjects, subjectForm]);

  const subjectTitleMatches = useMemo(() => {
    const q = String(subjectForm?.description || '').trim().toLowerCase();
    if (!q) return [];
    return siblingSubjects
      .filter(s => String(s.description || '').toLowerCase().includes(q) || String(s.code || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [siblingSubjects, subjectForm]);

  const subjectCodeExact = useMemo(() => {
    const code = String(subjectForm?.code || '').trim().toLowerCase();
    return code ? siblingSubjects.filter(s => String(s.code || '').trim().toLowerCase() === code) : [];
  }, [siblingSubjects, subjectForm]);

  const subjectTitleExact = useMemo(() => {
    const title = String(subjectForm?.description || '').trim().toLowerCase();
    return title ? siblingSubjects.filter(s => String(s.description || '').trim().toLowerCase() === title) : [];
  }, [siblingSubjects, subjectForm]);

  const subjectTeacherConflict = useMemo(() => {
    if (!subjectForm?.teacherId) return null;
    return siblingSubjects.find(s => Number(s.teacherId || 0) === Number(subjectForm.teacherId)) || null;
  }, [siblingSubjects, subjectForm]);

  const occupiedSubjectByTeacherId = useMemo(() => {
    const map = new Map();
    for (const s of siblingSubjects) {
      if (s.teacherId) map.set(String(s.teacherId), s.code);
    }
    return map;
  }, [siblingSubjects]);

  const filteredSubjectTeachers = useMemo(() => {
    const q = teacherQuery.trim().toLowerCase();
    return teachers
      .filter(t => !q || String(t.name || '').toLowerCase().includes(q) || String(t.email || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const aOcc = occupiedSubjectByTeacherId.has(String(a.id)) ? 1 : 0;
        const bOcc = occupiedSubjectByTeacherId.has(String(b.id)) ? 1 : 0;
        if (aOcc !== bOcc) return aOcc - bOcc;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  }, [teachers, teacherQuery, occupiedSubjectByTeacherId]);

  const hasUnmatchedTeacherText = Boolean(subjectForm && teacherQuery.trim() && !subjectForm.teacherId);

  const selectSubjectTeacher = (teacher) => {
    if (!teacher) {
      setSubjectForm(previous => ({ ...previous, teacherId: '' }));
      setTeacherQuery('');
      setTeacherOpen(false);
      return;
    }
    setSubjectForm(previous => ({ ...previous, teacherId: String(teacher.id) }));
    setTeacherQuery(teacher.name);
    setTeacherOpen(false);
  };

  async function mutate(key, path, method, body, message) {
    if (busy) return false;
    setBusy(key); setFormError('');
    try {
      await request(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      toast.success(message); return true;
    } catch (error) { setFormError(error.message); toast.error(error.message); return false; }
    finally { setBusy(''); }
  }
  async function saveSubject(event) {
    event.preventDefault();
    if (hasUnmatchedTeacherText) {
      const msg = 'Please select an assigned teacher from the list, or clear the field to leave it unassigned.';
      setFormError(msg); toast.error(msg); return;
    }
    if (subjectTeacherConflict) {
      const msg = `This teacher is already assigned to subject ${subjectTeacherConflict.code} (${subjectTeacherConflict.description}).`;
      setFormError(msg); toast.error(msg); return;
    }
    const { id, ...body } = subjectForm;
    if (await mutate('subject', id ? `/admin/academic/subjects/${id}` : '/admin/academic/subjects', id ? 'PUT' : 'POST', body, id ? 'Subject updated' : 'Subject added')) { setSubjectForm(null); setCodeOpen(false); setTitleOpen(false); setTeacherOpen(false); refresh(); }
  }
  async function archiveSubject(subject) {
    if (!(await confirmAction({ title: 'Remove curriculum subject?', message: `${subject.code} will be removed from the available curriculum. Existing enrollment records will be preserved.`, confirmText: 'Remove subject' }))) return;
    if (await mutate(`remove-${subject.id}`, `/admin/academic/subjects/${subject.id}`, 'DELETE', undefined, 'Subject removed from curriculum')) refresh();
  }
  const suggestNextStartYear = useCallback(() => {
    const currentYear = new Date().getFullYear();
    const existingStartYears = years
      .map(item => Number(String(item.year || '').split('-')[0]))
      .filter(num => Number.isInteger(num) && num >= 2000);
    if (!existingStartYears.length) return currentYear;
    return Math.max(currentYear, ...existingStartYears) + 1;
  }, [years]);

  async function addYear(event) {
    event.preventDefault();
    const startYear = Number(newYear?.startYear || suggestNextStartYear());
    const academicYear = `${startYear}-${startYear + 1}`;
    const startMonth = Number(newYear?.startMonth || 6);
    const endMonth = computeEndMonth(startMonth);
    if (await mutate('year', '/admin/academic/school-years', 'POST', { year: academicYear, startMonth, endMonth }, `School year ${academicYear} added`)) {
      setSelectedYear(academicYear);
      setNewYear(null);
      refresh();
    }
  }
  async function toggleEnrollmentType(year, typeKey) {
    const current = year.activeEnrollmentTypes || { new: true, old: true, transferee: true, returnee: true };
    const nextValue = !current[typeKey];
    const label = ENROLLMENT_TYPE_OPTIONS.find(opt => opt.key === typeKey)?.label || typeKey;
    if (await mutate(`etype-${year.id}-${typeKey}`, `/admin/academic/school-years/${year.id}/enrollment-types`, 'PUT', { activeEnrollmentTypes: { [typeKey]: nextValue } }, `${label} enrollment ${nextValue ? 'activated' : 'deactivated'} for ${year.year}`)) {
      refresh();
    }
  }
  async function activate(year) {
    if (!(await confirmAction({ title: `Activate ${year.year}?`, message: 'This will become the default school year for academic operations.', confirmText: 'Activate year', variant: 'primary' }))) return;
    if (await mutate(`activate-${year.id}`, `/admin/academic/school-years/${year.id}/activate`, 'PUT', {}, 'Active school year updated')) { setSelectedYear(year.year); refresh(); }
  }
  async function changeWindow() {
    if (!selectedYear || gradingLoading || gradingError) return;
    const action = period?.isOpen ? 'close' : 'open';
    if (period?.isOpen && !(await confirmAction({ title: 'Lock final grades?', message: `Teachers will no longer be able to submit or edit final grades for ${selectedYear}. You can reopen submissions if corrections are needed.`, confirmText: 'Close and lock', variant: 'warning' }))) return;
    if (await mutate('window', period ? `/admin/grading-periods/${period.id}/${action}` : '/admin/grading-periods/setup', period ? 'PUT' : 'POST', { schoolYear: selectedYear }, !period ? 'Submission window created' : action === 'open' ? 'Year-end submissions opened' : 'Final grades locked')) setGradingRevision(value => value + 1);
  }
  async function completeYear() {
    if (!(await confirmAction({ title: `Complete school year ${selectedYear}?`, message: `This will mark ${progress.students} enrolled student(s) in ${selectedYear} as completed so they can re-enroll. Retained students keep their retained status. This action cannot be undone here.`, confirmText: 'Complete school year', variant: 'danger' }))) return;
    if (await mutate('complete', '/admin/academic/close-school-year', 'POST', { schoolYear: selectedYear }, 'School year enrollments completed')) { setGradingRevision(value => value + 1); }
  }
  function openSubject(subject) {
    setFormError('');
    setCodeOpen(false);
    setTitleOpen(false);
    setTeacherOpen(false);
    if (subject) {
      const matchedTeacher = teachers.find(t => String(t.id) === String(subject.teacherId));
      setTeacherQuery(matchedTeacher ? matchedTeacher.name : '');
      setSubjectForm({ id: subject.id, code: subject.code, description: subject.description, units: subject.units, programCode: subject.programCode, gradeLevel: subject.gradeLevel, semester: subject.semester, strand: subject.strand || '', teacherId: subject.teacherId || '' });
    } else {
      setTeacherQuery('');
      setSubjectForm(emptySubject());
    }
  }
  const selectedYearObj = years.find(item => item.year === selectedYear) || null;
  const isSelectedYearActive = Boolean(selectedYearObj?.isActive);
  const ready = Boolean(isSelectedYearActive && progress?.students && !progress.pendingStudents && period && !period.isOpen);
  const percent = progress?.totalSubjects ? Math.round(progress.submitted / progress.totalSubjects * 100) : 0;
  const tabs = [{ id: 'grading', label: 'Year-end grades', icon: GraduationCap }, { id: 'years', label: 'School years', icon: Calendar }];

  return <section className="academic-setup">
    {!isSubjectsOnly && (
      <div className="academic-toolbar"><nav aria-label="Academic setup sections">{tabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{createElement(Icon, { size: 17 })}{label}</button>)}</nav><button className="academic-icon" aria-label="Refresh academic records" disabled={loading || !!busy} onClick={refresh}><RefreshCw size={18} className={loading ? 'animate-spin' : ''} /></button></div>
    )}
    {loading ? <div role="status" className="academic-loading"><RefreshCw size={22} className="animate-spin" />Loading {isSubjectsOnly ? 'curriculum subjects' : 'academic records'}...</div> : loadError ? <div role="alert" className="academic-error">{loadError}<button onClick={refresh}>Try again</button></div> : <>
    {!isSubjectsOnly && tab === 'grading' && <>
      <div className="academic-section-heading"><div><h3>Year-end grade submissions</h3><p>Open the window when teachers are ready. Lock grades after review.</p></div><Field label="School year"><select value={selectedYear} disabled={!!busy} onChange={event => setSelectedYear(event.target.value)}><option value="">Select school year</option>{years.map(year => <option key={year.id} value={year.year}>{year.year}{year.isActive ? ' (Active)' : ''}</option>)}</select></Field></div>
      {!selectedYear ? <Empty title="Start with a school year">Add a school year to begin. <button className="academic-text-button" onClick={() => setTab('years')}>Manage school years <ArrowRight size={15} /></button></Empty> : gradingLoading ? <div role="status" className="academic-loading">Loading submission status...</div> : gradingError ? <div role="alert" className="academic-error">{gradingError}<button onClick={() => setGradingRevision(value => value + 1)}>Try again</button></div> : <>
      <div className="academic-grading-grid"><article className="academic-card academic-window"><div className="academic-card-heading"><span className="academic-overline">FINAL GRADE SUBMISSION</span><span className={`academic-pill ${period?.isOpen ? 'is-green' : ''}`}>{!period ? 'Not set up' : period.isOpen ? 'Open' : 'Locked'}</span></div><h3>{selectedYear}</h3><p>{!period ? 'Prepare a submission window for this school year.' : period.isOpen ? 'Teachers can submit and correct final grades.' : 'Grade submissions and teacher edits are locked.'}</p>
        <div className="academic-steps">{[{ label: 'Set up', done: !!period }, { label: 'Collect grades', done: !!period?.openedAt }, { label: 'Lock & review', done: !!period?.closedAt && !period?.isOpen }].map((step, index) => <div key={step.label} className={step.done ? 'is-done' : ''}><span>{step.done ? <Check size={14} /> : index + 1}</span><small>{step.label}</small></div>)}</div>
        <button className={`academic-button ${period?.isOpen ? 'is-outline' : 'is-primary'}`} disabled={!!busy || (!isSelectedYearActive && !period?.isOpen)} onClick={changeWindow}>{period?.isOpen ? <LockKeyhole size={16} /> : <ArrowRight size={16} />}{busy === 'window' ? 'Updating...' : !period ? 'Set up submission window' : period.isOpen ? 'Close submissions & lock grades' : period.closedAt ? 'Reopen for corrections' : 'Open year-end submissions'}</button>
        {!isSelectedYearActive && !period?.isOpen && <small className="academic-timestamp" style={{ color: '#b45309' }}>Inactive school year — activate {selectedYear} in the School years tab first to set up or open grade submissions.</small>}
        <small className="academic-timestamp">{dateLabel(period?.isOpen ? period.openedAt : period?.closedAt)}</small>
      </article><article className="academic-card"><div className="academic-card-heading"><h4>Submission progress</h4><span className="academic-muted">{percent}%</span></div><div className="academic-progress-number"><strong>{progress?.submitted ?? 0}</strong><span>of {progress?.totalSubjects ?? 0} subject grades submitted</span></div><div className="academic-progress" role="progressbar" aria-label="Final grades submitted" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div style={{ width: `${percent}%` }} /></div><div className="academic-progress-details"><p><UsersIcon />{progress?.students ?? 0} enrolled students</p><p><Clock size={16} />{progress?.pendingStudents ?? 0} students with incomplete records</p></div><p className="academic-note">Review submitted grades in <strong>Section Management / Year-end Grades</strong>.</p></article></div>
      <div className="academic-privacy"><ShieldCheck size={19} /><p><strong>Staff access only.</strong> Teachers submit one final grade per subject. Admin and registrar review the records. Students cannot access grades.</p></div>
      <article className="academic-complete"><div><h4>Complete this school year</h4><p>{ready ? 'Grades are complete and locked. You can now complete the enrolled student records.' : 'All enrolled students need subject assignments and final grades, and submissions must be locked before completion.'}</p></div><button className="academic-button is-outline" disabled={!ready || !!busy} onClick={completeYear}><CheckCircle2 size={16} />{busy === 'complete' ? 'Completing...' : 'Complete school year'}</button></article>
      </>}
    </>}
    {isSubjectsOnly && <article className="academic-card academic-curriculum"><div className="academic-section-heading"><div><h3>Subject curriculum</h3><p>Manage subjects by education level, grade, and offering term.</p></div><div className="flex items-center gap-2"><button className="academic-icon" aria-label="Refresh subjects" disabled={loading || !!busy} onClick={refresh}><RefreshCw size={18} className={loading ? 'animate-spin' : ''} /></button><button className="academic-button is-primary" disabled={!!busy} onClick={() => openSubject()}><Plus size={17} />Add subject</button></div></div>
      <div className="academic-filters"><label className="academic-search"><Search size={17} /><input aria-label="Search subjects" placeholder="Search code, title, teacher, or strand" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label><select aria-label="Filter education level" value={program} onChange={event => { setProgram(event.target.value); setGrade(''); setPage(1); }}><option value="">All levels</option><option>JHS</option><option>SHS</option></select><select aria-label="Filter grade" value={grade} onChange={event => { setGrade(event.target.value); setPage(1); }}><option value="">All grades</option>{(program === 'JHS' ? [7,8,9,10] : program === 'SHS' ? [11,12] : [7,8,9,10,11,12]).map(value => <option key={value} value={value}>Grade {value}</option>)}</select><select aria-label="Filter offering term" value={term} onChange={event => { setTerm(event.target.value); setPage(1); }}><option value="">All offering terms</option>{TERMS.map(value => <option key={value}>{value}</option>)}</select>{(search || program || grade || term) && <button className="academic-text-button" onClick={() => { setSearch(''); setProgram(''); setGrade(''); setTerm(''); setPage(1); }}>Clear filters</button>}</div>
      {!filtered.length ? <Empty title={subjects.length ? 'No matching subjects' : 'Build your curriculum'}>{subjects.length ? 'Try a different search or clear the filters.' : 'Add the subjects offered to Junior and Senior High School students.'}</Empty> : <><div className="academic-table-scroll"><table className="academic-table"><thead><tr>{['Subject', 'Level / Grade', 'Offering term', 'Strand', 'Default teacher', 'Units', 'Actions'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{visible.map(subject => <tr key={subject.id}><td><span className="academic-code">{subject.code}</span><strong>{subject.description}</strong></td><td><span className={`academic-pill ${subject.programCode === 'SHS' ? 'is-purple' : 'is-blue'}`}>{subject.programCode}</span><small>Grade {subject.gradeLevel}</small></td><td>{subject.semester}</td><td>{subject.strand || 'Core / All strands'}</td><td>{teachers.find(teacher => teacher.id === subject.teacherId)?.name || (subject.teacherId ? 'Unavailable teacher' : 'Not assigned')}</td><td>{subject.units}</td><td><div className="academic-row-actions"><button className="academic-icon" aria-label={`Edit ${subject.code}`} disabled={!!busy} onClick={() => openSubject(subject)}><Pencil size={16} /></button><button className="academic-icon is-danger" aria-label={`Remove ${subject.code}`} disabled={!!busy} onClick={() => archiveSubject(subject)}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div><footer className="academic-pagination"><span>{(currentPage - 1) * 10 + 1}-{Math.min(currentPage * 10, filtered.length)} of {filtered.length} subjects</span><div><button className="academic-icon" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18} /></button><span>{currentPage} / {pages}</span><button className="academic-icon" aria-label="Next page" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18} /></button></div></footer></>}
    </article>}
    {!isSubjectsOnly && tab === 'years' && <><div className="academic-section-heading"><div><h3>School years</h3><p>Choose the default school year and configure active enrollment types.</p></div><button className="academic-button is-primary" disabled={!!busy} onClick={() => { setFormError(''); setNewYear({ startYear: suggestNextStartYear(), startMonth: 6 }); }}><Plus size={17} />Add school year</button></div>{!years.length ? <Empty title="Add your first school year">Create a school year, activate it, then set up year-end submissions.</Empty> : <div className="academic-years">{years.map(year => <article key={year.id} className={`academic-card academic-year-card ${year.isActive ? 'is-active' : ''}`}><div className="academic-card-heading"><Calendar size={21} /><span className={`academic-pill ${year.isActive ? 'is-green' : ''}`}>{year.isActive ? 'Active year' : 'Available'}</span></div><h3>{year.year}</h3><p className="text-xs font-medium text-gray-500">{formatSchoolYearSpan(year)}</p><p>{year.isActive ? 'Default year for academic operations' : 'Switch to this year when needed'}</p><div className="mt-2 mb-3"><span className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1.5">Enrollment types</span><div className="flex flex-wrap gap-1.5">{ENROLLMENT_TYPE_OPTIONS.map(opt => { const active = year.activeEnrollmentTypes?.[opt.key] !== false; return <button key={opt.key} type="button" disabled={!!busy} onClick={() => toggleEnrollmentType(year, opt.key)} className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${active ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-gray-100 text-gray-400 border-gray-200 hover:bg-gray-200'}`} title={`Click to ${active ? 'deactivate' : 'activate'} ${opt.label}`}>{opt.label}: {active ? 'On' : 'Off'}</button>; })}</div></div><button className="academic-button is-outline" disabled={!!busy} onClick={() => { setSelectedYear(year.year); setTab('grading'); }}>Manage final grades<ArrowRight size={15} /></button>{!year.isActive && <button className="academic-text-button" disabled={!!busy} onClick={() => activate(year)}>{busy === `activate-${year.id}` ? 'Activating...' : 'Set as active school year'}</button>}</article>)}</div>}</>}
    </>}
    {subjectForm && (
      <Modal title={subjectForm.id ? 'Edit subject' : 'Add curriculum subject'} subtitle="Define the subject offered to your students." busy={!!busy} onClose={() => { setSubjectForm(null); setCodeOpen(false); setTitleOpen(false); setTeacherOpen(false); }}>
        <form onSubmit={saveSubject} className="academic-form">
          {formError && <p role="alert" className="academic-error">{formError}</p>}
          <fieldset disabled={!!busy}>
            <div className="academic-field" ref={codeBoxRef}>
              <span>Subject code</span>
              <div className="relative">
                <input
                  required
                  maxLength={20}
                  autoFocus
                  autoComplete="off"
                  value={subjectForm.code}
                  placeholder="e.g. MATH7"
                  onFocus={() => setCodeOpen(true)}
                  onKeyDown={event => { if (event.key === 'Escape') setCodeOpen(false); }}
                  onChange={event => {
                    setSubjectForm(previous => ({ ...previous, code: event.target.value.toUpperCase() }));
                    setCodeOpen(true);
                  }}
                />
                {codeOpen && subjectCodeMatches.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto py-1">
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 border-b border-gray-100">
                      Existing matching codes
                    </div>
                    {subjectCodeMatches.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSubjectForm(previous => ({
                            ...previous,
                            code: item.code,
                            description: previous.description.trim() ? previous.description : item.description,
                          }));
                          setCodeOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[#001840]">{item.code}</span>
                          <span className="text-gray-500 ml-2 truncate">{item.description}</span>
                        </div>
                        <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {item.programCode} G{item.gradeLevel}{item.strand ? ` · ${item.strand}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {subjectCodeExact.length > 0 && (
                <small style={{ color: '#b45309' }}>
                  Existing in curriculum: {subjectCodeExact.map(s => `${s.programCode} Grade ${s.gradeLevel}${s.strand ? ` (${s.strand})` : ''}`).join(', ')} — duplicate is allowed.
                </small>
              )}
            </div>
            <div className="academic-field" ref={titleBoxRef}>
              <span>Subject title</span>
              <div className="relative">
                <input
                  required
                  maxLength={200}
                  autoComplete="off"
                  value={subjectForm.description}
                  placeholder="e.g. Mathematics 7"
                  onFocus={() => setTitleOpen(true)}
                  onKeyDown={event => { if (event.key === 'Escape') setTitleOpen(false); }}
                  onChange={event => {
                    setSubjectForm(previous => ({ ...previous, description: event.target.value }));
                    setTitleOpen(true);
                  }}
                />
                {titleOpen && subjectTitleMatches.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto py-1">
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 border-b border-gray-100">
                      Existing matching titles
                    </div>
                    {subjectTitleMatches.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSubjectForm(previous => ({
                            ...previous,
                            description: item.description,
                            code: previous.code.trim() ? previous.code : item.code,
                          }));
                          setTitleOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#001840] truncate">{item.description}</div>
                          <div className="font-mono text-[10px] text-gray-400">{item.code}</div>
                        </div>
                        <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {item.programCode} G{item.gradeLevel}{item.strand ? ` · ${item.strand}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {subjectTitleExact.length > 0 && (
                <small style={{ color: '#b45309' }}>
                  Existing in curriculum: {subjectTitleExact.map(s => `${s.code} (${s.programCode} Grade ${s.gradeLevel})`).join(', ')} — duplicate is allowed.
                </small>
              )}
            </div>
            <div className="academic-form-grid">
              <Field label="Education level">
                <select value={subjectForm.programCode} onChange={event => setSubjectForm(previous => ({ ...previous, programCode: event.target.value, gradeLevel: event.target.value === 'JHS' ? 7 : 11, strand: '' }))}>
                  <option>JHS</option>
                  <option>SHS</option>
                </select>
              </Field>
              <Field label="Grade level">
                <select value={subjectForm.gradeLevel} onChange={event => setSubjectForm(previous => ({ ...previous, gradeLevel: Number(event.target.value) }))}>
                  {(subjectForm.programCode === 'JHS' ? [7,8,9,10] : [11,12]).map(value => <option key={value} value={value}>Grade {value}</option>)}
                </select>
              </Field>
            </div>
            {subjectForm.programCode === 'SHS' && (
              <Field label="Strand / Track">
                <select value={subjectForm.strand} onChange={event => setSubjectForm(previous => ({ ...previous, strand: event.target.value }))}>
                  <option value="">Core / All strands</option>
                  {STRANDS.map(value => <option key={value}>{value}</option>)}
                </select>
              </Field>
            )}
            <div className="academic-field" ref={teacherBoxRef}>
              <span>Assigned teacher</span>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={teacherQuery}
                  onFocus={() => setTeacherOpen(true)}
                  onChange={event => {
                    const val = event.target.value;
                    setTeacherQuery(val);
                    setTeacherOpen(true);
                    if (!val.trim()) {
                      setSubjectForm(previous => ({ ...previous, teacherId: '' }));
                    } else if (subjectForm.teacherId) {
                      const current = teachers.find(t => String(t.id) === String(subjectForm.teacherId));
                      if (!current || current.name.toLowerCase() !== val.trim().toLowerCase()) {
                        setSubjectForm(previous => ({ ...previous, teacherId: '' }));
                      }
                    }
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Escape') setTeacherOpen(false);
                  }}
                  placeholder="Type teacher name to search..."
                  autoComplete="off"
                  style={{
                    paddingLeft: '36px',
                    paddingRight: '56px',
                    ...(subjectTeacherConflict || hasUnmatchedTeacherText ? { borderColor: '#ef4444' } : {}),
                  }}
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {(teacherQuery || subjectForm.teacherId) && (
                    <button
                      type="button"
                      onClick={() => selectSubjectTeacher(null)}
                      title="Clear assigned teacher"
                      className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600"
                    >
                      <X size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTeacherOpen(prev => !prev)}
                    tabIndex={-1}
                    aria-label="Toggle teacher list"
                    className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600"
                  >
                    <ChevronDown size={15} className={`transition-transform ${teacherOpen ? 'rotate-180' : ''}`} />
                  </button>
                </div>

                {teacherOpen && (
                  <div className="absolute left-0 right-0 bottom-full mb-1 z-30 bg-white border border-gray-200 rounded-xl shadow-lg max-h-52 overflow-y-auto py-1">
                    <button
                      type="button"
                      onClick={() => selectSubjectTeacher(null)}
                      className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-gray-50 ${
                        !subjectForm.teacherId ? 'text-[#001840] font-medium bg-blue-50/40' : 'text-gray-500'
                      }`}
                    >
                      <span>Not assigned</span>
                      {!subjectForm.teacherId && <Check size={14} className="text-[#001840]" />}
                    </button>

                    {filteredSubjectTeachers.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-gray-400 text-center">
                        No matching teachers found
                      </div>
                    ) : (
                      filteredSubjectTeachers.map(teacher => {
                        const occupiedCode = occupiedSubjectByTeacherId.get(String(teacher.id));
                        const isOccupied = Boolean(occupiedCode);
                        const isSelected = String(subjectForm.teacherId) === String(teacher.id);
                        return (
                          <button
                            key={teacher.id}
                            type="button"
                            disabled={isOccupied}
                            onClick={() => selectSubjectTeacher(teacher)}
                            className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 ${
                              isOccupied
                                ? 'text-gray-400 bg-gray-50/70 cursor-not-allowed'
                                : isSelected
                                  ? 'bg-[#EEF2FF] text-[#001840] font-medium'
                                  : 'text-gray-700 hover:bg-gray-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">{teacher.name}</div>
                              {teacher.email && <div className="text-[11px] text-gray-400 truncate">{teacher.email}</div>}
                            </div>
                            {isOccupied ? (
                              <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-200/80 text-gray-600">
                                Assigned to {occupiedCode}
                              </span>
                            ) : isSelected ? (
                              <Check size={14} className="shrink-0 text-[#001840]" />
                            ) : null}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
              {subjectTeacherConflict ? (
                <small style={{ color: '#dc2626' }}>
                  Already assigned to subject {subjectTeacherConflict.code} ({subjectTeacherConflict.description}).
                </small>
              ) : hasUnmatchedTeacherText ? (
                <small style={{ color: '#d97706' }}>
                  Select a teacher from the list, or clear to leave unassigned.
                </small>
              ) : (
                <small>Default teacher for new enrollments. Use Section Management to change a teacher for a particular section.</small>
              )}
            </div>
          </fieldset>
          <div className="academic-form-actions">
            <button type="button" className="academic-button is-outline" disabled={!!busy} onClick={() => { setSubjectForm(null); setCodeOpen(false); setTitleOpen(false); setTeacherOpen(false); }}>Cancel</button>
            <button className="academic-button is-primary" disabled={!!busy || Boolean(subjectTeacherConflict)}>{busy ? 'Saving...' : 'Save subject'}</button>
          </div>
        </form>
      </Modal>
    )}
    {newYear !== null && (() => {
      const currentYear = new Date().getFullYear();
      const existingYearSet = new Set(years.map(item => String(item.year || '').trim()));
      const startYear = Number(newYear.startYear || suggestNextStartYear());
      const academicYear = `${startYear}-${startYear + 1}`;
      const alreadyExists = existingYearSet.has(academicYear);
      const startMonth = Number(newYear.startMonth || 6);
      const endMonth = computeEndMonth(startMonth);
      const minOptionYear = Math.min(currentYear - 1, startYear);
      const maxOptionYear = Math.max(currentYear + 5, startYear + 2);
      const yearOptions = Array.from({ length: maxOptionYear - minOptionYear + 1 }, (_, idx) => minOptionYear + idx);
      return (
        <Modal
          title="Add school year"
          subtitle="Auto-suggests the next school year, or choose another start year with a 10-month span."
          busy={!!busy}
          onClose={() => setNewYear(null)}
        >
          <form className="academic-form" onSubmit={addYear}>
            {formError && <p role="alert" className="academic-error">{formError}</p>}
            <Field
              label="Academic year"
              hint={alreadyExists ? `School year ${academicYear} already exists.` : 'End year is automatically set to the following calendar year.'}
            >
              <select
                disabled={!!busy}
                value={startYear}
                onChange={event => {
                  setFormError('');
                  setNewYear(previous => ({ ...previous, startYear: Number(event.target.value) }));
                }}
              >
                {yearOptions.map(yr => {
                  const label = `${yr}-${yr + 1}`;
                  const taken = existingYearSet.has(label);
                  return (
                    <option key={yr} value={yr} disabled={taken}>
                      {label}{taken ? ' (Already added)' : ''}
                    </option>
                  );
                })}
              </select>
            </Field>
            <div className="academic-form-grid">
              <Field label={`Start month (${startYear})`}>
                <select
                  disabled={!!busy}
                  value={startMonth}
                  onChange={event => setNewYear(previous => ({ ...previous, startMonth: Number(event.target.value) }))}
                >
                  {MONTH_NAMES.slice(3).map((name, idx) => (
                    <option key={name} value={idx + 4}>{name} {startYear}</option>
                  ))}
                </select>
              </Field>
              <Field label={`End month (${startYear + 1})`} hint="10 months apart">
                <input readOnly value={`${MONTH_NAMES[endMonth - 1]} ${startYear + 1}`} />
              </Field>
            </div>
            <div className="academic-form-actions">
              <button type="button" className="academic-button is-outline" disabled={!!busy} onClick={() => setNewYear(null)}>Cancel</button>
              <button className="academic-button is-primary" disabled={!!busy || alreadyExists}>
                {busy ? 'Saving...' : `Add ${academicYear}`}
              </button>
            </div>
          </form>
        </Modal>
      );
    })()}
  </section>;
}
function UsersIcon() { return <GraduationCap size={16} />; }

export function SubjectCurriculum() {
  return <AcademicSetup mode="subjects" />;
}
