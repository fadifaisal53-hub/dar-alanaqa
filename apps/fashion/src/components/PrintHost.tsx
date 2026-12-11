import { useEffect, useState } from 'react';
import { ArrowRight, Printer } from 'lucide-react';
import { closePrint, subscribePrint, type PrintJob } from '@/lib/print';

/** Full-screen sheet for printing. It stays inside the app, with a way back. */
export function PrintHost() {
  const [job, setJob] = useState<PrintJob | null>(null);

  useEffect(() => subscribePrint(setJob), []);

  if (!job) return null;

  const stamp = new Date().toLocaleString('ar-EG-u-nu-latn');

  return (
    <div className="print-root fixed inset-0 z-[70] flex flex-col bg-white text-ink">
      <div className="print-toolbar flex items-center gap-2 border-b border-sand bg-cream px-3 py-2">
        <button
          type="button"
          onClick={closePrint}
          className="btn btn-soft !py-2 gap-1 text-xs"
          aria-label="رجوع"
        >
          <ArrowRight size={16} /> رجوع
        </button>
        <p className="min-w-0 flex-1 truncate text-[0.7rem] text-muted">{job.title}</p>
        <button
          type="button"
          onClick={() => window.print()}
          className="btn btn-gold !py-2 gap-1 text-xs"
        >
          <Printer size={15} /> طباعة / PDF
        </button>
      </div>

      <div className="print-scroll flex-1 overflow-y-auto bg-white">
        <div className="print-doc mx-auto max-w-[900px] bg-white p-5" dir="rtl">
          <div className="print-head">
            <div>
              <div className="print-brand">{job.shop}</div>
              <div className="text-[0.75rem] text-muted">{job.title}</div>
            </div>
            <div className="text-[0.7rem] text-muted">{stamp}</div>
          </div>

          <div dangerouslySetInnerHTML={{ __html: job.body }} />

          <div className="print-foot">
            <span>
              {job.shop} — {job.title}
            </span>
            <span>صفحة 1</span>
          </div>
        </div>
      </div>
    </div>
  );
}
