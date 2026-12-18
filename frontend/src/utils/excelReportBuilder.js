// Styled Excel (.xlsx) Report Builder with Official EMC Logo, Header, Footer & Print Setup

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

export function getCurrentPreparedBy() {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return { name: 'Authorized Personnel', role: 'Eastern Mindoro College' };
    const u = JSON.parse(raw);
    const name = u.name || [u.firstName, u.middleName, u.lastName].filter(Boolean).join(' ').trim() || u.email || 'Authorized Personnel';
    const roleMap = {
      admin: 'System Administrator',
      registrar: 'Office of the Registrar',
      teacher: 'Faculty Member',
    };
    return { name, role: roleMap[u.role] || 'Staff' };
  } catch {
    return { name: 'Authorized Personnel', role: 'Eastern Mindoro College' };
  }
}

function addStyledSheet(workbook, logoImageId, { name, title, metadata = [], rows = [], colWidths = [] }) {
  const safeName = String(name || 'Report').replace(/[:\\/?*[\]]/g, '').slice(0, 31) || 'Report';
  const ws = workbook.addWorksheet(safeName, {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.25, footer: 0.3 },
    },
    headerFooter: {
      oddHeader: '&C&B&10EASTERN MINDORO COLLEGE, INC.',
      oddFooter: '&LEastern Mindoro College, Inc. — Official System-Generated Report&RPage &P of &N',
    },
  });

  const keys = rows.length > 0 && rows[0] && typeof rows[0] === 'object' ? Object.keys(rows[0]) : ['Notice'];
  const colCount = Math.max(keys.length, 4);

  // Compute auto-fitted column widths across ALL rows (never narrower than header or actual values)
  const computedWidths = keys.map((key, idx) => {
    const explicit = colWidths[idx] || 0;
    const headerLen = String(key).length + 4;
    let maxDataLen = 0;
    for (let i = 0; i < rows.length; i++) {
      const len = String(rows[i]?.[key] ?? '').length;
      if (len > maxDataLen) maxDataLen = len;
    }
    const desired = Math.max(explicit, headerLen, maxDataLen + 3);
    return Math.min(Math.max(desired, 8), 48);
  });

  ws.columns = keys.map((key, idx) => ({ key, width: computedWidths[idx] }));
  // Ensure at least 4 columns exist for merged header/footer layout
  for (let c = keys.length; c < colCount; c++) {
    ws.getColumn(c + 1).width = 16;
  }

  // ── Official EMC Letterhead (Rows 1–4) ────────────────────────────────────
  const r1 = ws.addRow(['EASTERN MINDORO COLLEGE, INC.']);
  ws.mergeCells(1, 1, 1, colCount);
  r1.height = 24;
  r1.getCell(1).font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF001840' } };
  r1.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const r2 = ws.addRow(['Bagong Bayan II, Bongabong, Oriental Mindoro']);
  ws.mergeCells(2, 1, 2, colCount);
  r2.height = 16;
  r2.getCell(1).font = { name: 'Calibri', size: 10, color: { argb: 'FF475569' } };
  r2.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const r3 = ws.addRow(['Email: emc_1945@yahoo.com   |   Tel. No.: (043) 283-5479']);
  ws.mergeCells(3, 1, 3, colCount);
  r3.height = 16;
  r3.getCell(1).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
  r3.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const r4 = ws.addRow([String(title || safeName).toUpperCase()]);
  ws.mergeCells(4, 1, 4, colCount);
  r4.height = 22;
  r4.getCell(1).font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF102A71' } };
  r4.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = 1; c <= colCount; c++) {
    r4.getCell(c).border = { bottom: { style: 'medium', color: { argb: 'FF001840' } } };
  }

  // Embed Official EMC Logo at top-left
  if (logoImageId !== null && logoImageId !== undefined) {
    ws.addImage(logoImageId, {
      tl: { col: 0.15, row: 0.1 },
      ext: { width: 62, height: 62 },
    });
  }

  // ── Metadata Bar (Row 5) ──────────────────────────────────────────────────
  const generatedStr = new Date().toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const metaParts = [
    ...metadata.filter((m) => m && m.value).map((m) => `${m.label}: ${m.value}`),
    `Generated: ${generatedStr}`,
    `Total Records: ${rows.length}`,
  ];
  const r5 = ws.addRow([metaParts.join('   |   ')]);
  ws.mergeCells(5, 1, 5, colCount);
  r5.height = 19;
  r5.getCell(1).font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF334155' } };
  r5.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  r5.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };

  // Spacer row (Row 6)
  const spacer = ws.addRow([]);
  spacer.height = 8;

  // ── Table Header Row (Row 7) ──────────────────────────────────────────────
  const headerRow = ws.addRow(keys);
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF001840' } };
    cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF001840' } },
      bottom: { style: 'thin', color: { argb: 'FF001840' } },
      left: { style: 'thin', color: { argb: 'FF1E3A5F' } },
      right: { style: 'thin', color: { argb: 'FF1E3A5F' } },
    };
  });

  // ── Data Rows ─────────────────────────────────────────────────────────────
  if (rows.length === 0) {
    const emptyRow = ws.addRow(['No records available for the selected filters.']);
    ws.mergeCells(emptyRow.number, 1, emptyRow.number, colCount);
    emptyRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    emptyRow.getCell(1).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyRow.height = 24;
  } else {
    rows.forEach((rowObj, idx) => {
      const values = keys.map((k) => {
        const val = rowObj?.[k];
        return val === null || val === undefined ? '' : val;
      });
      const r = ws.addRow(values);
      // Dynamically expand row height if any cell wraps across multiple lines
      let maxLines = 1;
      values.forEach((val, colIdx) => {
        const str = String(val ?? '');
        const colW = Math.max(8, (computedWidths[colIdx] || 14) - 2);
        const lines = str
          .split('\n')
          .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / colW)), 0);
        if (lines > maxLines) maxLines = lines;
      });
      r.height = Math.max(20, maxLines * 15 + 5);
      const isEven = idx % 2 === 1;
      r.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber > keys.length) return;
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        if (isEven) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });
  }

  // ── Official Footer & Signatory Block ─────────────────────────────────────
  ws.addRow([]).height = 12;

  const { name: preparedName, role: preparedRole } = getCurrentPreparedBy();
  const midCol = Math.max(2, Math.floor(colCount / 2));

  const sigTitleRow = ws.addRow([]);
  sigTitleRow.height = 18;
  ws.mergeCells(sigTitleRow.number, 1, sigTitleRow.number, midCol);
  ws.mergeCells(sigTitleRow.number, midCol + 1, sigTitleRow.number, colCount);
  sigTitleRow.getCell(1).value = 'Prepared by:';
  sigTitleRow.getCell(1).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF475569' } };
  sigTitleRow.getCell(midCol + 1).value = 'Noted / Verified by:';
  sigTitleRow.getCell(midCol + 1).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF475569' } };

  const sigNameRow = ws.addRow([]);
  sigNameRow.height = 22;
  ws.mergeCells(sigNameRow.number, 1, sigNameRow.number, midCol);
  ws.mergeCells(sigNameRow.number, midCol + 1, sigNameRow.number, colCount);
  sigNameRow.getCell(1).value = `${preparedName}   (${preparedRole})`;
  sigNameRow.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF001840' } };
  sigNameRow.getCell(1).alignment = { vertical: 'bottom' };
  sigNameRow.getCell(midCol + 1).value = '________________________________________';
  sigNameRow.getCell(midCol + 1).font = { name: 'Calibri', size: 10, color: { argb: 'FF475569' } };
  sigNameRow.getCell(midCol + 1).alignment = { vertical: 'bottom' };

  const sigRoleRow = ws.addRow([]);
  sigRoleRow.height = 16;
  ws.mergeCells(sigRoleRow.number, 1, sigRoleRow.number, midCol);
  ws.mergeCells(sigRoleRow.number, midCol + 1, sigRoleRow.number, colCount);
  sigRoleRow.getCell(1).value = 'Eastern Mindoro College — GabAI Academic Portal';
  sigRoleRow.getCell(1).font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };
  sigRoleRow.getCell(midCol + 1).value = 'Office of the Registrar / School Principal';
  sigRoleRow.getCell(midCol + 1).font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };

  // Repeat header row when printed across multiple pages
  ws.pageSetup.printTitlesRow = '1:7';
}

export async function exportStyledExcelReport({
  filename = 'EMC_Report.xlsx',
  title = 'Official Report',
  sheetName = 'Report',
  metadata = [],
  rows = [],
  colWidths = [],
  sheets = null,
}) {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Eastern Mindoro College — GabAI Portal';
  workbook.created = new Date();

  const logoBuffer = await fetchEmcLogoBuffer();
  const logoImageId = logoBuffer
    ? workbook.addImage({ buffer: logoBuffer, extension: 'png' })
    : null;

  if (Array.isArray(sheets) && sheets.length > 0) {
    for (const s of sheets) {
      addStyledSheet(workbook, logoImageId, {
        name: s.name,
        title: s.title || title,
        metadata: s.metadata || metadata,
        rows: s.rows || [],
        colWidths: s.colWidths || [],
      });
    }
  } else {
    addStyledSheet(workbook, logoImageId, {
      name: sheetName,
      title,
      metadata,
      rows,
      colWidths,
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
