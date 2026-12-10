import { useEffect, useState } from 'react';
import { PageHeader, Panel, Button, EmptyState } from '@/components/ui';
import { api } from '@/lib/nexus-api';

export function AgentWorkspace() {
  const [agents, setAgents] = useState<any[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [selectedRun, setSelectedRun] = useState<any>(null);
  const [goal, setGoal] = useState('');
  const [expression, setExpression] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setAgents(await api.listAgents());
      setRuns(await api.listAgentRuns());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    }
  };

  useEffect(() => { load(); }, []);

  const submit = async () => {
    setError('');
    try {
      const payload: Record<string, unknown> = { goal };
      if (expression) payload.expression = expression;
      const r: any = await api.createAgentRun(payload);
      const run = await api.getAgentRun(r.id);
      setSelectedRun(run);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    }
  };

  return (
    <div>
      <PageHeader title="Agent Workspace" description="Multi-agent orchestration runs." />
      {error ? <div className="text-danger text-sm pb-3">{error}</div> : null}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Panel className="p-4 space-y-3">
          <h3 className="font-medium">Agents</h3>
          {agents.map((a: any) => (
            <div key={a.id} className="border border-line rounded p-2">
              <div className="font-medium">{a.name}</div>
              <div className="text-xs text-ink-faint">{a.role} — {a.capabilities.join(', ')}</div>
            </div>
          ))}
          {agents.length === 0 ? <EmptyState title="No agents" body="Agent registry empty." /> : null}
        </Panel>
        <Panel className="p-4 space-y-3">
          <h3 className="font-medium">New Run</h3>
          <input className="border border-line rounded px-2 py-1 w-full" placeholder="Goal" value={goal} onChange={(e) => setGoal(e.target.value)} />
          <input className="border border-line rounded px-2 py-1 w-full" placeholder="Expression (optional)" value={expression} onChange={(e) => setExpression(e.target.value)} />
          <Button onClick={submit} disabled={!goal}>Run</Button>
        </Panel>
      </div>
      <Panel className="p-4 mt-4 space-y-2">
        <h3 className="font-medium">Run History</h3>
        {runs.map((r: any) => (
          <button key={r.id} className="block text-left w-full border border-line rounded p-2 hover:bg-surface-raised" onClick={async () => setSelectedRun(await api.getAgentRun(r.id))}>
            <div className="font-medium">{r.goal}</div>
            <div className="text-xs text-ink-faint">{r.status} — {r.id}</div>
          </button>
        ))}
        {runs.length === 0 ? <EmptyState title="No runs" body="Start a run." /> : null}
      </Panel>
      {selectedRun ? (
        <Panel className="p-4 mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">Run {selectedRun.id}</h3>
            <Button onClick={async () => { await api.cancelAgentRun(selectedRun.id); setSelectedRun(await api.getAgentRun(selectedRun.id)); }}>Cancel</Button>
          </div>
          <div className="text-sm">Status: {selectedRun.status}</div>
          <h4 className="font-medium mt-2">Tasks</h4>
          {(selectedRun.tasks || []).map((t: any) => (
            <div key={t.id} className="border border-line rounded p-2 text-sm">
              <div>{t.agent_id} — {t.capability}: {t.status} ({t.verification_status || 'n/a'})</div>
              {t.error ? <div className="text-danger text-xs">{t.error}</div> : null}
            </div>
          ))}
          <h4 className="font-medium mt-2">Messages</h4>
          {(selectedRun.messages || []).slice(0, 20).map((m: any) => (
            <div key={m.id} className="text-xs text-ink-faint">{m.sender} → {m.receiver}: {m.message_type}</div>
          ))}
        </Panel>
      ) : null}
    </div>
  );
}