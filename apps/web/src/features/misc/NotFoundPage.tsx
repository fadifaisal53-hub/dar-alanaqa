import { Link } from 'react-router-dom';
import { useT } from '@/lib/i18n';
import { EmptyState, PageHeader, Panel, buttonStyles } from '@/components/ui';

export function NotFoundPage() {
  const t = useT();
  return (
    <div>
      <PageHeader title={t('notfound.title')} description={t('notfound.body')} />
      <Panel className="p-4">
        <EmptyState
          title={t('notfound.title')}
          body={t('notfound.body')}
          action={
            <Link to="/workspace" className={buttonStyles('secondary', 'sm')}>
              {t('nav.workspace')}
            </Link>
          }
        />
      </Panel>
    </div>
  );
}
