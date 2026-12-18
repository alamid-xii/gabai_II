import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award, CheckCircle2, Clock, XCircle, GraduationCap, Search,
  Eye, FileSpreadsheet, RefreshCw, ShieldCheck, AlertTriangle, Loader2, X
} from 'lucide-react';
import { toast } from 'sonner';
import { API } from '../../config/api';
import { BatchSoPreviewModal } from '../../components/reports/BatchSoPreviewModal';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});

const MIMAROPA_SO_REGEX = /^SO\s*\((R-?IV-?B|IV-?B|MIMAROPA)\)\s*(\([A-Z]{1,5}\)\s*)?No\.\s*\d+,\s*s\.\s*\d{4}$/i;

const ELIGIBILITY_BADGE = {
  eligible: {
    label: 'Eligible for SO',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2,
  },
  pending: {
    label: 'Pending Grades',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    icon: Clock,
  },
  not_eligible: {
    label: 'Not Eligible',
    className: 'bg-red-50 text-red-700 border-red-200',
    icon: XCircle,
  },
  graduated: {
    label: 'Graduated',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: GraduationCap,
  },
};

export function GraduationTab() {
  const [loading, setLoading] = useState(true);
  const [academicYear, setAcademicYear] = useState('');
  const [schoolYears, setSchoolYears] = useState([]);
  const [sections, setSections] = useState([]);
  const [strands, setStrands] = useState([]);
  const [sectionFilter, setSectionFilter] = useState('all');
  const [strandFilter, setStrandFilter] = useState('all');
  const [eligibilityFilter, setEligibilityFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [includePendingInBatch, setIncludePendingInBatch] = useState(false);

  const [summary, setSummary] = useState({ total: 0, eligible: 0, pending: 0, notEligible: 0, graduated: 0 });
  const [candidates, setCandidates] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);

  // Preview modal state
  const [soLoading, setSoLoading] = useState(false);
  const [soModalData, setSoModalData] = useState(null);

  // Mark Graduated modal state
  const [gradModalOpen, setGradModalOpen] = useState(false);
  const [soNumberInput, setSoNumberInput] = useState('');
  const [gradDateInput, setGradDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [markingGraduated, setMarkingGraduated] = useState(false);

  const loadCandidates = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (academicYear) params.set('academicYear', academicYear);
      if (sectionFilter !== 'all') params.set('sectionId', sectionFilter);
      if (strandFilter !== 'all') params.set('strand', strandFilter);
      if (eligibilityFilter !== 'all') params.set('eligibility', eligibilityFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(`${API}/registrar/graduation/candidates?${params.toString()}`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Grade 12 candidates');

      const rows = data.candidates || [];
      setCandidates(rows);
      setSummary(data.summary || { total: 0, eligible: 0, pending: 0, notEligible: 0, graduated: 0 });
      setSections(data.sections || []);
      setStrands(data.strands || []);
      setSchoolYears(data.schoolYears || []);
      if (!academicYear && data.academicYear && data.academicYear !== 'all') {
        setAcademicYear(data.academicYear);
      }
      // Keep only currently visible & still-eligible selections
      const eligibleIdSet = new Set(rows.filter((r) => r.eligibility === 'eligible').map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => eligibleIdSet.has(id)));
    } catch (err) {
      toast.error(err.message || 'Error loading graduation candidates');
    } finally {
      setLoading(false);
    }
  }, [academicYear, sectionFilter, strandFilter, eligibilityFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadCandidates, 200);
    return () => clearTimeout(t);
  }, [loadCandidates]);

  const selectedSectionObj = useMemo(
    () => sections.find((s) => String(s.id) === String(sectionFilter)) || null,
    [sections, sectionFilter]
  );

  // Eligible students currently visible in the table
  const eligibleInView = useMemo(
    () => candidates.filter((c) => c.eligibility === 'eligible'),
    [candidates]
  );

  const selectedStudents = useMemo(
    () => eligibleInView.filter((c) => selectedIds.includes(c.id)),
    [eligibleInView, selectedIds]
  );

  const allEligibleSelected =
    eligibleInView.length > 0 && eligibleInView.every((c) => selectedIds.includes(c.id));

  const toggleSelectAllEligible = () => {
    if (allEligibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(eligibleInView.map((c) => c.id));
    }
  };

  const toggleStudentSelection = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Batch SO Export is enabled if a Strand OR Section is selected, OR specific students are checked
  const canExportBatch = Boolean(
    selectedSectionObj || strandFilter !== 'all' || selectedStudents.length > 0
  );

  // Target students for Mark Graduated: checked students if any, otherwise all eligible in view
  const graduationTargets = selectedStudents.length > 0 ? selectedStudents : eligibleInView;

  const handleOpenBatchSo = async () => {
    if (!canExportBatch) {
      toast.error('Select a Track/Strand, Grade 12 Section, or check specific students first.');
      return;
    }
    try {
      setSoLoading(true);
      const params = new URLSearchParams({
        includePending: includePendingInBatch ? 'true' : 'false',
      });
      if (selectedStudents.length > 0) {
        params.set('enrollmentIds', selectedStudents.map((s) => s.id).join(','));
      } else {
        if (selectedSectionObj) params.set('sectionId', String(selectedSectionObj.id));
        if (strandFilter !== 'all') params.set('strand', strandFilter);
        if (academicYear) params.set('academicYear', academicYear);
      }

      const res = await fetch(`${API}/registrar/graduation/batch-so?${params.toString()}`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate Batch SO data');

      if (data.skippedStudents?.length > 0) {
        toast.info(
          `Loaded ${data.students.length} student(s). ${data.skippedStudents.length} student(s) excluded (not yet eligible).`
        );
      }
      setSoModalData(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSoLoading(false);
    }
  };

  const handleQuickPreviewStudent = async (enrollmentId) => {
    try {
      setSoLoading(true);
      const res = await fetch(`${API}/registrar/graduation/batch-so?enrollmentId=${enrollmentId}`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load student Attachment 4 preview');
      setSoModalData(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSoLoading(false);
    }
  };

  const openGraduationModal = () => {
    const activeStrand = String(
      strandFilter !== 'all'
        ? strandFilter
        : (selectedSectionObj?.strand || graduationTargets[0]?.strand || '')
    ).toUpperCase();
    const trackCode = activeStrand.includes('TVL')
      ? 'TVL'
      : activeStrand.includes('ARTS')
        ? 'AD'
        : activeStrand.includes('SPORT')
          ? 'S'
          : 'A';
    setSoNumberInput((prev) => (prev.trim() ? prev : `SO (R-IVB) (${trackCode}) No. `));
    setGradModalOpen(true);
  };

  const handleConfirmMarkGraduated = async (e) => {
    e.preventDefault();
    const cleanSo = soNumberInput.trim();
    if (!cleanSo) {
      toast.error('DepEd Special Order (SO) Number is required.');
      return;
    }
    if (!MIMAROPA_SO_REGEX.test(cleanSo)) {
      toast.error('Invalid DepEd MIMAROPA SO format. Expected: SO (R-IVB) (Track) No. XXXX, s. YYYY (e.g., SO (R-IVB) (A) No. 0123, s. 2027).');
      return;
    }
    if (!gradDateInput) {
      toast.error('Graduation Date is required.');
      return;
    }
    if (graduationTargets.length === 0) {
      toast.error('No eligible Grade 12 students selected to mark as graduated.');
      return;
    }

    try {
      setMarkingGraduated(true);
      const res = await fetch(`${API}/registrar/graduation/mark-graduated`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          enrollmentIds: graduationTargets.map((c) => c.id),
          soNumber: soNumberInput.trim(),
          graduationDate: gradDateInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark students as graduated');

      toast.success(data.message);
      setGradModalOpen(false);
      setSoNumberInput('');
      setSelectedIds([]);
      await loadCandidates();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setMarkingGraduated(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Intro Banner */}
      <div className="bg-gradient-to-r from-[#001840] to-[#102A71] text-white rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#F5C400]/20 text-[#F5C400] flex items-center justify-center shrink-0">
            <Award size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold">Grade 12 Graduation &amp; DepEd Special Order (SO)</h2>
            <p className="text-xs sm:text-sm text-white/80 mt-0.5">
              Group Grade 12 candidates by Track/Strand or Section, export DepEd Attachment 4 forms in batch, and issue one official SO Number per approved batch (with checkbox support for Hold / Supplemental SO).
            </p>
          </div>
        </div>
        <button
          onClick={loadCandidates}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors self-start md:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Grade 12', value: summary.total, icon: GraduationCap, color: 'text-[#001840] bg-slate-100' },
          { label: 'Eligible for SO', value: summary.eligible, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-50' },
          { label: 'Pending Grades', value: summary.pending, icon: Clock, color: 'text-amber-700 bg-amber-50' },
          { label: 'Not Eligible', value: summary.notEligible, icon: XCircle, color: 'text-red-700 bg-red-50' },
          { label: 'Graduated (SO Issued)', value: summary.graduated, icon: Award, color: 'text-blue-700 bg-blue-50' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${color}`}>
              <Icon size={18} />
            </div>
            <div>
              <p className="text-xl font-bold text-[#001840] leading-none">{value}</p>
              <p className="text-[11px] text-gray-500 mt-1">{label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters + Batch Actions */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Academic Year</label>
            <select
              value={academicYear}
              onChange={(e) => { setAcademicYear(e.target.value); setSectionFilter('all'); setSelectedIds([]); }}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
            >
              <option value="all">All School Years</option>
              {schoolYears.map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Track / Strand (DepEd Batch)</label>
            <select
              value={strandFilter}
              onChange={(e) => { setStrandFilter(e.target.value); setSelectedIds([]); }}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
            >
              <option value="all">All Strands</option>
              {strands.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Grade 12 Section (Optional)</label>
            <select
              value={sectionFilter}
              onChange={(e) => { setSectionFilter(e.target.value); setSelectedIds([]); }}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
            >
              <option value="all">All Grade 12 Sections</option>
              {sections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.name}{sec.strand ? ` (${sec.strand})` : ''} — {sec.eligible} eligible / {sec.total}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Eligibility Status</label>
            <select
              value={eligibilityFilter}
              onChange={(e) => setEligibilityFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
            >
              <option value="all">All Statuses</option>
              <option value="eligible">Eligible for SO</option>
              <option value="pending">Pending Grades</option>
              <option value="not_eligible">Not Eligible</option>
              <option value="graduated">Graduated</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Search Student</label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, LRN, or SO #..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
              />
            </div>
          </div>
        </div>

        {/* Batch SO Action Bar */}
        <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
            {selectedStudents.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                {selectedStudents.length} Eligible Student{selectedStudents.length !== 1 ? 's' : ''} Checked
              </span>
            ) : selectedSectionObj ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#001840]/5 text-[#001840] font-semibold">
                Section Batch: {selectedSectionObj.name} ({selectedSectionObj.strand || 'SHS'}) • {selectedSectionObj.eligible} Eligible
              </span>
            ) : strandFilter !== 'all' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#001840]/5 text-[#001840] font-semibold">
                Strand Batch: All Grade 12 {strandFilter} • {eligibleInView.length} Eligible
              </span>
            ) : (
              <span className="text-gray-500">
                Select a <strong>Track/Strand</strong>, a <strong>Section</strong>, or check students below to export Batch Attachment 4 SO.
              </span>
            )}

            {(selectedSectionObj || strandFilter !== 'all') && selectedStudents.length === 0 && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-gray-600">
                <input
                  type="checkbox"
                  checked={includePendingInBatch}
                  onChange={(e) => setIncludePendingInBatch(e.target.checked)}
                  className="rounded border-gray-300 text-[#001840] focus:ring-[#001840]"
                />
                Include pending grades (draft preview)
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleOpenBatchSo}
              disabled={!canExportBatch || soLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#001840] hover:bg-[#102A71] text-white text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {soLoading ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
              Preview &amp; Export Batch SO (Attachment 4)
            </button>

            <button
              onClick={openGraduationModal}
              disabled={graduationTargets.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5C400] hover:bg-[#e5b700] text-[#001840] text-xs font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <ShieldCheck size={14} />
              Issue SO &amp; Mark Graduated ({graduationTargets.length})
            </button>
          </div>
        </div>
      </div>

      {/* Candidates Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-gray-200 text-left text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                <th className="px-4 py-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allEligibleSelected}
                    disabled={eligibleInView.length === 0}
                    onChange={toggleSelectAllEligible}
                    title="Select all eligible students"
                    className="rounded border-gray-300 text-[#001840] focus:ring-[#001840] disabled:opacity-40 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">LRN</th>
                <th className="px-4 py-3">Section &amp; Strand</th>
                <th className="px-4 py-3 text-center">Subjects Passed</th>
                <th className="px-4 py-3 text-center">Avg Grade</th>
                <th className="px-4 py-3">SO / Graduation Status</th>
                <th className="px-4 py-3 text-right">Preview</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    <Loader2 size={20} className="animate-spin mx-auto mb-2" />
                    Loading Grade 12 candidates...
                  </td>
                </tr>
              ) : candidates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-500">
                    No Grade 12 students found matching the current filters.
                  </td>
                </tr>
              ) : (
                candidates.map((c) => {
                  const cfg = ELIGIBILITY_BADGE[c.eligibility] || ELIGIBILITY_BADGE.pending;
                  const BadgeIcon = cfg.icon;
                  const isEligible = c.eligibility === 'eligible';
                  const isChecked = selectedIds.includes(c.id);
                  return (
                    <tr
                      key={c.id}
                      className={`transition-colors ${isChecked ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'}`}
                    >
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!isEligible}
                          onChange={() => toggleStudentSelection(c.id)}
                          title={isEligible ? 'Include in SO batch' : `Cannot select (${cfg.label})`}
                          className="rounded border-gray-300 text-[#001840] focus:ring-[#001840] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#001840]">{c.fullName}</div>
                        <div className="text-xs text-gray-400">{c.studentNumber || `Enrollment #${c.id}`}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-700">{c.lrn || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-800">{c.sectionName}</div>
                        <div className="text-xs text-gray-500">{c.strand || 'SHS'} • {c.academicYear}</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-semibold text-gray-800">{c.passedSubjects}</span>
                        <span className="text-gray-400"> / {c.totalSubjects}</span>
                        {c.failedSubjects > 0 && (
                          <div className="text-[11px] text-red-600 font-medium">{c.failedSubjects} failed</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-gray-800">
                        {c.averageGrade !== null ? c.averageGrade : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.className}`}>
                          <BadgeIcon size={13} />
                          {cfg.label}
                        </span>
                        <div className="text-[11px] text-gray-500 mt-1">
                          {c.soNumber ? (
                            <span className="font-medium text-blue-700">
                              {c.soNumber}{c.graduationDate ? ` • ${c.graduationDate}` : ''}
                            </span>
                          ) : (
                            c.eligibilityReason
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleQuickPreviewStudent(c.id)}
                          disabled={soLoading}
                          title="Preview Attachment 4 Form"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 text-xs font-medium text-gray-700 transition-colors"
                        >
                          <Eye size={13} /> Preview
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Batch SO Preview & Export Modal */}
      <BatchSoPreviewModal
        open={Boolean(soModalData)}
        onClose={() => setSoModalData(null)}
        data={soModalData}
      />

      {/* Mark Batch as Graduated (Require DepEd SO Number) Modal */}
      {gradModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-gray-200">
            <div className="bg-[#001840] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={20} className="text-[#F5C400]" />
                <div>
                  <h3 className="text-base font-bold">Issue DepEd SO &amp; Mark Graduated</h3>
                  <p className="text-xs text-white/75">
                    {graduationTargets.length} eligible Grade 12 student{graduationTargets.length !== 1 ? 's' : ''}
                    {selectedStudents.length > 0
                      ? ' (checked selection)'
                      : selectedSectionObj
                        ? ` in ${selectedSectionObj.name}`
                        : strandFilter !== 'all'
                          ? ` in ${strandFilter}`
                          : ''}
                  </p>
                </div>
              </div>
              <button onClick={() => setGradModalOpen(false)} className="p-1 rounded-lg hover:bg-white/10">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmMarkGraduated} className="p-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Batch DepEd SO Assignment &amp; Permanent Lock</p>
                  <p className="mt-0.5 text-amber-800">
                    One DepEd Special Order (SO) Number will be assigned to all listed students below. Unchecked students remain eligible for a later <strong>Supplemental / Late SO</strong>. Graduated students are permanently locked from High School re-enrollment.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  DepEd Special Order (SO) Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={soNumberInput}
                  onChange={(e) => setSoNumberInput(e.target.value)}
                  placeholder="SO (R-IVB) (A) No. 0123, s. 2027"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Format: <code>SO (R-IVB) (Track) No. XXXX, s. YYYY</code> (e.g., <code>SO (R-IVB) (A) No. 0123, s. 2027</code> or <code>SO (R-IVB) (TVL) No. 0456, s. 2027</code>).
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Official Graduation Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={gradDateInput}
                  onChange={(e) => setGradDateInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#001840]/20"
                />
              </div>

              <div className="bg-slate-50 border border-gray-200 rounded-xl p-3 max-h-36 overflow-y-auto">
                <p className="text-[11px] font-bold text-gray-500 uppercase mb-1.5">
                  Students to be marked Graduated ({graduationTargets.length}):
                </p>
                <ul className="space-y-1 text-xs text-gray-700">
                  {graduationTargets.map((s) => (
                    <li key={s.id} className="flex items-center justify-between">
                      <span className="font-medium">{s.fullName}</span>
                      <span className="text-gray-400 font-mono">{s.lrn || s.sectionName}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGradModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={markingGraduated}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#001840] hover:bg-[#102A71] text-white text-xs font-bold disabled:opacity-50"
                >
                  {markingGraduated ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                  Confirm &amp; Mark Graduated
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
