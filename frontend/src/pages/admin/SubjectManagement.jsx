import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Eye,
  GraduationCap,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { API } from '../../config/api';
import { confirmAction } from '../../utils/confirmAction';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';

const JHS_GRADES = [7, 8, 9, 10];
const SHS_GRADES = [11, 12];
const SHS_TRACK = 'Academic Track';
const JHS_CLASS_TYPES = [
  { value: '', label: 'All JHS Sections (Regular & SSC)' },
  { value: 'SSC', label: 'SSC Only (Special Science Class)' },
  { value: 'Regular', label: 'Regular Only' },
];
const SHS_TRIMESTERS = [
  { value: '1st Trimester', label: 'First Trimester' },
  { value: '2nd Trimester', label: 'Second Trimester' },
  { value: '3rd Trimester', label: 'Third Trimester' },
];
const PAGE_SIZE = 10;

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.message || body.error || 'Request failed. Please try again.');
  }
  return body;
}

function formatTrimesterLabel(value) {
  const found = SHS_TRIMESTERS.find(t => t.value === value);
  return found ? found.label : (value || '—');
}

function formatJhsClassType(strand) {
  if (strand === 'SSC') return 'SSC Only';
  if (strand === 'Regular') return 'Regular Only';
  return 'All JHS';
}

function SubjectFormModal({ level, subject, schoolYear, existingSubjects, onClose, onSaved }) {
  const isEdit = Boolean(subject);
  const isSHS = level === 'SHS';

  const [form, setForm] = useState(
    isEdit
      ? {
          gradeLevel: String(subject.gradeLevel),
          strand: !isSHS ? (subject.strand || '') : '',
          track: isSHS ? (subject.track || SHS_TRACK) : '',
          semester: isSHS ? (subject.semester || '1st Trimester') : '',
          code: subject.code || '',
          name: subject.name || subject.description || '',
        }
      : {
          gradeLevel: isSHS ? '11' : '7',
          strand: '',
          track: isSHS ? SHS_TRACK : '',
          semester: isSHS ? '1st Trimester' : '',
          code: '',
          name: '',
        }
  );
  const [saving, setSaving] = useState(false);

  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const sameScopeSubjects = useMemo(() => {
    const targetGrade = Number(form.gradeLevel);
    const targetYear = String(schoolYear || '').trim();
    return (existingSubjects || []).filter(item => {
      if (item.isActive === false || Number(item.isActive) === 0) return false;
      if (isEdit && Number(item.id) === Number(subject.id)) return false;
      if (item.programCode !== level) return false;
      if (Number(item.gradeLevel) !== targetGrade) return false;
      const itemYear = String(item.schoolYear || '').trim();
      if (targetYear && itemYear && itemYear !== targetYear) return false;
      if (isSHS) {
        const itemTrack = String(item.track || SHS_TRACK).trim();
        if (itemTrack !== SHS_TRACK) return false;
        if (String(item.semester || '') !== String(form.semester || '')) return false;
      }
      return true;
    });
  }, [existingSubjects, isEdit, subject, level, isSHS, form.gradeLevel, form.semester, schoolYear]);

  const normalizedCode = form.code.trim().toLowerCase();
  const normalizedName = form.name.trim().toLowerCase();

  const codeConflict = normalizedCode
    ? sameScopeSubjects.find(item => String(item.code || '').trim().toLowerCase() === normalizedCode)
    : null;
  const nameConflict = normalizedName
    ? sameScopeSubjects.find(item => String(item.name || item.description || '').trim().toLowerCase() === normalizedName)
    : null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.code.trim()) {
      toast.error('Subject code is required.');
      return;
    }
    if (!form.name.trim()) {
      toast.error('Subject name is required.');
      return;
    }
    if (codeConflict) {
      toast.error(`Subject code "${form.code.trim()}" already exists for Grade ${form.gradeLevel}${isSHS ? ` (${formatTrimesterLabel(form.semester)})` : ''}.`);
      return;
    }
    if (nameConflict) {
      toast.error(`Subject "${form.name.trim()}" already exists for Grade ${form.gradeLevel}${isSHS ? ` (${formatTrimesterLabel(form.semester)})` : ''}.`);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        programCode: level,
        gradeLevel: Number(form.gradeLevel),
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        schoolYear: schoolYear || null,
        ...(isSHS
          ? { track: SHS_TRACK, semester: form.semester, strand: null }
          : { track: null, semester: null, strand: form.strand || null }),
      };

      const url = isEdit ? `/admin/academic/subjects/${subject.id}` : '/admin/academic/subjects';
      const method = isEdit ? 'PUT' : 'POST';
      await apiRequest(url, { method, body: JSON.stringify(payload) });
      toast.success(isEdit ? 'Subject updated successfully.' : `${level} subject created successfully.`);
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  const gradeOptions = isSHS ? SHS_GRADES : JHS_GRADES;

  const jhsScopeNote =
    form.strand === 'SSC'
      ? `Automatically applies ONLY to Grade ${form.gradeLevel} SSC sections${schoolYear ? ` in SY ${schoolYear}` : ''}. Assign teachers per section in Section Management.`
      : form.strand === 'Regular'
        ? `Automatically applies ONLY to Grade ${form.gradeLevel} Regular sections${schoolYear ? ` in SY ${schoolYear}` : ''}. Assign teachers per section in Section Management.`
        : `Automatically applies to all Grade ${form.gradeLevel} sections (Regular & SSC)${schoolYear ? ` in SY ${schoolYear}` : ''}. Assign teachers per section in Section Management.`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !saving && onClose()} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg z-10 max-h-[90vh] overflow-y-auto border border-gray-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-2xl">
          <div>
            <h3 className="text-lg font-semibold text-[#001840]">
              {isEdit ? `Edit ${level} Subject` : `Add ${level} Subject`}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {isSHS
                ? 'Configured per grade level, Academic Track, and trimester.'
                : 'Configured per grade level and class type for the entire academic year.'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Grade Level <span className="text-red-500">*</span>
              </label>
              <select
                value={form.gradeLevel}
                onChange={e => set('gradeLevel', e.target.value)}
                disabled={saving}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white"
              >
                {gradeOptions.map(g => (
                  <option key={g} value={g}>
                    Grade {g}
                  </option>
                ))}
              </select>
            </div>

            {isSHS ? (
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                  Track <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={SHS_TRACK}
                  readOnly
                  disabled
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-600 cursor-not-allowed"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                  Class Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={form.strand}
                  onChange={e => set('strand', e.target.value)}
                  disabled={saving}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white"
                >
                  {JHS_CLASS_TYPES.map(ct => (
                    <option key={ct.value || 'all'} value={ct.value}>
                      {ct.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {isSHS && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Trimester <span className="text-red-500">*</span>
              </label>
              <select
                value={form.semester}
                onChange={e => set('semester', e.target.value)}
                disabled={saving}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white"
              >
                {SHS_TRIMESTERS.map(t => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-1">
                Only applies to Grade {form.gradeLevel} Academic Track sections during {formatTrimesterLabel(form.semester)}.
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
              Subject Code <span className="text-red-500">*</span>
            </label>
            <input
              required
              maxLength={20}
              autoFocus
              disabled={saving}
              value={form.code}
              onChange={e => set('code', e.target.value.toUpperCase())}
              placeholder={isSHS ? 'e.g. GENMATH11' : 'e.g. MATH7'}
              className={`w-full border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 ${
                codeConflict
                  ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                  : 'border-gray-200 focus:ring-[#001840]/20 focus:border-[#001840]'
              }`}
            />
            {codeConflict && (
              <p className="text-xs text-red-600 mt-1">
                Subject code &quot;{form.code.trim()}&quot; already exists for Grade {form.gradeLevel}
                {isSHS ? ` (${formatTrimesterLabel(form.semester)})` : ''}.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
              Subject Name <span className="text-red-500">*</span>
            </label>
            <input
              required
              maxLength={200}
              disabled={saving}
              value={form.name}
              onChange={e => set('name', e.target.value)}
              placeholder={isSHS ? 'e.g. General Mathematics' : 'e.g. Mathematics 7'}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                nameConflict
                  ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                  : 'border-gray-200 focus:ring-[#001840]/20 focus:border-[#001840]'
              }`}
            />
            {nameConflict && (
              <p className="text-xs text-red-600 mt-1">
                Already configured as {nameConflict.code} for Grade {form.gradeLevel}
                {isSHS ? ` (${formatTrimesterLabel(form.semester)})` : ''}.
              </p>
            )}
          </div>

          <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#102A71]">
            <Info size={15} className="shrink-0 mt-0.5 text-[#102A71]" />
            <span>
              {isSHS
                ? `Automatically applies to all Grade ${form.gradeLevel} (${SHS_TRACK}) sections for ${formatTrimesterLabel(form.semester)}${schoolYear ? ` in SY ${schoolYear}` : ''}. Assign teachers per section in Section Management.`
                : jhsScopeNote}
            </span>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(codeConflict || nameConflict)}
              className="flex-1 px-4 py-2.5 bg-[#001840] text-white rounded-lg text-sm font-semibold hover:bg-[#002a6e] transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <Save size={14} />
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : `Add ${level} Subject`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SubjectViewModal({ subject, onClose, onEdit }) {
  const isSHS = subject.programCode === 'SHS';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg z-10 border border-gray-100 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-[#EEF2FF] text-[#001840]">
              {subject.code}
            </span>
            <h3 className="text-base font-semibold text-[#001840]">Subject Details</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Subject Name</p>
            <p className="text-base font-semibold text-[#001840] mt-0.5">{subject.name || subject.description}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">School Level</p>
              <p className="text-sm font-medium text-gray-800 mt-0.5">
                {isSHS ? 'Senior High School (SHS)' : 'Junior High School (JHS)'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Grade Level</p>
              <p className="text-sm font-medium text-gray-800 mt-0.5">Grade {subject.gradeLevel}</p>
            </div>
            {isSHS ? (
              <>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Track</p>
                  <p className="text-sm font-medium text-gray-800 mt-0.5">{subject.track || SHS_TRACK}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Trimester</p>
                  <p className="text-sm font-medium text-gray-800 mt-0.5">{formatTrimesterLabel(subject.semester)}</p>
                </div>
              </>
            ) : (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Class Type</p>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{formatJhsClassType(subject.strand)}</p>
              </div>
            )}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Academic Year</p>
              <p className="text-sm font-medium text-gray-800 mt-0.5">{subject.schoolYear || 'All Academic Years'}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Schedule Rule</p>
              <p className="text-sm font-medium text-gray-800 mt-0.5">
                {isSHS ? 'Trimester-based' : 'Full Academic Year'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-600 flex items-start gap-2">
            <Info size={14} className="shrink-0 mt-0.5 text-[#102A71]" />
            <span>
              {isSHS
                ? `Automatically applied to all Grade ${subject.gradeLevel} ${subject.track || SHS_TRACK} sections in ${formatTrimesterLabel(subject.semester)}.`
                : subject.strand === 'SSC'
                  ? `Automatically applied ONLY to Grade ${subject.gradeLevel} SSC sections throughout the academic year.`
                  : subject.strand === 'Regular'
                    ? `Automatically applied ONLY to Grade ${subject.gradeLevel} Regular sections throughout the academic year.`
                    : `Automatically applied to all Grade ${subject.gradeLevel} sections (Regular & SSC) throughout the academic year.`}
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 px-6 py-4 border-t border-gray-100 bg-gray-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-gray-200 bg-white rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onEdit(subject)}
            className="px-4 py-2 bg-[#001840] text-white rounded-lg text-sm font-semibold hover:bg-[#002a6e] transition-colors flex items-center gap-1.5"
          >
            <Pencil size={14} />
            Edit Subject
          </button>
        </div>
      </div>
    </div>
  );
}

export function SubjectManagement() {
  const [activeLevel, setActiveLevel] = useState('JHS');
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' | 'disabled'
  const [subjects, setSubjects] = useState([]);
  const [schoolYears, setSchoolYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Independent filters per tab
  const [jhsSearch, setJhsSearch] = useState('');
  const [jhsGrade, setJhsGrade] = useState('');
  const [jhsClassType, setJhsClassType] = useState('all'); // 'all' | 'shared' | 'SSC' | 'Regular'
  const [jhsPage, setJhsPage] = useState(1);

  const [shsSearch, setShsSearch] = useState('');
  const [shsGrade, setShsGrade] = useState('');
  const [shsTrack, setShsTrack] = useState(SHS_TRACK);
  const [shsTrimester, setShsTrimester] = useState('');
  const [shsPage, setShsPage] = useState(1);

  // Modals
  const [formModal, setFormModal] = useState(null); // null | { level, subject }
  const [viewModal, setViewModal] = useState(null); // null | subject

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [subjectData, yearData] = await Promise.all([
        apiRequest('/academic/subjects?status=all'),
        apiRequest('/academic/school-years'),
      ]);
      setSubjects(Array.isArray(subjectData) ? subjectData : []);
      const years = Array.isArray(yearData) ? yearData : [];
      setSchoolYears(years);
      setSelectedYear(prev => {
        if (prev && years.some(y => y.year === prev)) return prev;
        return (years.find(y => y.isActive) || years[0])?.year || '';
      });
      setError('');
    } catch (err) {
      if (!silent) setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveRefresh(
    () => loadData({ silent: true }),
    { intervalMs: 15000, enabled: !formModal && !viewModal }
  );

  // Subjects scoped to selected academic year (preserving legacy subjects with null schoolYear)
  const yearSubjects = useMemo(() => {
    if (!selectedYear) return subjects;
    return subjects.filter(s => !s.schoolYear || s.schoolYear === selectedYear);
  }, [subjects, selectedYear]);

  const isSubjectActive = s => s.isActive !== false && Number(s.isActive) !== 0;

  const jhsSubjects = useMemo(
    () => yearSubjects.filter(s => s.programCode === 'JHS' && isSubjectActive(s)),
    [yearSubjects]
  );
  const jhsDisabledSubjects = useMemo(
    () => yearSubjects.filter(s => s.programCode === 'JHS' && !isSubjectActive(s)),
    [yearSubjects]
  );

  const shsSubjects = useMemo(
    () => yearSubjects.filter(s => s.programCode === 'SHS' && isSubjectActive(s)),
    [yearSubjects]
  );
  const shsDisabledSubjects = useMemo(
    () => yearSubjects.filter(s => s.programCode === 'SHS' && !isSubjectActive(s)),
    [yearSubjects]
  );

  const filteredJhs = useMemo(() => {
    const base = statusFilter === 'disabled' ? jhsDisabledSubjects : jhsSubjects;
    const q = jhsSearch.trim().toLowerCase();
    return base.filter(s => {
      if (jhsGrade && Number(s.gradeLevel) !== Number(jhsGrade)) return false;
      if (jhsClassType === 'shared' && s.strand) return false;
      if (jhsClassType === 'SSC' && s.strand !== 'SSC') return false;
      if (jhsClassType === 'Regular' && s.strand !== 'Regular') return false;
      if (q) {
        const hay = `${s.code} ${s.name || s.description || ''} ${formatJhsClassType(s.strand)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [statusFilter, jhsSubjects, jhsDisabledSubjects, jhsGrade, jhsClassType, jhsSearch]);

  const filteredShs = useMemo(() => {
    const base = statusFilter === 'disabled' ? shsDisabledSubjects : shsSubjects;
    const q = shsSearch.trim().toLowerCase();
    return base.filter(s => {
      if (shsGrade && Number(s.gradeLevel) !== Number(shsGrade)) return false;
      if (shsTrack && (s.track || SHS_TRACK) !== shsTrack) return false;
      if (shsTrimester && s.semester !== shsTrimester) return false;
      if (q) {
        const hay = `${s.code} ${s.name || s.description || ''} ${formatTrimesterLabel(s.semester)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [statusFilter, shsSubjects, shsDisabledSubjects, shsGrade, shsTrack, shsTrimester, shsSearch]);

  const isSHS = activeLevel === 'SHS';
  const activeFiltered = isSHS ? filteredShs : filteredJhs;
  const rawPage = isSHS ? shsPage : jhsPage;
  const setPage = isSHS ? setShsPage : setJhsPage;
  const totalPages = Math.max(1, Math.ceil(activeFiltered.length / PAGE_SIZE));
  const currentPage = Math.min(rawPage, totalPages);
  const visibleRows = activeFiltered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  async function handleDisable(subject) {
    const confirmed = await confirmAction({
      title: `Disable ${subject.code}?`,
      message: `${subject.name || subject.description} will be disabled from active ${subject.programCode} offerings. All existing student records, grades, and schedules will be preserved.`,
      confirmText: 'Disable Subject',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      await apiRequest(`/admin/academic/subjects/${subject.id}`, { method: 'DELETE' });
      toast.success(`${subject.code} has been disabled.`);
      loadData({ silent: true });
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleEnable(subject) {
    const confirmed = await confirmAction({
      title: `Enable ${subject.code}?`,
      message: `${subject.name || subject.description} will be restored to active ${subject.programCode} offerings.`,
      confirmText: 'Enable Subject',
      variant: 'primary',
    });
    if (!confirmed) return;

    try {
      await apiRequest(`/admin/academic/subjects/${subject.id}/enable`, { method: 'PUT' });
      toast.success(`${subject.code} has been enabled.`);
      loadData({ silent: true });
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Top Horizontal Tabs + Academic Year Selector */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm px-4 sm:px-6 pt-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div role="tablist" aria-label="School level subject management" className="flex items-center gap-2 -mb-px">
            <button
              type="button"
              role="tab"
              aria-selected={activeLevel === 'JHS'}
              onClick={() => setActiveLevel('JHS')}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeLevel === 'JHS'
                  ? 'border-[#F5C400] text-[#001840] bg-[#F5F7FC]/70 rounded-t-lg'
                  : 'border-transparent text-gray-500 hover:text-[#001840]'
              }`}
            >
              <BookOpen size={16} />
              <span>Junior High School (JHS)</span>
              <span className="ml-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-[#102A71]">
                {jhsSubjects.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeLevel === 'SHS'}
              onClick={() => setActiveLevel('SHS')}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeLevel === 'SHS'
                  ? 'border-[#F5C400] text-[#001840] bg-[#F5F7FC]/70 rounded-t-lg'
                  : 'border-transparent text-gray-500 hover:text-[#001840]'
              }`}
            >
              <GraduationCap size={16} />
              <span>Senior High School (SHS)</span>
              <span className="ml-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700">
                {shsSubjects.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 pb-3 sm:pb-2">
            {schoolYears.length > 0 && (
              <div className="flex items-center gap-2">
                <Calendar size={15} className="text-gray-400 shrink-0" />
                <select
                  aria-label="Academic year"
                  value={selectedYear}
                  onChange={e => {
                    setSelectedYear(e.target.value);
                    setJhsPage(1);
                    setShsPage(1);
                  }}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs font-medium text-[#001840] bg-white focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
                >
                  {schoolYears.map(y => (
                    <option key={y.id} value={y.year}>
                      SY {y.year}{y.isActive ? ' (Active)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => loadData()}
              disabled={loading}
              title="Refresh subjects"
              aria-label="Refresh subjects"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-gray-200 text-gray-500 hover:text-[#001840] hover:bg-gray-50 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Card */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
        {/* Section Header + Rule Banner */}
        <div className="px-6 py-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#001840]">
              {isSHS ? 'Senior High School Subjects' : 'Junior High School Subjects'}
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              {isSHS
                ? 'Grades 11–12 • Academic Track • Configured per trimester and automatically applied to matching sections.'
                : 'Grades 7–10 • Fixed for the entire academic year • Assign teachers per section in Section Management.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFormModal({ level: activeLevel, subject: null })}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#001840] hover:bg-[#002a6e] text-white text-sm font-semibold transition-colors shrink-0"
          >
            <Plus size={16} />
            {isSHS ? 'Add SHS Subject' : 'Add JHS Subject'}
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-6 py-4 bg-gray-50/60 border-b border-gray-100 flex flex-wrap items-center gap-3">
          {/* Active / Disabled Toggle */}
          <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => { setStatusFilter('active'); setJhsPage(1); setShsPage(1); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                statusFilter === 'active'
                  ? 'bg-[#EEF2FF] text-[#001840]'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Active ({isSHS ? shsSubjects.length : jhsSubjects.length})
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter('disabled'); setJhsPage(1); setShsPage(1); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                statusFilter === 'disabled'
                  ? 'bg-red-50 text-red-600'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Disabled ({isSHS ? shsDisabledSubjects.length : jhsDisabledSubjects.length})
            </button>
          </div>

          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={isSHS ? shsSearch : jhsSearch}
              onChange={e => {
                if (isSHS) {
                  setShsSearch(e.target.value);
                  setShsPage(1);
                } else {
                  setJhsSearch(e.target.value);
                  setJhsPage(1);
                }
              }}
              placeholder="Search subject code or name..."
              className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840]"
            />
          </div>

          <select
            aria-label="Filter by grade level"
            value={isSHS ? shsGrade : jhsGrade}
            onChange={e => {
              if (isSHS) {
                setShsGrade(e.target.value);
                setShsPage(1);
              } else {
                setJhsGrade(e.target.value);
                setJhsPage(1);
              }
            }}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
          >
            <option value="">All Grade Levels</option>
            {(isSHS ? SHS_GRADES : JHS_GRADES).map(g => (
              <option key={g} value={g}>
                Grade {g}
              </option>
            ))}
          </select>

          {!isSHS && (
            <select
              aria-label="Filter by JHS class type"
              value={jhsClassType}
              onChange={e => {
                setJhsClassType(e.target.value);
                setJhsPage(1);
              }}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
            >
              <option value="all">All Class Types</option>
              <option value="shared">All JHS (Regular &amp; SSC)</option>
              <option value="SSC">SSC Only</option>
              <option value="Regular">Regular Only</option>
            </select>
          )}

          {isSHS && (
            <>
              <select
                aria-label="Filter by track"
                value={shsTrack}
                onChange={e => {
                  setShsTrack(e.target.value);
                  setShsPage(1);
                }}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
              >
                <option value={SHS_TRACK}>{SHS_TRACK}</option>
              </select>

              <select
                aria-label="Filter by trimester"
                value={shsTrimester}
                onChange={e => {
                  setShsTrimester(e.target.value);
                  setShsPage(1);
                }}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
              >
                <option value="">All Trimesters</option>
                {SHS_TRIMESTERS.map(t => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </>
          )}

          {((!isSHS && (jhsSearch || jhsGrade || jhsClassType !== 'all')) || (isSHS && (shsSearch || shsGrade || shsTrimester))) && (
            <button
              type="button"
              onClick={() => {
                if (isSHS) {
                  setShsSearch('');
                  setShsGrade('');
                  setShsTrack(SHS_TRACK);
                  setShsTrimester('');
                  setShsPage(1);
                } else {
                  setJhsSearch('');
                  setJhsGrade('');
                  setJhsClassType('all');
                  setJhsPage(1);
                }
              }}
              className="text-xs font-semibold text-[#102A71] hover:text-[#001840] px-2 py-1"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Table / States */}
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-3 text-sm text-gray-500">
            <RefreshCw size={18} className="animate-spin text-[#102A71]" />
            <span>Loading {activeLevel} subjects...</span>
          </div>
        ) : error ? (
          <div className="p-6">
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => loadData()}
                className="text-xs font-semibold underline shrink-0"
              >
                Try again
              </button>
            </div>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              {isSHS ? <GraduationCap size={24} /> : <BookOpen size={24} />}
            </div>
            <h3 className="text-base font-semibold text-[#001840]">
              {(isSHS ? shsSubjects.length : jhsSubjects.length) > 0
                ? 'No matching subjects found'
                : `No ${activeLevel} subjects configured yet`}
            </h3>
            <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
              {(isSHS ? shsSubjects.length : jhsSubjects.length) > 0
                ? 'Try adjusting your search query or filters.'
                : isSHS
                  ? 'Add Grade 11 and Grade 12 Academic Track subjects per trimester. They will automatically apply to matching sections.'
                  : 'Add Grade 7 to Grade 10 subjects. They will automatically appear in Section Management for teacher assignment.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200/80 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    <th className="px-6 py-3.5 whitespace-nowrap">Subject Code</th>
                    <th className="px-6 py-3.5 whitespace-nowrap">Subject Name</th>
                    <th className="px-6 py-3.5 whitespace-nowrap">Grade Level</th>
                    {!isSHS && <th className="px-6 py-3.5 whitespace-nowrap">Class Type</th>}
                    {isSHS && <th className="px-6 py-3.5 whitespace-nowrap">Track</th>}
                    {isSHS && <th className="px-6 py-3.5 whitespace-nowrap">Trimester</th>}
                    <th className="px-6 py-3.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm">
                  {visibleRows.map(subject => (
                    <tr key={subject.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-[#EEF2FF] text-[#001840]">
                          {subject.code}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-[#001840]">
                        {subject.name || subject.description}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          isSHS ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-[#102A71]'
                        }`}>
                          Grade {subject.gradeLevel}
                        </span>
                      </td>
                      {!isSHS && (
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                            subject.strand === 'SSC'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : subject.strand === 'Regular'
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}>
                            {formatJhsClassType(subject.strand)}
                          </span>
                        </td>
                      )}
                      {isSHS && (
                        <td className="px-6 py-4 whitespace-nowrap text-xs font-medium text-gray-700">
                          {subject.track || SHS_TRACK}
                        </td>
                      )}
                      {isSHS && (
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/70">
                            {formatTrimesterLabel(subject.semester)}
                          </span>
                        </td>
                      )}
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewModal(subject)}
                            title="View subject"
                            aria-label={`View ${subject.code}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-blue-600 bg-blue-50/80 hover:bg-blue-100 transition-colors"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormModal({ level: subject.programCode, subject })}
                            title="Edit subject"
                            aria-label={`Edit ${subject.code}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-amber-600 bg-amber-50/80 hover:bg-amber-100 transition-colors"
                          >
                            <Pencil size={15} />
                          </button>
                          {isSubjectActive(subject) ? (
                            <button
                              type="button"
                              onClick={() => handleDisable(subject)}
                              title="Disable subject"
                              aria-label={`Disable ${subject.code}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-red-600 bg-red-50/80 hover:bg-red-100 transition-colors"
                            >
                              <Ban size={15} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleEnable(subject)}
                              title="Enable subject"
                              aria-label={`Enable ${subject.code}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-emerald-600 bg-emerald-50/80 hover:bg-emerald-100 transition-colors"
                            >
                              <RotateCcw size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-6 py-3.5 border-t border-gray-100 bg-gray-50/40 flex items-center justify-between text-xs text-gray-500">
              <span>
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, activeFiltered.length)} of{' '}
                {activeFiltered.length} {activeLevel} subject{activeFiltered.length === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                  aria-label="Previous page"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={15} />
                </button>
                <span className="font-medium text-gray-700">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}
                  aria-label="Next page"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Subject Modal */}
      {formModal && (
        <SubjectFormModal
          level={formModal.level}
          subject={formModal.subject}
          schoolYear={selectedYear}
          existingSubjects={subjects}
          onClose={() => setFormModal(null)}
          onSaved={() => {
            setFormModal(null);
            loadData({ silent: true });
          }}
        />
      )}

      {/* View Subject Modal */}
      {viewModal && (
        <SubjectViewModal
          subject={viewModal}
          onClose={() => setViewModal(null)}
          onEdit={subject => {
            setViewModal(null);
            setFormModal({ level: subject.programCode, subject });
          }}
        />
      )}
    </div>
  );
}
