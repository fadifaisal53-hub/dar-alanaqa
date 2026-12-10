import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, FileText, RotateCcw, Trash2 } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import { addTask, removeTask, setTaskStatus, useDb } from '@/lib/store';
import {
  Button,
  EmptyState,
  Input,
  PageHeader,
  Panel,
  TabPanel,
  Tabs,
  cx,
} from '@/components/ui';
import { ActivityRow } from '@/components/ActivityRow';

export function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const t = useT();
  const f = useFormat();
  const db = useDb();
  const [tab, setTab] = useState('overview');
  const [draft, setDraft] = useState('');

  const project = db.projects.find((item) => item.id === projectId);

  if (!project) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="text-[12.5px] text-ink-soft hover:text-ink">
          ← {t('common.back')}
        </Link>
        <EmptyState title={t('project.notFound')} body={t('project.notFoundBody')} />
      </div>
    );
  }

  const tasks = db.tasks
    .filter((task) => task.projectId === project.id)
    .sort((a, b) => a.order - b.order);
  const done = tasks.filter((task) => task.status === 'done').length;
  const events = db.activity.filter((event) => event.projectId === project.id);

  function submitTask(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!draft.trim()) return;
    void addTask(project!.id, draft);
    setDraft('');
  }

  return (
    <div>
      <div className="pb-3">
        <Link to="/projects" className="text-[12px] text-ink-soft hover:text-ink">
          ← {t('projects.title')}
        </Link>
      </div>

      <PageHeader
        title={project.name}
        description={project.description || project.objective}
        actions={
          <span className="rounded-[3px] border border-line bg-raised px-2 py-1 text-[11.5px] text-ink-soft">
            {project.status === 'archived' ? t('projects.archived') : t('projects.active')}
          </span>
        }
      />

      <Tabs
        value={tab}
        onValueChange={setTab}
        items={[
          { value: 'overview', label: t('project.tab.overview') },
          { value: 'tasks', label: t('project.tab.tasks') },
          { value: 'files', label: t('project.tab.files') },
          { value: 'artifacts', label: t('project.tab.artifacts') },
          { value: 'activity', label: t('project.tab.activity') },
        ]}
      >
        <TabPanel value="overview">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
            <Panel className="p-5">
              <h2 className="pb-2 text-[13px] font-medium text-ink">{t('project.objective')}</h2>
              <p className="text-[13px] leading-relaxed text-ink-soft">
                {project.objective || '—'}
              </p>
              <p className="pt-4 text-[11.5px] text-ink-faint">
                {t('project.created', { when: f.dateTime(project.createdAt) })} ·{' '}
                {t('project.updated', { when: f.relative(project.updatedAt) })}
              </p>
            </Panel>
            <Panel className="p-5">
              <h2 className="pb-3 text-[13px] font-medium text-ink">{t('project.tab.tasks')}</h2>
              <p className="tnum text-[24px] font-medium text-ink">{f.n(done)} / {f.n(tasks.length)}</p>
              <p className="pt-1 text-[12px] text-ink-soft">
                {t('project.counts', { tasks: f.n(tasks.length), done: f.n(done) })}
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => setTab('tasks')}
              >
                {t('project.addTask')}
              </Button>
            </Panel>
          </div>
        </TabPanel>

        <TabPanel value="tasks">
          <Panel>
            <form onSubmit={submitTask} className="flex flex-wrap gap-2 border-b border-line p-4">
              <label htmlFor="new-task" className="sr-only">
                {t('project.taskPlaceholder')}
              </label>
              <Input
                id="new-task"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t('project.taskPlaceholder')}
                className="min-w-0 flex-1"
              />
              <Button type="submit" variant="primary">
                {t('project.addTask')}
              </Button>
            </form>

            {tasks.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t('project.tasksEmpty')} body={t('project.tasksEmptyBody')} />
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {tasks.map((task) => {
                  const isDone = task.status === 'done';
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 px-4 py-[var(--row-py)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cx(
                            'grid size-4 shrink-0 place-items-center rounded-[3px] border',
                            isDone
                              ? 'border-ok/50 bg-ok/15 text-ok'
                              : 'border-line-strong text-transparent',
                          )}
                        >
                          <Check className="size-3" />
                        </span>
                        <span
                          className={cx(
                            'truncate text-[13px]',
                            isDone ? 'text-ink-faint line-through' : 'text-ink',
                          )}
                        >
                          {task.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void setTaskStatus(task.id, isDone ? 'todo' : 'done')}
                        >
                          {isDone ? t('project.markOpen') : t('project.markDone')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t('project.deleteTask')}
                          title={t('project.deleteTask')}
                          onClick={() => void removeTask(task.id)}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </TabPanel>

        <TabPanel value="files">
          <Panel className="p-4">
            <EmptyState
              icon={<FileText className="size-5" aria-hidden="true" />}
              title={t('project.filesEmpty')}
              body={t('project.filesEmptyBody')}
            />
          </Panel>
        </TabPanel>

        <TabPanel value="artifacts">
          <Panel className="p-4">
            <EmptyState
              icon={<RotateCcw className="size-5" aria-hidden="true" />}
              title={t('project.artifactsEmpty')}
              body={t('project.artifactsEmptyBody')}
            />
          </Panel>
        </TabPanel>

        <TabPanel value="activity">
          <Panel>
            {events.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t('project.activityEmpty')} body={t('project.activityEmptyBody')} />
              </div>
            ) : (
              <ul className="divide-y divide-line px-4">
                {events.map((event) => (
                  <ActivityRow key={event.id} event={event} />
                ))}
              </ul>
            )}
          </Panel>
        </TabPanel>
      </Tabs>
    </div>
  );
}
