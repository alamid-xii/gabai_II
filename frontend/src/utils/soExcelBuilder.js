// DepEd Attachment 4 — Student's Graduation Form (Batch Special Order Excel Builder)

let cachedLogoBuffer = null;

async function fetchEmcLogoBuffer() {
  if (cachedLogoBuffer) return cachedLogoBuffer;
  try {
    const res = await fetch('/emc_logo_nobg.png');
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    cachedLogoBuffer = buf;
    return buf;
  } catch {
    return null;
  }
}

function formatDateReadable(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FF94A3B8' } },
  left: { style: 'thin', color: { argb: 'FF94A3B8' } },
  bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
  right: { style: 'thin', color: { argb: 'FF94A3B8' } },
};

const NAVY_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF001840' } };
const SUBHEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const LIGHT_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
const GOLD_BORDER = { style: 'medium', color: { argb: 'FFF5C400' } };

function styleBorderRange(ws, rowIdx, startCol, endCol) {
  for (let c = startCol; c <= endCol; c++) {
    ws.getCell(rowIdx, c).border = THIN_BORDER;
  }
}

function renderSideBySideGradeBlock(ws, startRow, leftTitle, leftBucket, rightTitle, rightBucket, minRows = 6) {
  let r = startRow;

  // Grade level section header row
  ws.mergeCells(r, 1, r, 3);
  ws.mergeCells(r, 4, r, 6);
  const leftLabel = `${leftTitle}${leftBucket?.schoolYear ? `  (S.Y. ${leftBucket.schoolYear})` : ''}`;
  const rightLabel = `${rightTitle}${rightBucket?.schoolYear ? `  (S.Y. ${rightBucket.schoolYear})` : ''}`;

  const lHeader = ws.getCell(r, 1);
  lHeader.value = leftLabel;
  lHeader.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
  lHeader.fill = NAVY_FILL;
  lHeader.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const rHeader = ws.getCell(r, 4);
  rHeader.value = rightLabel;
  rHeader.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
  rHeader.fill = NAVY_FILL;
  rHeader.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  styleBorderRange(ws, r, 1, 6);
  ws.getRow(r).height = 19;
  r += 1;

  // Column subheaders
  const subLabels = ['SUBJECTS', 'FINAL GRADE', 'ACTION TAKEN', 'SUBJECTS', 'FINAL GRADE', 'ACTION TAKEN'];
  subLabels.forEach((lbl, idx) => {
    const cell = ws.getCell(r, idx + 1);
    cell.value = lbl;
    cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = SUBHEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: idx % 3 === 0 ? 'left' : 'center' };
    cell.border = THIN_BORDER;
  });
  ws.getRow(r).height = 17;
  r += 1;

  const leftSubjs = leftBucket?.subjects || [];
  const rightSubjs = rightBucket?.subjects || [];
  const rowCount = Math.max(minRows, leftSubjs.length, rightSubjs.length);

  for (let i = 0; i < rowCount; i++) {
    const ls = leftSubjs[i];
    const rs = rightSubjs[i];
    const values = [
      ls ? (ls.description || ls.code || '') : '',
      ls && ls.finalGrade !== '' && ls.finalGrade !== null ? ls.finalGrade : '',
      ls ? (ls.actionTaken || '') : '',
      rs ? (rs.description || rs.code || '') : '',
      rs && rs.finalGrade !== '' && rs.finalGrade !== null ? rs.finalGrade : '',
      rs ? (rs.actionTaken || '') : '',
    ];

    values.forEach((val, idx) => {
      const cell = ws.getCell(r, idx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 8.5, color: { argb: 'FF1E293B' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: idx % 3 === 0 ? 'left' : 'center',
        wrapText: true,
      };
      cell.border = THIN_BORDER;
      if (i % 2 === 1) cell.fill = LIGHT_FILL;
    });
    ws.getRow(r).height = 16;
    r += 1;
  }

  return r;
}

/**
 * Generates and downloads a DepEd Attachment 4 Batch Special Order (.xlsx) workbook
 * containing all students in the selected Grade 12 section stacked vertically (1 student per page).
 */
export async function downloadBatchSoExcel({
  section,
  school,
  students = [],
  graduationDate = '',
  principalName = 'CORAZON V. MACARAEG',
  soNumber = '',
}) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GabAI Enrollment System — Eastern Mindoro College, Inc.';
  workbook.created = new Date();

  const logoBuf = await fetchEmcLogoBuffer();
  const logoImageId = logoBuf ? workbook.addImage({ buffer: logoBuf, extension: 'png' }) : null;

  const sheetLabel = `${section?.name || 'Grade 12'}${section?.strand ? ` - ${section.strand}` : ''}`
    .replace(/[:\\/?*[\]]/g, '')
    .slice(0, 31) || 'Attachment 4 SO';

  const ws = workbook.addWorksheet(sheetLabel, {
    pageSetup: {
      orientation: 'portrait',
      paperSize: 5, // Legal (standard DepEd SO form)
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.25 },
    },
    headerFooter: {
      oddHeader: '&C&B&9EASTERN MINDORO COLLEGE, INC. — DEPED ATTACHMENT 4 (SPECIAL ORDER)',
      oddFooter: '&LEastern Mindoro College, Inc. — Student\'s Graduation Form&RPage &P of &N',
    },
  });

  // 6 columns: Left (Subject, Grade, Action) | Right (Subject, Grade, Action)
  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 11;
  ws.getColumn(3).width = 12;
  ws.getColumn(4).width = 30;
  ws.getColumn(5).width = 11;
  ws.getColumn(6).width = 12;

  let currentRow = 1;

  students.forEach((student, idx) => {
    const blockStart = currentRow;

    // Attachment 4 tag
    ws.mergeCells(currentRow, 1, currentRow, 6);
    const tagCell = ws.getCell(currentRow, 1);
    tagCell.value = `Attachment 4  |  Candidate ${idx + 1} of ${students.length}`;
    tagCell.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF475569' } };
    tagCell.alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(currentRow).height = 14;
    currentRow += 1;

    // Logo + School Header
    if (logoImageId !== null) {
      ws.addImage(logoImageId, {
        tl: { col: 0.15, row: currentRow - 0.8 },
        ext: { width: 52, height: 52 },
      });
    }

    ws.mergeCells(currentRow, 1, currentRow, 6);
    const schoolCell = ws.getCell(currentRow, 1);
    schoolCell.value = school?.name || 'EASTERN MINDORO COLLEGE, INC.';
    schoolCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF001840' } };
    schoolCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(currentRow).height = 20;
    currentRow += 1;

    ws.mergeCells(currentRow, 1, currentRow, 6);
    const addrCell = ws.getCell(currentRow, 1);
    addrCell.value = school?.address || 'Bagong Bayan II, Bongabong, Oriental Mindoro';
    addrCell.font = { name: 'Calibri', size: 9, color: { argb: 'FF475569' } };
    addrCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(currentRow).height = 15;
    currentRow += 1;

    ws.mergeCells(currentRow, 1, currentRow, 6);
    const titleCell = ws.getCell(currentRow, 1);
    titleCell.value = "STUDENT'S GRADUATION FORM (SENIOR HIGH SCHOOL — SPECIAL ORDER)";
    titleCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF001840' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 1; c <= 6; c++) {
      ws.getCell(currentRow, c).border = { bottom: GOLD_BORDER };
    }
    ws.getRow(currentRow).height = 19;
    currentRow += 1;

    // Student Profile Grid (3 rows)
    const effectiveSo = student.soNumber || soNumber || 'Pending DepEd Issuance';
    const effectiveGradDate = student.graduationDate || graduationDate;
    const infoRows = [
      ['Name:', student.fullName || '—', 'LRN:', student.lrn || '—'],
      ['Date of Birth:', formatDateReadable(student.dateOfBirth), 'Sex:', student.sex || '—'],
      ['Track / Strand:', `Academic Track — ${student.strand || section?.strand || '—'}`, 'Section / S.Y.:', `${student.sectionName || section?.name || '—'} (${student.academicYear || section?.academicYear || '—'})`],
      ['Elementary (Gr. 6):', `${student.elementary?.school || '—'}${student.elementary?.schoolYear ? ` (S.Y. ${student.elementary.schoolYear})` : ''}`, 'Grade 6 Avg / SO No.:', `Avg: ${student.elementary?.average || '—'}  |  ${effectiveSo}`],
    ];

    for (const [k1, v1, k2, v2] of infoRows) {
      ws.mergeCells(currentRow, 2, currentRow, 3);
      ws.mergeCells(currentRow, 5, currentRow, 6);

      ws.getCell(currentRow, 1).value = k1;
      ws.getCell(currentRow, 1).font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF334155' } };
      ws.getCell(currentRow, 1).fill = LIGHT_FILL;

      ws.getCell(currentRow, 2).value = v1;
      ws.getCell(currentRow, 2).font = { name: 'Calibri', size: 9, bold: k1 === 'Name:', color: { argb: 'FF0F172A' } };

      ws.getCell(currentRow, 4).value = k2;
      ws.getCell(currentRow, 4).font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF334155' } };
      ws.getCell(currentRow, 4).fill = LIGHT_FILL;

      ws.getCell(currentRow, 5).value = v2;
      ws.getCell(currentRow, 5).font = { name: 'Calibri', size: 9, color: { argb: 'FF0F172A' } };

      styleBorderRange(ws, currentRow, 1, 6);
      ws.getRow(currentRow).height = 17;
      currentRow += 1;
    }

    // Small spacer
    ws.getRow(currentRow).height = 6;
    currentRow += 1;

    // Grade 7 | Grade 8
    currentRow = renderSideBySideGradeBlock(
      ws,
      currentRow,
      'GRADE 7',
      student.history?.grade7,
      'GRADE 8',
      student.history?.grade8,
      6
    );
    ws.getRow(currentRow).height = 5;
    currentRow += 1;

    // Grade 9 | Grade 10
    currentRow = renderSideBySideGradeBlock(
      ws,
      currentRow,
      'GRADE 9',
      student.history?.grade9,
      'GRADE 10',
      student.history?.grade10,
      6
    );
    ws.getRow(currentRow).height = 5;
    currentRow += 1;

    // Grade 11 Sem 1 | Sem 2
    currentRow = renderSideBySideGradeBlock(
      ws,
      currentRow,
      'GRADE 11 — 1ST SEMESTER',
      student.history?.grade11Sem1,
      'GRADE 11 — 2ND SEMESTER',
      student.history?.grade11Sem2,
      6
    );
    ws.getRow(currentRow).height = 5;
    currentRow += 1;

    // Grade 12 Sem 1 | Sem 2
    currentRow = renderSideBySideGradeBlock(
      ws,
      currentRow,
      'GRADE 12 — 1ST SEMESTER',
      student.history?.grade12Sem1,
      'GRADE 12 — 2ND SEMESTER',
      student.history?.grade12Sem2,
      7
    );
    ws.getRow(currentRow).height = 8;
    currentRow += 1;

    // Certification block
    ws.mergeCells(currentRow, 1, currentRow, 6);
    const certTitle = ws.getCell(currentRow, 1);
    certTitle.value = 'CERTIFICATION';
    certTitle.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF001840' } };
    certTitle.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(currentRow).height = 16;
    currentRow += 1;

    ws.mergeCells(currentRow, 1, currentRow, 6);
    const certText = ws.getCell(currentRow, 1);
    certText.value = `I hereby certify that this is a true record of ${student.fullName || 'the student'}, who has satisfactorily completed all requirements for graduation in Senior High School (${student.strand || section?.strand || 'Academic Track'}) as prescribed by the Department of Education.${effectiveGradDate ? ` Date of Graduation: ${formatDateReadable(effectiveGradDate)}.` : ''}`;
    certText.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF334155' } };
    certText.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    ws.getRow(currentRow).height = 28;
    currentRow += 1;

    // Signatory row
    ws.getRow(currentRow).height = 16;
    currentRow += 1;

    ws.mergeCells(currentRow, 1, currentRow, 3);
    ws.mergeCells(currentRow, 4, currentRow, 6);
    const prepCell = ws.getCell(currentRow, 1);
    prepCell.value = 'OFFICE OF THE REGISTRAR';
    prepCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF001840' } };
    prepCell.alignment = { horizontal: 'center', vertical: 'bottom' };

    const prinCell = ws.getCell(currentRow, 4);
    prinCell.value = String(principalName || 'CORAZON V. MACARAEG').toUpperCase();
    prinCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF001840' } };
    prinCell.alignment = { horizontal: 'center', vertical: 'bottom' };
    ws.getRow(currentRow).height = 18;
    currentRow += 1;

    ws.mergeCells(currentRow, 1, currentRow, 3);
    ws.mergeCells(currentRow, 4, currentRow, 6);
    ws.getCell(currentRow, 1).value = 'School Registrar';
    ws.getCell(currentRow, 1).font = { name: 'Calibri', size: 8.5, color: { argb: 'FF475569' } };
    ws.getCell(currentRow, 1).alignment = { horizontal: 'center', vertical: 'top' };

    ws.getCell(currentRow, 4).value = school?.principalTitle || 'High School Principal';
    ws.getCell(currentRow, 4).font = { name: 'Calibri', size: 8.5, color: { argb: 'FF475569' } };
    ws.getCell(currentRow, 4).alignment = { horizontal: 'center', vertical: 'top' };
    ws.getRow(currentRow).height = 16;

    // Add page break after each student except the last
    if (idx < students.length - 1) {
      ws.getRow(currentRow).addPageBreak();
      currentRow += 2;
    } else {
      currentRow += 1;
    }

    // Silence unused var lint
    void blockStart;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeFileBase = `SO_Attachment4_${section?.name || 'Grade12'}_${section?.strand || 'SHS'}_${section?.academicYear || ''}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  a.href = url;
  a.download = `${safeFileBase}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
