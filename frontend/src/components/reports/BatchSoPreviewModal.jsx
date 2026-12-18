import { useState } from 'react';
import { X, Printer, Download, ChevronLeft, ChevronRight, Loader2, Award } from 'lucide-react';
import { toast } from 'sonner';
import { downloadBatchSoExcel } from '../../utils/soExcelBuilder';

function formatDateReadable(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderGradeTableHtml(title, bucket, minRows = 5) {
  const subjs = bucket?.subjects || [];
  const rowsCount = Math.max(minRows, subjs.length);
  let rowsHtml = '';
  for (let i = 0; i < rowsCount; i++) {
    const s = subjs[i];
    rowsHtml += `
      <tr>
        <td style="text-align:left;">${s ? escapeHtml(s.description || s.code) : '&nbsp;'}</td>
        <td style="text-align:center;">${s && s.finalGrade !== '' && s.finalGrade !== null ? escapeHtml(s.finalGrade) : ''}</td>
        <td style="text-align:center;">${s ? escapeHtml(s.actionTaken || '') : ''}</td>
      </tr>
    `;
  }
  return `
    <table class="grade-table">
      <thead>
        <tr><th colspan="3" class="grade-title">${escapeHtml(title)}${bucket?.schoolYear ? ` (S.Y. ${escapeHtml(bucket.schoolYear)})` : ''}</th></tr>
        <tr class="sub-head">
          <th style="width:62%;text-align:left;">SUBJECTS</th>
          <th style="width:18%;">FINAL</th>
          <th style="width:20%;">ACTION</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;
}

function GradePairPreview({ leftTitle, leftBucket, rightTitle, rightBucket, minRows = 5 }) {
  const renderOne = (title, bucket) => {
    const subjs = bucket?.subjects || [];
    const rowsCount = Math.max(minRows, subjs.length);
    return (
      <div className="border border-gray-300 rounded overflow-hidden">
        <div className="bg-[#001840] text-white text-[11px] font-bold px-2.5 py-1.5 flex items-center justify-between">
          <span>{title}</span>
          {bucket?.schoolYear && <span className="text-[#F5C400] font-semibold">S.Y. {bucket.schoolYear}</span>}
        </div>
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-slate-100 text-slate-700 border-b border-gray-300">
              <th className="text-left px-2 py-1 font-semibold">SUBJECTS</th>
              <th className="text-center px-1.5 py-1 font-semibold w-16">FINAL</th>
              <th className="text-center px-1.5 py-1 font-semibold w-20">ACTION</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rowsCount }).map((_, idx) => {
              const s = subjs[idx];
              return (
                <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50/70 border-b border-gray-200' : 'border-b border-gray-200'}>
                  <td className="px-2 py-1 text-gray-800">{s ? (s.description || s.code) : <span className="text-transparent">-</span>}</td>
                  <td className="px-1.5 py-1 text-center font-medium text-gray-900">{s && s.finalGrade !== '' && s.finalGrade !== null ? s.finalGrade : ''}</td>
                  <td className={`px-1.5 py-1 text-center font-semibold ${s?.actionTaken === 'Failed' ? 'text-red-600' : 'text-emerald-700'}`}>{s?.actionTaken || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {renderOne(leftTitle, leftBucket)}
      {renderOne(rightTitle, rightBucket)}
    </div>
  );
}

export function BatchSoPreviewModal({ open, onClose, data }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [graduationDate, setGraduationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [principalName, setPrincipalName] = useState('CORAZON V. MACARAEG');
  const [downloading, setDownloading] = useState(false);

  if (!open || !data) return null;

  const students = data.students || [];
  const safeIdx = Math.min(currentIndex, Math.max(0, students.length - 1));
  const activeStudent = students[safeIdx];

  const handleDownloadExcel = async () => {
    try {
      setDownloading(true);
      await downloadBatchSoExcel({
        section: data.section,
        school: data.school,
        students,
        graduationDate,
        principalName,
      });
      toast.success(`Downloaded Attachment 4 SO Excel for ${students.length} student${students.length > 1 ? 's' : ''}`);
    } catch (err) {
      toast.error(err.message || 'Failed to generate SO Excel file');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintAll = () => {
    const logoUrl = `${window.location.origin}/emc_logo_nobg.png`;
    const pagesHtml = students.map((student, idx) => {
      const effectiveSo = student.soNumber || 'Pending DepEd Issuance';
      const effectiveGradDate = student.graduationDate || graduationDate;
      return `
        <div class="so-page ${idx < students.length - 1 ? 'page-break' : ''}">
          <div class="att-tag">Attachment 4 &nbsp;|&nbsp; Candidate ${idx + 1} of ${students.length}</div>
          <div class="header">
            <img src="${logoUrl}" alt="EMC Logo" class="logo" />
            <div class="header-text">
              <div class="school-name">${escapeHtml(data.school?.name || 'EASTERN MINDORO COLLEGE, INC.')}</div>
              <div class="school-addr">${escapeHtml(data.school?.address || 'Bagong Bayan II, Bongabong, Oriental Mindoro')}</div>
              <div class="doc-title">STUDENT'S GRADUATION FORM (SENIOR HIGH SCHOOL — SPECIAL ORDER)</div>
            </div>
          </div>

          <table class="info-table">
            <tr>
              <td class="lbl">Name:</td>
              <td class="val bold">${escapeHtml(student.fullName)}</td>
              <td class="lbl">LRN:</td>
              <td class="val">${escapeHtml(student.lrn || '—')}</td>
            </tr>
            <tr>
              <td class="lbl">Date of Birth:</td>
              <td class="val">${escapeHtml(formatDateReadable(student.dateOfBirth))}</td>
              <td class="lbl">Sex:</td>
              <td class="val">${escapeHtml(student.sex || '—')}</td>
            </tr>
            <tr>
              <td class="lbl">Track / Strand:</td>
              <td class="val">Academic Track — ${escapeHtml(student.strand || data.section?.strand || '—')}</td>
              <td class="lbl">Section / S.Y.:</td>
              <td class="val">${escapeHtml(student.sectionName || data.section?.name || '—')} (${escapeHtml(student.academicYear || data.section?.academicYear || '—')})</td>
            </tr>
            <tr>
              <td class="lbl">Elementary (Gr. 6):</td>
              <td class="val">${escapeHtml(student.elementary?.school || '—')}${student.elementary?.schoolYear ? ` (S.Y. ${escapeHtml(student.elementary.schoolYear)})` : ''}</td>
              <td class="lbl">Gr. 6 Avg / SO No.:</td>
              <td class="val">Avg: ${escapeHtml(student.elementary?.average || '—')} &nbsp;|&nbsp; ${escapeHtml(effectiveSo)}</td>
            </tr>
          </table>

          <div class="grid-two">
            ${renderGradeTableHtml('GRADE 7', student.history?.grade7, 5)}
            ${renderGradeTableHtml('GRADE 8', student.history?.grade8, 5)}
          </div>
          <div class="grid-two">
            ${renderGradeTableHtml('GRADE 9', student.history?.grade9, 5)}
            ${renderGradeTableHtml('GRADE 10', student.history?.grade10, 5)}
          </div>
          <div class="grid-two">
            ${renderGradeTableHtml('GRADE 11 — 1ST SEMESTER', student.history?.grade11Sem1, 5)}
            ${renderGradeTableHtml('GRADE 11 — 2ND SEMESTER', student.history?.grade11Sem2, 5)}
          </div>
          <div class="grid-two">
            ${renderGradeTableHtml('GRADE 12 — 1ST SEMESTER', student.history?.grade12Sem1, 6)}
            ${renderGradeTableHtml('GRADE 12 — 2ND SEMESTER', student.history?.grade12Sem2, 6)}
          </div>

          <div class="cert-box">
            <div class="cert-title">CERTIFICATION</div>
            <div class="cert-body">
              I hereby certify that this is a true record of <strong>${escapeHtml(student.fullName)}</strong>,
              who has satisfactorily completed all requirements for graduation in Senior High School
              (${escapeHtml(student.strand || data.section?.strand || 'Academic Track')}) as prescribed by the Department of Education.
              ${effectiveGradDate ? `Date of Graduation: <strong>${escapeHtml(formatDateReadable(effectiveGradDate))}</strong>.` : ''}
            </div>
            <div class="sigs">
              <div class="sig">
                <div class="sig-line">OFFICE OF THE REGISTRAR</div>
                <div class="sig-role">School Registrar</div>
              </div>
              <div class="sig">
                <div class="sig-line">${escapeHtml(String(principalName || 'CORAZON V. MACARAEG').toUpperCase())}</div>
                <div class="sig-role">${escapeHtml(data.school?.principalTitle || 'High School Principal')}</div>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Attachment 4 — ${escapeHtml(data.section?.name || 'Grade 12')}</title>
  <style>
    @page { size: legal portrait; margin: 10mm; }
    * { box-sizing: border-box; font-family: Calibri, Arial, sans-serif; }
    body { margin: 0; color: #0f172a; font-size: 10px; }
    .so-page { width: 100%; }
    .page-break { page-break-after: always; }
    .att-tag { text-align: right; font-size: 9px; color: #475569; font-style: italic; margin-bottom: 4px; }
    .header { display: flex; align-items: center; justify-content: center; gap: 12px; border-bottom: 2.5px solid #F5C400; padding-bottom: 6px; margin-bottom: 8px; }
    .logo { width: 48px; height: 48px; object-fit: contain; }
    .header-text { text-align: center; }
    .school-name { font-size: 14px; font-weight: 800; color: #001840; }
    .school-addr { font-size: 9.5px; color: #475569; }
    .doc-title { font-size: 11px; font-weight: 700; color: #001840; margin-top: 2px; }
    .info-table { width: 100%; border-collapse: collapse; margin-bottom: 7px; font-size: 9.5px; }
    .info-table td { border: 1px solid #94a3b8; padding: 3px 6px; }
    .info-table .lbl { background: #f8fafc; font-weight: 700; width: 16%; color: #334155; }
    .info-table .val { width: 34%; }
    .info-table .bold { font-weight: 700; }
    .grid-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 6px; }
    .grade-table { width: 100%; border-collapse: collapse; font-size: 8.8px; }
    .grade-table th, .grade-table td { border: 1px solid #94a3b8; padding: 2px 4px; }
    .grade-table .grade-title { background: #001840; color: #fff; text-align: left; font-size: 9.2px; padding: 3px 6px; }
    .grade-table .sub-head th { background: #e2e8f0; color: #0f172a; font-size: 8.2px; }
    .cert-box { margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 6px; text-align: center; }
    .cert-title { font-weight: 800; color: #001840; font-size: 10px; margin-bottom: 3px; }
    .cert-body { font-size: 9.2px; font-style: italic; color: #334155; max-width: 92%; margin: 0 auto 22px; }
    .sigs { display: flex; justify-content: space-around; margin-top: 18px; }
    .sig { width: 40%; text-align: center; }
    .sig-line { font-weight: 800; color: #001840; border-bottom: 1px solid #0f172a; padding-bottom: 2px; font-size: 10px; }
    .sig-role { font-size: 8.8px; color: #475569; margin-top: 2px; }
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => document.body.removeChild(iframe), 1500);
    }, 350);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-gray-200">
        {/* Top Modal Header */}
        <div className="bg-[#001840] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#F5C400]/20 text-[#F5C400] flex items-center justify-center">
              <Award size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">
                DepEd Attachment 4 — Batch Special Order (SO) Preview
              </h2>
              <p className="text-xs text-white/75">
                {data.section?.name} {data.section?.strand ? `• ${data.section.strand}` : ''} • {students.length} Student{students.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrintAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
            >
              <Printer size={14} /> Print {students.length > 1 ? `All (${students.length})` : 'Form'}
            </button>
            <button
              onClick={handleDownloadExcel}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5C400] hover:bg-[#e5b700] text-[#001840] text-xs font-bold transition-colors disabled:opacity-60"
            >
              {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Download Batch Excel (.xlsx)
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-white/80 hover:text-white">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Editable Print/Export Settings Bar + Student Switcher */}
        <div className="bg-slate-50 border-b border-gray-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-gray-600 font-medium">
              Graduation Date:
              <input
                type="date"
                value={graduationDate}
                onChange={(e) => setGraduationDate(e.target.value)}
                className="px-2 py-1 border border-gray-300 rounded-md bg-white text-gray-800 text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-gray-600 font-medium">
              Principal:
              <input
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                className="px-2 py-1 border border-gray-300 rounded-md bg-white text-gray-800 text-xs w-48"
              />
            </label>
          </div>

          {students.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={safeIdx === 0}
                className="p-1 rounded-md border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-40"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="font-semibold text-[#001840]">
                Student {safeIdx + 1} of {students.length}
              </span>
              <button
                onClick={() => setCurrentIndex((i) => Math.min(students.length - 1, i + 1))}
                disabled={safeIdx >= students.length - 1}
                className="p-1 rounded-md border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-40"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}
        </div>

        {/* Attachment 4 Document Preview Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-gray-100">
          {activeStudent ? (
            <div className="bg-white rounded-xl border border-gray-300 shadow-sm p-6 max-w-4xl mx-auto space-y-4">
              <div className="flex items-center justify-between text-[11px] text-gray-500 italic">
                <span>DepEd Attachment 4</span>
                <span>Candidate {safeIdx + 1} of {students.length}</span>
              </div>

              {/* Official EMC Letterhead */}
              <div className="flex items-center justify-center gap-3 pb-3 border-b-2 border-[#F5C400]">
                <img src="/emc_logo_nobg.png" alt="EMC Seal" className="w-14 h-14 object-contain" />
                <div className="text-center">
                  <h3 className="text-base font-extrabold text-[#001840] tracking-wide">
                    {data.school?.name || 'EASTERN MINDORO COLLEGE, INC.'}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {data.school?.address || 'Bagong Bayan II, Bongabong, Oriental Mindoro'}
                  </p>
                  <p className="text-xs font-bold text-[#001840] mt-1">
                    STUDENT&apos;S GRADUATION FORM (SENIOR HIGH SCHOOL — SPECIAL ORDER)
                  </p>
                </div>
              </div>

              {/* Student Profile Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs bg-slate-50 border border-gray-200 rounded-lg p-3">
                <div><span className="font-semibold text-gray-500">Name:</span> <span className="font-bold text-gray-900">{activeStudent.fullName}</span></div>
                <div><span className="font-semibold text-gray-500">LRN:</span> <span className="font-mono text-gray-900">{activeStudent.lrn || '—'}</span></div>
                <div><span className="font-semibold text-gray-500">Date of Birth:</span> <span className="text-gray-800">{formatDateReadable(activeStudent.dateOfBirth)}</span></div>
                <div><span className="font-semibold text-gray-500">Sex:</span> <span className="text-gray-800">{activeStudent.sex || '—'}</span></div>
                <div><span className="font-semibold text-gray-500">Track / Strand:</span> <span className="text-gray-800">Academic Track — {activeStudent.strand || data.section?.strand || '—'}</span></div>
                <div><span className="font-semibold text-gray-500">Section / S.Y.:</span> <span className="text-gray-800">{activeStudent.sectionName} ({activeStudent.academicYear})</span></div>
                <div><span className="font-semibold text-gray-500">Elementary (Gr. 6):</span> <span className="text-gray-800">{activeStudent.elementary?.school || '—'}{activeStudent.elementary?.schoolYear ? ` (S.Y. ${activeStudent.elementary.schoolYear})` : ''}</span></div>
                <div>
                  <span className="font-semibold text-gray-500">Gr. 6 Avg / SO No.:</span>{' '}
                  <span className="text-gray-800">Avg: {activeStudent.elementary?.average || '—'}</span>
                  {' • '}
                  <span className={`font-semibold ${activeStudent.soNumber ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {activeStudent.soNumber || 'Pending DepEd Issuance'}
                  </span>
                </div>
              </div>

              {/* Side-by-side Grade 7–12 Tables */}
              <GradePairPreview
                leftTitle="GRADE 7"
                leftBucket={activeStudent.history?.grade7}
                rightTitle="GRADE 8"
                rightBucket={activeStudent.history?.grade8}
              />
              <GradePairPreview
                leftTitle="GRADE 9"
                leftBucket={activeStudent.history?.grade9}
                rightTitle="GRADE 10"
                rightBucket={activeStudent.history?.grade10}
              />
              <GradePairPreview
                leftTitle="GRADE 11 — 1ST SEMESTER"
                leftBucket={activeStudent.history?.grade11Sem1}
                rightTitle="GRADE 11 — 2ND SEMESTER"
                rightBucket={activeStudent.history?.grade11Sem2}
              />
              <GradePairPreview
                leftTitle="GRADE 12 — 1ST SEMESTER"
                leftBucket={activeStudent.history?.grade12Sem1}
                rightTitle="GRADE 12 — 2ND SEMESTER"
                rightBucket={activeStudent.history?.grade12Sem2}
                minRows={6}
              />

              {/* Certification & Signatory Footer */}
              <div className="pt-3 border-t border-gray-200 text-center space-y-5">
                <div>
                  <p className="text-xs font-extrabold text-[#001840] tracking-wider">CERTIFICATION</p>
                  <p className="text-xs italic text-gray-600 mt-1 max-w-2xl mx-auto">
                    I hereby certify that this is a true record of <strong className="text-gray-900">{activeStudent.fullName}</strong>, who has satisfactorily completed all requirements for graduation in Senior High School ({activeStudent.strand || data.section?.strand || 'Academic Track'}) as prescribed by the Department of Education.
                    {(activeStudent.graduationDate || graduationDate) && (
                      <> Date of Graduation: <strong className="text-gray-900">{formatDateReadable(activeStudent.graduationDate || graduationDate)}</strong>.</>
                    )}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-8 max-w-xl mx-auto pt-4">
                  <div>
                    <div className="border-b border-gray-800 pb-0.5 text-xs font-bold text-[#001840]">OFFICE OF THE REGISTRAR</div>
                    <div className="text-[11px] text-gray-500 mt-0.5">School Registrar</div>
                  </div>
                  <div>
                    <div className="border-b border-gray-800 pb-0.5 text-xs font-bold text-[#001840]">
                      {String(principalName || 'CORAZON V. MACARAEG').toUpperCase()}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">{data.school?.principalTitle || 'High School Principal'}</div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-12 text-gray-500 text-sm">No student records to preview.</div>
          )}
        </div>
      </div>
    </div>
  );
}
