import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, FolderPlus, Plus, RotateCcw } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import { createProject, setProjectArchived, useDb } from '@/lib/store';
import {
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Panel,
  Textarea,
  cx,
} from '@/components/ui';

export function ProjectsPage() {
  const t = useT();
  const locale = useLocale();
  const f = useFormat();
  const db = useDb();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [objective, setObjective] = useState('');

  const projects = [...db.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    const project = await createProject({ name, description, objective });
    setSaving(false);
    if (!project) return;
    setName('');
    setDescription('');
    setObjective('');
    setOpen(false);
    navigate(`/projects/${project.id}`);
  }

  return (
    <div>
      <PageHeader
        title={t('projects.title')}
        description={t('projects.subtitle')}
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            {t('projects.new')}
          </Button>
        }
      />

      {projects.length === 0 ? (
        <Panel className="p-4">
          <EmptyState
            icon={<FolderPlus className="size-5" aria-hidden="true" />}
            title={t('projects.empty')}
            body={t('projects.emptyBody')}
            action={
              <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
                {t('projects.new')}
              </Button>
            }
          />
        </Panel>
      ) : (
        <Panel>
          <ul className="divide-y divide-line">
            {projects.map((project) => {
              const tasks = db.tasks.filter((task) => task.projectId === project.id);
              const openTasks = tasks.filter((task) => task.status !== 'done').length;
              const archived = project.status === 'archived';
              return (
                <li
                  key={project.id}
                  className={cx(
                    'flex flex-wrap items-center justify-between gap-3 px-4 py-[var(--row-py)]',
                    archived && 'opacity-60',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/projects/${project.id}`}
                        className="truncate text-[13.5px] font-medium text-ink hover:text-accent"
                      >
                        {project.name}
                      </Link>
                      <span className="rounded-[3px] border border-line bg-raised px-1.5 py-0.5 text-[10.5px] text-ink-soft">
                        {archived ? t('projects.archived') : t('projects.active')}
                      </span>
                    </div>
                    {project.description ? (
                      <p className="truncate pt-0.5 text-[12px] text-ink-soft">{project.description}</p>
                    ) : null}
                    <p className="pt-0.5 text-[11.5px] text-ink-faint">
                      {t('projects.updated', { when: f.relative(project.updatedAt) })} ·{' '}
                      {t('projects.taskCount', { n: f.n(openTasks) })}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                      to={`/projects/${project.id}`}
                      className="rounded-[4px] border border-line px-2.5 py-1 text-[12px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                      lang={locale}
                    >
                      {t('common.open')}
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void setProjectArchived(project.id, !archived)}
                      aria-label={archived ? t('common.restore') : t('common.archive')}
                      title={archived ? t('common.restore') : t('common.archive')}
                    >
                      {archived ? (
                        <RotateCcw className="size-4" aria-hidden="true" />
                      ) : (
                        <Archive className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t('projects.new')}
        description={t('projects.formHint')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" form="new-project-form" disabled={saving}>
              {t('common.create')}
            </Button>
          </>
        }
      >
        <form id="new-project-form" onSubmit={submit} className="space-y-3">
          <Field label={t('projects.name')} htmlFor="project-name">
            <Input
              id="project-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('projects.namePlaceholder')}
              required
              autoFocus
            />
          </Field>
          <Field label={t('projects.description')} htmlFor="project-description">
            <Input
              id="project-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('projects.descriptionPlaceholder')}
            />
          </Field>
          <Field label={t('projects.objective')} htmlFor="project-objective">
            <Textarea
              id="project-objective"
              value={objective}
              onChange={(event) => setObjective(event.target.value)}
              placeholder={t('projects.objectivePlaceholder')}
              rows={3}
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
