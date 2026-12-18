import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Download, FileSpreadsheet } from 'lucide-react';
import { getCurrentPreparedBy } from '../../utils/excelReportBuilder';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function ReportPreviewModal({
  open,
  onClose,
  title = 'Report Preview',
  subtitle = '',
  metadata = [],
  columns,
  rows = [],
  onDownload,
  downloadLabel = 'Download Excel',
  downloading = false,
  orientation = 'landscape',
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const resolvedColumns = useMemo(() => {
    if (Array.isArray(columns) && columns.length > 0) {
      return columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
    }
    if (rows.length > 0 && rows[0] && typeof rows[0] === 'object') {
      return Object.keys(rows[0]).map((key) => ({ key, label: key }));
    }
    return [];
  }, [columns, rows]);

  if (!open) return null;

  const generatedDate = new Date().toLocaleString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const preparedBy = getCurrentPreparedBy();

  const handlePrint = () => {
    const logoUrl = `${window.location.origin}/emc_logo_nobg.png`;
    const metaHtml = metadata
      .filter((m) => m && m.value)
      .map(
        (m) =>
          `<div class="meta-item"><span class="meta-label">${escapeHtml(m.label)}:</span> <span class="meta-val">${escapeHtml(m.value)}</span></div>`
      )
      .join('');

    const headerCells = resolvedColumns
      .map((col) => `<th>${escapeHtml(col.label)}</th>`)
      .join('');

    const bodyRows = rows
      .map((row) => {
        const cells = resolvedColumns
          .map((col) => `<td>${escapeHtml(row?.[col.key] ?? '')}</td>`)
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} — Eastern Mindoro College</title>
  <style>
    @page { size: ${orientation === 'portrait' ? 'portrait' : 'landscape'}; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 10.5px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .letterhead {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #001840;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .school-brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .school-brand img {
      width: 44px;
      height: 44px;
      object-fit: contain;
    }
    .school-name {
      font-size: 15px;
      font-weight: 800;
      color: #001840;
      margin: 0;
      letter-spacing: 0.3px;
    }
    .school-sub {
      font-size: 10px;
      color: #475569;
      margin: 2px 0 0 0;
    }
    .report-title-box {
      text-align: right;
    }
    .report-title {
      font-size: 13px;
      font-weight: 700;
      color: #001840;
      margin: 0;
    }
    .report-date {
      font-size: 9.5px;
      color: #64748b;
      margin: 2px 0 0 0;
    }
    .meta-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 18px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 7px 10px;
      margin-bottom: 12px;
      font-size: 10px;
    }
    .meta-label { font-weight: 700; color: #475569; }
    .meta-val { color: #001840; font-weight: 600; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th {
      background: #001840;
      color: #ffffff;
      text-align: left;
      padding: 6px 7px;
      font-weight: 700;
      border: 1px solid #001840;
      white-space: nowrap;
    }
    td {
      padding: 5px 7px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      word-break: break-word;
    }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .footer-signatories {
      margin-top: 22px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      page-break-inside: avoid;
    }
    .sig-box {
      font-size: 10px;
      color: #475569;
    }
    .sig-line {
      margin-top: 22px;
      border-top: 1px solid #334155;
      padding-top: 4px;
      font-weight: 700;
      color: #001840;
      max-width: 240px;
    }
    .sig-role {
      font-size: 9px;
      color: #64748b;
    }
    .footer {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="letterhead">
    <div class="school-brand">
      <img src="${logoUrl}" alt="EMC Logo" onerror="this.style.display='none'" />
      <div>
        <p class="school-name">EASTERN MINDORO COLLEGE, INC.</p>
        <p class="school-sub">Bagong Bayan II, Bongabong, Oriental Mindoro</p>
        <p class="school-sub">Email: emc_1945@yahoo.com &bull; Tel. No.: (043) 283-5479</p>
      </div>
    </div>
    <div class="report-title-box">
      <p class="report-title">${escapeHtml(title)}</p>
      <p class="report-date">Generated: ${escapeHtml(generatedDate)}</p>
    </div>
  </div>
  <div class="meta-bar">
    ${metaHtml}
    <div class="meta-item"><span class="meta-label">Total Records:</span> <span class="meta-val">${rows.length}</span></div>
  </div>
  <table>
    <thead><tr>${headerCells}</tr></thead>
    <tbody>${bodyRows || `<tr><td colspan="${Math.max(1, resolvedColumns.length)}" style="text-align:center;padding:16px;color:#64748b;">No records to display</td></tr>`}</tbody>
  </table>
  <div class="footer-signatories">
    <div class="sig-box">
      <div>Prepared by:</div>
      <div class="sig-line">${escapeHtml(preparedBy.name)}</div>
      <div class="sig-role">${escapeHtml(preparedBy.role)}</div>
    </div>
    <div class="sig-box">
      <div>Noted / Verified by:</div>
      <div class="sig-line">Office of the Registrar</div>
      <div class="sig-role">Eastern Mindoro College, Inc.</div>
    </div>
  </div>
  <div class="footer">
    <span>Eastern Mindoro College, Inc. &mdash; Official System-Generated Report (GabAI Portal)</span>
    <span>Printed: ${escapeHtml(generatedDate)} &bull; Total Records: ${rows.length}</span>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    };

    setTimeout(triggerPrint, 250);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[90dvh] max-h-[90dvh] flex flex-col z-10 border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-[#001840] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={18} className="text-[#FFDC5F]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">{title}</h3>
              <p className="text-[11px] text-white/75 truncate">
                {subtitle || `Previewing ${rows.length} record${rows.length !== 1 ? 's' : ''} before printing or downloading`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#FFDC5F] text-[#001840] hover:bg-[#F5C400] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer size={14} />
              <span>Print Report</span>
            </button>
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                disabled={downloading || rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download size={14} />
                <span>{downloading ? 'Downloading...' : downloadLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Printable Document Preview Body */}
        <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6">
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4 min-w-0">
            {/* Official EMC Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-[#001840] pb-3.5">
              <div className="flex items-center gap-3">
                <img
                  src="/emc_logo_nobg.png"
                  alt="EMC Official Seal"
                  className="w-12 h-12 object-contain shrink-0"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
                <div>
                  <h4 className="text-sm sm:text-base font-black text-[#001840] tracking-tight">
                    EASTERN MINDORO COLLEGE, INC.
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    Bagong Bayan II, Bongabong, Oriental Mindoro
                  </p>
                  <p className="text-[10.5px] text-gray-500">
                    Email: emc_1945@yahoo.com &bull; Tel. No.: (043) 283-5479
                  </p>
                </div>
              </div>
              <div className="sm:text-right">
                <p className="text-xs font-bold text-[#001840]">{title}</p>
                <p className="text-[11px] text-gray-500">Generated: {generatedDate}</p>
              </div>
            </div>

            {/* Metadata pills */}
            <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-xs">
              {metadata
                .filter((m) => m && m.value)
                .map((m, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1 bg-white border border-gray-200 px-2.5 py-1 rounded-lg">
                    <span className="text-gray-500 font-medium">{m.label}:</span>
                    <span className="text-[#001840] font-bold">{m.value}</span>
                  </span>
                ))}
              <span className="inline-flex items-center gap-1 bg-[#EEF2FF] border border-[#102A71]/20 px-2.5 py-1 rounded-lg">
                <span className="text-[#102A71] font-medium">Total Records:</span>
                <span className="text-[#001840] font-bold">{rows.length}</span>
              </span>
            </div>

            {/* Data Table */}
            <div className="overflow-x-auto border border-gray-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#001840] text-white">
                    {resolvedColumns.map((col) => (
                      <th
                        key={col.key}
                        className="px-3 py-2.5 font-semibold whitespace-nowrap border-r border-white/10 last:border-r-0"
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(1, resolvedColumns.length)}
                        className="px-4 py-10 text-center text-gray-400"
                      >
                        No records available to preview.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                        {resolvedColumns.map((col) => (
                          <td
                            key={col.key}
                            className="px-3 py-2 text-gray-700 border-r border-gray-100 last:border-r-0 align-top"
                          >
                            {row?.[col.key] !== undefined && row?.[col.key] !== null && row?.[col.key] !== ''
                              ? String(row[col.key])
                              : '—'}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Official EMC Footer & Signatory Block */}
            <div className="pt-4 border-t border-gray-200 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-gray-600">
                <div>
                  <p className="text-[11px] text-gray-500">Prepared by:</p>
                  <p className="mt-5 pt-1 border-t border-gray-400 font-bold text-[#001840] max-w-[240px]">
                    {preparedBy.name}
                  </p>
                  <p className="text-[11px] text-gray-500">{preparedBy.role}</p>
                </div>
                <div>
                  <p className="text-[11px] text-gray-500">Noted / Verified by:</p>
                  <p className="mt-5 pt-1 border-t border-gray-400 font-bold text-[#001840] max-w-[240px]">
                    Office of the Registrar
                  </p>
                  <p className="text-[11px] text-gray-500">Eastern Mindoro College, Inc.</p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-2 border-t border-gray-100 text-[11px] text-gray-400">
                <span>Eastern Mindoro College, Inc. &mdash; Official System-Generated Report (GabAI Portal)</span>
                <span>Generated: {generatedDate} &bull; Total Records: {rows.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default ReportPreviewModal;
