import { useState } from 'react';
import { PageHeader, Panel } from '@/components/ui';
import { api } from '@/lib/nexus-api';

export function EngineeringLabPage() {
  const [voltage, setVoltage] = useState('12');
  const [resistance, setResistance] = useState('4');
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState<string>('');

  const run = async (capability: string, payload: Record<string, unknown>) => {
    setError('');
    try {
      const res = await api.runEngine('engineering', capability, payload);
      setResult(JSON.stringify(res.result, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    }
  };

  return (
    <div>
      <PageHeader title="Engineering Lab" description="Electrical engineering calculations." />
      <Panel className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <input className="border border-line rounded px-2 py-1" placeholder="Voltage" value={voltage} onChange={(e) => setVoltage(e.target.value)} />
          <input className="border border-line rounded px-2 py-1" placeholder="Resistance" value={resistance} onChange={(e) => setResistance(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="px-3 py-1 border rounded" onClick={() => run('engineering.ohm', { voltage: Number(voltage), resistance: Number(resistance) })}>Ohm's Law</button>
          <button className="px-3 py-1 border rounded" onClick={() => run('engineering.series_resistance', { resistances: [Number(resistance), Number(resistance)] })}>Series (2x)</button>
          <button className="px-3 py-1 border rounded" onClick={() => run('engineering.parallel_resistance', { resistances: [Number(resistance), Number(resistance)] })}>Parallel (2x)</button>
        </div>
        {error ? <pre className="text-danger text-sm">{error}</pre> : null}
        {result ? <pre className="text-sm bg-raised p-2 rounded">{result}</pre> : null}
      </Panel>
    </div>
  );
}
