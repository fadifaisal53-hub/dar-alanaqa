import { useSyncExternalStore } from 'react';
import type {
  ActivityEvent,
  Project,
  ProviderDescriptor,
  Task,
  TaskStatus,
  UserPreferences,
} from '@nexus/contracts';
import { ApiError, api } from './nexus-api';

/**
 * Milestone 2: the interface reads and writes through the local NEXUS API.
 * This module is a cache plus action surface; pages never call fetch or
 * localStorage themselves.
 */

export type ApiStatus = 'connecting' | 'online' | 'offline';

export interface ApiState {
  status: ApiStatus;
  error?: string;
}

export interface Db {
  projects: Project[];
  tasks: Task[];
  activity: ActivityEvent[];
  settings: UserPreferences;
  provider: ProviderDescriptor | null;
  api: ApiState;
  /** Message for the most recent failed mutation, cleared on dismiss. */
  lastError?: string;
}

export const DEFAULT_SETTINGS: UserPreferences = {
  locale: 'en',
  density: 'comfortable',
  numerals: 'western',
  telemetry: 'off',
  localOnly: true,
};

let db: Db = {
  projects: [],
  tasks: [],
  activity: [],
  settings: { ...DEFAULT_SETTINGS },
  provider: null,
  api: { status: 'connecting' },
};

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function commit(patch: Partial<Db>): void {
  db = { ...db, ...patch };
  notify();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDb(): Db {
  return db;
}

export function useDb(): Db {
  return useSyncExternalStore(subscribe, getDb, getDb);
}

function offline(error: unknown): void {
  const message = error instanceof ApiError ? error.message : undefined;
  commit({ api: { status: 'offline', error: message } });
}

function settled(error: unknown): void {
  if (error instanceof ApiError && error.code === 'network') {
    offline(error);
    return;
  }
  commit({
    api: { status: 'online' },
    lastError: error instanceof Error ? error.message : undefined,
  });
}

let connecting: Promise<void> | null = null;

/** Loads the whole workspace from the API. Idempotent while in flight. */
export function connect(): Promise<void> {
  if (connecting) return connecting;
  commit({ api: { status: 'connecting' } });
  connecting = (async () => {
    try {
      const [projects, activity, settings, tasks] = await Promise.all([
        api.listProjects(),
        api.listActivity(),
        api.getSettings(),
        api.listTasks(),
      ]);
      commit({
        projects,
        tasks,
        activity,
        settings: settings.preferences,
        provider: settings.providers[0] ?? null,
        api: { status: 'online' },
        lastError: undefined,
      });
      // Health is a separate, bounded probe so the first paint never waits.
      void refreshProviderHealth();
    } catch (error) {
      offline(error);
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

export async function refresh(): Promise<void> {
  try {
    const [projects, activity, tasks] = await Promise.all([
      api.listProjects(),
      api.listActivity(),
      api.listTasks(),
    ]);
    commit({ projects, tasks, activity, api: { status: 'online' } });
  } catch (error) {
    offline(error);
  }
}

/** Bounded provider probe; silent on failure so the shell stays usable. */
export async function refreshProviderHealth(): Promise<void> {
  if (!db.provider?.configured) return;
  try {
    const provider = await api.checkProviderHealth();
    commit({ provider });
  } catch {
    // Keep the previous status; a provider outage is not an app error.
  }
}

export async function createProject(input: {
  name: string;
  description?: string;
  objective?: string;
}): Promise<Project | undefined> {
  try {
    const project = await api.createProject(input);
    await refresh();
    commit({ lastError: undefined });
    return project;
  } catch (error) {
    settled(error);
    return undefined;
  }
}

export async function setProjectArchived(id: string, archived: boolean): Promise<void> {
  try {
    await api.updateProject(id, archived ? 'archived' : 'active');
    await refresh();
  } catch (error) {
    settled(error);
  }
}

export async function addTask(projectId: string, title: string): Promise<Task | undefined> {
  const text = title.trim();
  if (!text) return undefined;
  try {
    const task = await api.createTask(projectId, text);
    await refresh();
    return task;
  } catch (error) {
    settled(error);
    return undefined;
  }
}

export async function setTaskStatus(id: string, status: TaskStatus): Promise<void> {
  try {
    await api.updateTask(id, status);
    await refresh();
  } catch (error) {
    settled(error);
  }
}

export async function removeTask(id: string): Promise<void> {
  try {
    await api.deleteTask(id);
    await refresh();
  } catch (error) {
    settled(error);
  }
}

/** Settings apply immediately and revert if the API refuses the change. */
export async function updateSettings(patch: Partial<UserPreferences>): Promise<void> {
  const previous = db.settings;
  commit({ settings: { ...previous, ...patch } });
  try {
    const envelope = await api.updateSettings(patch);
    commit({
      settings: envelope.preferences,
      api: { status: 'online' },
      lastError: undefined,
    });
  } catch (error) {
    commit({ settings: previous });
    settled(error);
  }
}

export async function resetAll(): Promise<void> {
  try {
    await api.resetData();
    await connect();
  } catch (error) {
    settled(error);
  }
}

export function clearError(): void {
  commit({ lastError: undefined });
}
