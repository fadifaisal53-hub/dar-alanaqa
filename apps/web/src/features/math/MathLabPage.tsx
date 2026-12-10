import { useState } from 'react';
import { PageHeader, Panel } from '@/components/ui';
import { api } from '@/lib/nexus-api';

export function MathLabPage() {
  const [expression, setExpression] = useState('x**2 - 4');
  const [variable, setVariable] = useState('x');
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState<string>('');

  const run = async (capability: string, payload: Record<string, unknown>) => {
    setError('');
    try {
      const res = await api.runEngine('math', capability, payload);
      setResult(JSON.stringify(res.result, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    }
  };

  return (
    <div>
      <PageHeader title="Math Lab" description="Symbolic and numeric computation." />
      <Panel className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <input className="border border-line rounded px-2 py-1" value={expression} onChange={(e) => setExpression(e.target.value)} />
          <input className="border border-line rounded px-2 py-1 w-20" value={variable} onChange={(e) => setVariable(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="px-3 py-1 border rounded" onClick={() => run('math.solve', { equation: `${expression}=0`, variable })}>Solve</button>
          <button className="px-3 py-1 border rounded" onClick={() => run('math.derivative', { expression, variable })}>Derivative</button>
          <button className="px-3 py-1 border rounded" onClick={() => run('math.integral', { expression, variable })}>Integral</button>
          <button className="px-3 py-1 border rounded" onClick={() => run('math.evaluate', { expression })}>Evaluate</button>
        </div>
        {error ? <pre className="text-danger text-sm">{error}</pre> : null}
        {result ? <pre className="text-sm bg-raised p-2 rounded">{result}</pre> : null}
      </Panel>
    </div>
  );
}
