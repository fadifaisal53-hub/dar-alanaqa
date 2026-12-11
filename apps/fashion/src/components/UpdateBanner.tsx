import { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import {
  checkForUpdate,
  dismissVersion,
  dismissedVersion,
  openRelease,
  type Release,
} from '@/lib/update';
import { cx } from './ui';

/**
 * Shown above the pages when the published release is newer than this build.
 * The install goes over the old app, so the phone keeps its data.
 */
export function UpdateBanner({ className }: { className?: string }) {
  const [release, setRelease] = useState<Release | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void checkForUpdate().then((result) => {
      if (!alive || result.status !== 'new') return;
      if (result.latest.versionCode > dismissedVersion()) setRelease(result.latest);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!release || hidden) return null;

  return (
    <div className={cx('rounded-2xl border border-gold/50 bg-gold/12 px-3 py-2.5', className)}>
      <div className="flex items-start gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ink text-gold">
          <Download size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-gold-deep">
            يتوفر تحديث جديد {release.versionName}
          </p>
          <p className="mt-0.5 text-[0.7rem] text-muted leading-relaxed">
            {release.notes ? `${release.notes}. ` : ''}
            يُثبَّت فوق النسخة الحالية، وتبقى بياناتك كما هي.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              openRelease(release.apkUrl);
              setBusy(false);
            }}
            className={cx('btn btn-primary !py-1.5 mt-1.5 text-xs', busy && 'opacity-60')}
          >
            <RefreshCw size={13} /> تحديث الآن
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            dismissVersion(release.versionCode);
            setHidden(true);
          }}
          className="shrink-0 text-muted"
          aria-label="إخفاء التنبيه"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
