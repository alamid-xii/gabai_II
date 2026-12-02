import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Save, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { API } from '../../config/api';

const COURSES = ['JHS', 'SHS'];
const DEFAULT_SCHOOL_YEARS = ['2026-2027', '2025-2026', '2024-2025'];
const EMPTY_FORM = {
  code: '',
  course: 'JHS',
  yearLevel: '7',
  schoolYear: '2026-2027',
  instructor: '',
  schedule: '',
  room: '',
  capacity: '40',
  minGrade: '',
  maxGrade: '',
  strand: '',
  teacherId: '',
};

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});

export function formatSectionGradeRange(section) {
  if (section?.course === 'SHS') return null;
  const hasMin = section?.minGrade !== null && section?.minGrade !== undefined && section?.minGrade !== '';
  const hasMax = section?.maxGrade !== null && section?.maxGrade !== undefined && section?.maxGrade !== '';
  if (!hasMin && !hasMax) return null;
  if (hasMin && hasMax) return `${Number(section.minGrade)}–${Number(section.maxGrade)}`;
  if (hasMin) return `≥ ${Number(section.minGrade)}`;
  return `≤ ${Number(section.maxGrade)}`;
}

export function SectionFormModal({ section, onClose, onSaved, apiBase = '/admin/sections' }) {
  const isEdit = Boolean(section);
  const [form, setForm] = useState(isEdit ? {
    code: section.code || '',
    course: section.course || 'JHS',
    yearLevel: String(section.yearLevel || '7'),
    schoolYear: section.schoolYear || '2026-2027',
    instructor: section.instructor || '',
    schedule: section.schedule || '',
    room: section.room || '',
    capacity: String(section.capacity || '40'),
    minGrade: section.minGrade ?? '',
    maxGrade: section.maxGrade ?? '',
    strand: section.strand || '',
    teacherId: section.teacherId || '',
  } : { ...EMPTY_FORM });
  const [loading, setLoading] = useState(false);
  const [teachers, setTeachers] = useState([]);
  const [existingSections, setExistingSections] = useState([]);
  const [schoolYears, setSchoolYears] = useState(DEFAULT_SCHOOL_YEARS);
  const [availableStrands, setAvailableStrands] = useState([]);
  const [adviserQuery, setAdviserQuery] = useState(isEdit ? (section.instructor || '') : '');
  const [adviserOpen, setAdviserOpen] = useState(false);
  const adviserBoxRef = useRef(null);

  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (adviserBoxRef.current && !adviserBoxRef.current.contains(e.target)) {
        setAdviserOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    fetch(`${API}/admin/teachers`, { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then(data => {
        const list = Array.isArray(data) ? data : [];
        setTeachers(list);
        if (isEdit && section?.teacherId) {
          const matched = list.find(item => String(item.id) === String(section.teacherId));
          if (matched) setAdviserQuery(matched.name);
        }
      })
      .catch(() => {});

    fetch(`${API}${apiBase}`, { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setExistingSections(Array.isArray(data) ? data : []))
      .catch(() => {});

    fetch(`${API}/academic/school-years`)
      .then(r => r.ok ? r.json() : [])
      .then(data => {
        if (!Array.isArray(data) || !data.length) return;
        const active = data.find(item => item.isActive);
        const list = data.map(item => item.year).filter(Boolean);
        if (list.length) setSchoolYears([...new Set(list)]);
        if (!isEdit && active?.year) {
          setForm(prev => ({ ...prev, schoolYear: active.year }));
        }
      })
      .catch(() => {});

    fetch(`${API}/admission-settings`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const strands = data?.content?.strands;
        if (!Array.isArray(strands)) return;
        setAvailableStrands(
          strands
            .filter(item => item && item.active && item.name)
            .map(item => item.name)
        );
      })
      .catch(() => {});
  }, [isEdit, apiBase]);

  // Sibling active sections in the same school year (excluding current section when editing)
  const siblingSections = existingSections.filter(
    s => String(s.schoolYear || '').trim() === String(form.schoolYear || '').trim() &&
         (!isEdit || Number(s.id) !== Number(section?.id))
  );

  const normalizedCode = form.code.trim().toLowerCase();
  const normalizedRoom = form.room.trim().toLowerCase();
  const codeConflict = normalizedCode
    ? siblingSections.find(
        s => String(s.code || '').trim().toLowerCase() === normalizedCode &&
             String(s.course || '').trim().toUpperCase() === String(form.course || '').trim().toUpperCase() &&
             Number(s.yearLevel) === Number(form.yearLevel)
      )
    : null;
  const adviserConflict = form.teacherId
    ? siblingSections.find(s => Number(s.teacherId || 0) === Number(form.teacherId))
    : null;
  const roomConflict = normalizedRoom
    ? siblingSections.find(s => String(s.room || '').trim().toLowerCase() === normalizedRoom)
    : null;

  const occupiedAdviserByTeacherId = new Map();
  for (const s of siblingSections) {
    if (s.teacherId) occupiedAdviserByTeacherId.set(String(s.teacherId), s.code);
  }

  const normalizedAdviserQuery = adviserQuery.trim().toLowerCase();
  const filteredTeachers = teachers
    .filter(t => {
      if (!normalizedAdviserQuery) return true;
      const name = String(t.name || '').toLowerCase();
      const email = String(t.email || '').toLowerCase();
      return name.includes(normalizedAdviserQuery) || email.includes(normalizedAdviserQuery);
    })
    .sort((a, b) => {
      const aOccupied = occupiedAdviserByTeacherId.has(String(a.id)) ? 1 : 0;
      const bOccupied = occupiedAdviserByTeacherId.has(String(b.id)) ? 1 : 0;
      if (aOccupied !== bOccupied) return aOccupied - bOccupied;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

  const hasUnmatchedAdviserText = Boolean(adviserQuery.trim()) && !form.teacherId;

  const selectAdviser = (teacher) => {
    if (!teacher) {
      set('teacherId', '');
      set('instructor', '');
      setAdviserQuery('');
      setAdviserOpen(false);
      return;
    }
    set('teacherId', String(teacher.id));
    set('instructor', teacher.name);
    setAdviserQuery(teacher.name);
    setAdviserOpen(false);
  };

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.code.trim()) {
      toast.error('Section is required');
      return;
    }
    if (codeConflict) {
      toast.error(`Section "${form.code.trim()}" is already taken for SY ${form.schoolYear}.`);
      return;
    }
    if (hasUnmatchedAdviserText) {
      toast.error('Please select a class adviser from the list, or clear the field to leave it unassigned.');
      return;
    }
    if (adviserConflict) {
      toast.error(`This class adviser is already assigned to section ${adviserConflict.code} for SY ${form.schoolYear}.`);
      return;
    }
    if (roomConflict) {
      toast.error(`Room "${form.room.trim()}" is already occupied by section ${roomConflict.code} for SY ${form.schoolYear}.`);
      return;
    }
    const isSHS = form.course === 'SHS';
    const minVal = isSHS || form.minGrade === '' ? null : Number(form.minGrade);
    const maxVal = isSHS || form.maxGrade === '' ? null : Number(form.maxGrade);
    if (!isSHS && minVal !== null && (!Number.isFinite(minVal) || minVal < 0 || minVal > 100)) {
      toast.error('Minimum grade must be between 0 and 100');
      return;
    }
    if (!isSHS && maxVal !== null && (!Number.isFinite(maxVal) || maxVal < 0 || maxVal > 100)) {
      toast.error('Maximum grade must be between 0 and 100');
      return;
    }
    if (!isSHS && minVal !== null && maxVal !== null && minVal > maxVal) {
      toast.error('Minimum grade cannot be higher than maximum grade');
      return;
    }

    setLoading(true);
    try {
      const url = isEdit ? `${API}${apiBase}/${section.id}` : `${API}${apiBase}`;
      const method = isEdit ? 'PUT' : 'POST';
      const payload = {
        ...form,
        yearLevel: Number(form.yearLevel),
        capacity: Number(form.capacity),
        minGrade: minVal,
        maxGrade: maxVal,
        teacherId: form.teacherId ? Number(form.teacherId) : null,
      };
      const res = await fetch(url, { method, headers: authHeaders(), body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save');
      if (isEdit && String(form.teacherId || '') !== String(section.teacherId || '')) {
        await fetch(`${API}/admin/sections/${section.id}/assign-teacher`, {
          method: 'PUT',
          headers: authHeaders(),
          body: JSON.stringify({ teacherId: form.teacherId ? Number(form.teacherId) : null }),
        });
      }
      toast.success(isEdit ? 'Section updated' : 'Section created');
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  const yearLevels = form.course === 'JHS' ? ['7', '8', '9', '10'] : ['11', '12'];
  const yearOptions = form.schoolYear && !schoolYears.includes(form.schoolYear)
    ? [form.schoolYear, ...schoolYears]
    : schoolYears;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg z-10 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-2xl">
          <h3 className="text-lg font-semibold text-[#001840]">
            {isEdit ? `Edit Section — ${section.code}` : 'Create New Section'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Section <span className="text-red-500">*</span>
              </label>
              <input value={form.code} onChange={e => set('code', e.target.value)} required
                placeholder="e.g. ASTER"
                className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                  codeConflict
                    ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                    : 'border-gray-200 focus:ring-[#001840]/20 focus:border-[#001840]'
                }`} />
              {codeConflict && (
                <p className="text-xs text-red-600 mt-1">
                  Already taken for SY {form.schoolYear}.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Course / Level</label>
              <select value={form.course} onChange={e => { const nextCourse = e.target.value; set('course', nextCourse); set('yearLevel', nextCourse === 'JHS' ? '7' : '11'); set('strand', ''); if (nextCourse === 'SHS') { set('minGrade', ''); set('maxGrade', ''); } }}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white">
                {COURSES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Grade Level</label>
            <select value={form.yearLevel} onChange={e => set('yearLevel', e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white">
              {yearLevels.map(y => (
                <option key={y} value={y}>Grade {y}</option>
              ))}
            </select>
          </div>

          {form.course === 'SHS' && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Strand</label>
              <select value={form.strand} onChange={e => set('strand', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840] bg-white">
                <option value="">— Select Strand —</option>
                {form.strand && !availableStrands.includes(form.strand) && (
                  <option value={form.strand}>{form.strand} (Inactive in Admission Settings)</option>
                )}
                {availableStrands.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              {availableStrands.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  No active SHS strands configured in Admission Settings.
                </p>
              )}
            </div>
          )}

          {form.course === 'JHS' && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Section Type</label>
              <div className="flex gap-3">
                <button type="button"
                  onClick={() => set('strand', '')}
                  className={`px-5 py-2 rounded-xl border-2 text-sm font-medium transition-all ${!form.strand ? 'border-[#001840] bg-[#EEF2FF] text-[#001840]' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}>
                  Regular
                </button>
                <button type="button"
                  onClick={() => set('strand', 'SSC')}
                  className={`px-5 py-2 rounded-xl border-2 text-sm font-medium transition-all ${form.strand === 'SSC' ? 'border-yellow-500 bg-yellow-50 text-yellow-800' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}>
                  SSC (Special Science Class)
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                SSC sections are for Grade 7 students who passed the entrance exam.
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Capacity</label>
            <input type="number" value={form.capacity} onChange={e => set('capacity', e.target.value)}
              min="1" max="100"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840]" />
          </div>

          {form.course === 'JHS' && (
            <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-[#001840] uppercase tracking-wider">
                  Placement Grade Range (Optional)
                </label>
                <span className="text-[11px] text-gray-500">Flexible guideline</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">Min Average</label>
                  <input type="number" step="0.01" min="0" max="100"
                    value={form.minGrade}
                    onChange={e => set('minGrade', e.target.value)}
                    placeholder="e.g. 75"
                    className="w-full border border-gray-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840]" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">Max Average</label>
                  <input type="number" step="0.01" min="0" max="100"
                    value={form.maxGrade}
                    onChange={e => set('maxGrade', e.target.value)}
                    placeholder="e.g. 85"
                    className="w-full border border-gray-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840]" />
                </div>
              </div>
              <p className="text-[11px] text-gray-500">
                Used for automatic section assignment on approval. Ranges may overlap across sections.
              </p>
            </div>
          )}

          <div ref={adviserBoxRef} className="relative">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Class Adviser</label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={adviserQuery}
                onFocus={() => setAdviserOpen(true)}
                onChange={e => {
                  const val = e.target.value;
                  setAdviserQuery(val);
                  setAdviserOpen(true);
                  if (!val.trim()) {
                    set('teacherId', '');
                    set('instructor', '');
                  } else if (form.teacherId) {
                    const current = teachers.find(t => String(t.id) === String(form.teacherId));
                    if (!current || current.name.toLowerCase() !== val.trim().toLowerCase()) {
                      set('teacherId', '');
                      set('instructor', '');
                    }
                  }
                }}
                onKeyDown={e => {
                  if (e.key === 'Escape') setAdviserOpen(false);
                }}
                placeholder="Type teacher name to search..."
                autoComplete="off"
                className={`w-full border rounded-lg pl-9 pr-14 py-2 text-sm focus:outline-none focus:ring-2 bg-white ${
                  adviserConflict || hasUnmatchedAdviserText
                    ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                    : 'border-gray-200 focus:ring-[#001840]/20 focus:border-[#001840]'
                }`}
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {(adviserQuery || form.teacherId) && (
                  <button
                    type="button"
                    onClick={() => selectAdviser(null)}
                    title="Clear adviser"
                    className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <X size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAdviserOpen(prev => !prev)}
                  tabIndex={-1}
                  aria-label="Toggle teacher list"
                  className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <ChevronDown size={15} className={`transition-transform ${adviserOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>

            {adviserOpen && (
              <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg max-h-52 overflow-y-auto py-1">
                <button
                  type="button"
                  onClick={() => selectAdviser(null)}
                  className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-gray-50 transition-colors ${
                    !form.teacherId ? 'text-[#001840] font-medium bg-blue-50/40' : 'text-gray-500'
                  }`}
                >
                  <span>— Not yet assigned —</span>
                  {!form.teacherId && <Check size={14} className="text-[#001840]" />}
                </button>

                {filteredTeachers.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-gray-400 text-center">
                    No matching teachers found
                  </div>
                ) : (
                  filteredTeachers.map(t => {
                    const occupiedSection = occupiedAdviserByTeacherId.get(String(t.id));
                    const isOccupied = Boolean(occupiedSection);
                    const isSelected = String(form.teacherId) === String(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={isOccupied}
                        onClick={() => selectAdviser(t)}
                        className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 transition-colors ${
                          isOccupied
                            ? 'text-gray-400 bg-gray-50/70 cursor-not-allowed'
                            : isSelected
                              ? 'bg-[#EEF2FF] text-[#001840] font-medium'
                              : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{t.name}</div>
                          {t.email && <div className="text-[11px] text-gray-400 truncate">{t.email}</div>}
                        </div>
                        {isOccupied ? (
                          <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-200/80 text-gray-600">
                            Assigned to {occupiedSection}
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

            {adviserConflict ? (
              <p className="text-xs text-red-600 mt-1">
                Already assigned to section {adviserConflict.code} for SY {form.schoolYear}.
              </p>
            ) : hasUnmatchedAdviserText ? (
              <p className="text-xs text-amber-600 mt-1">
                Select a teacher from the dropdown list, or clear to leave unassigned.
              </p>
            ) : (
              <p className="text-xs text-gray-400 mt-1">
                Class adviser can log in to the Teacher Portal and view this section&apos;s students.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Room</label>
            <input value={form.room} onChange={e => set('room', e.target.value)}
              placeholder="e.g. Room 101"
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                roomConflict
                  ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                  : 'border-gray-200 focus:ring-[#001840]/20 focus:border-[#001840]'
              }`} />
            {roomConflict && (
              <p className="text-xs text-red-600 mt-1">
                Already occupied by section {roomConflict.code} for SY {form.schoolYear}.
              </p>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={loading || Boolean(codeConflict || adviserConflict || roomConflict)}
              className="flex-1 px-4 py-2.5 bg-[#001840] text-white rounded-lg text-sm font-semibold hover:bg-[#002a6e] transition-colors disabled:opacity-60 flex items-center justify-center gap-2">
              <Save size={14} />
              {loading ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Section'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
