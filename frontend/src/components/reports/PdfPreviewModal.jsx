import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Download, FileText, RefreshCw, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

export function PdfPreviewModal({
  open,
  onClose,
  title = 'PDF Report Preview',
  subtitle = '',
  fetchPdfBlob,
  filename = 'report.pdf',
}) {
  const [pdfUrl, setPdfUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const iframeRef = useRef(null);
  const blobUrlRef = useRef('');

  const loadPdf = useCallback(async () => {
    if (!fetchPdfBlob) return;
    setLoading(true);
    setError('');
    try {
      const blob = await fetchPdfBlob();
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      blobUrlRef.current = nextUrl;
      setPdfUrl(nextUrl);
    } catch (err) {
      setError(err?.message || 'Failed to load PDF preview');
    } finally {
      setLoading(false);
    }
  }, [fetchPdfBlob]);

  useEffect(() => {
    if (!open) {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = '';
      }
      setPdfUrl('');
      setError('');
      return;
    }
    loadPdf();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = '';
      }
    };
  }, [open, loadPdf, onClose]);

  if (!open) return null;

  const handleDownload = () => {
    if (!pdfUrl) return;
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success(`Downloaded ${filename}`);
  };

  const handlePrint = () => {
    if (!pdfUrl) return;
    try {
      const frame = iframeRef.current;
      if (frame?.contentWindow) {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        return;
      }
    } catch {
      // Fallback to opening PDF in new tab for printing
    }
    const win = window.open(pdfUrl, '_blank', 'noopener');
    if (win) {
      win.focus();
    } else {
      toast.info('Use the PDF viewer print icon to print this document.');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[90dvh] max-h-[90dvh] flex flex-col z-10 border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-[#001840] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <FileText size={18} className="text-[#FFDC5F]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">{title}</h3>
              {subtitle && <p className="text-[11px] text-white/75 truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !pdfUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#FFDC5F] text-[#001840] hover:bg-[#F5C400] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer size={14} />
              <span>Print PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={loading || !pdfUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download size={14} />
              <span>Download PDF</span>
            </button>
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

        {/* PDF Preview Frame */}
        <div className="flex-1 bg-slate-100 relative min-h-0">
          {loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-gray-500 text-sm">
              <RefreshCw size={24} className="animate-spin text-[#001840]" />
              <span>Generating PDF preview...</span>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle size={32} className="text-red-500" />
              <p className="text-sm font-semibold text-gray-800">{error}</p>
              <button
                type="button"
                onClick={loadPdf}
                className="px-4 py-2 rounded-xl bg-[#001840] text-white text-xs font-bold hover:bg-[#102A71] transition-colors cursor-pointer"
              >
                Retry Preview
              </button>
            </div>
          ) : pdfUrl ? (
            <iframe
              ref={iframeRef}
              src={pdfUrl}
              title={title}
              className="w-full h-full border-0 bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default PdfPreviewModal;
