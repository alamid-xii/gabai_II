import { useCallback, useState } from 'react';
import { FileText } from 'lucide-react';
import { API } from '../../config/api';
import { PdfPreviewModal } from '../../components/reports/PdfPreviewModal';

export default function EnrollmentPdfButton({ enrollmentId }) {
  const [previewOpen, setPreviewOpen] = useState(false);

  const fetchEnrollmentPdf = useCallback(async () => {
    const response = await fetch(`${API}/enrollments/${enrollmentId}/pdf`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    });
    if (!response.ok) {
      throw new Error('Could not load the enrollment PDF. Please try again.');
    }
    return await response.blob();
  }, [enrollmentId]);

  return (
    <>
      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        aria-label="Preview, print, or download enrollment PDF"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#001840]/20 bg-white text-[#001840] rounded-lg text-xs font-medium hover:bg-gray-50 transition-colors cursor-pointer"
      >
        <FileText size={13} />
        Enrollment PDF
      </button>

      <PdfPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Enrollment Application PDF (#${enrollmentId})`}
        subtitle="Preview, print, or download the official enrollment form"
        fetchPdfBlob={fetchEnrollmentPdf}
        filename={`enrollment-${enrollmentId}.pdf`}
      />
    </>
  );
}
