import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PageHeader, Panel, Button, EmptyState } from '@/components/ui';

const Scene3D = lazy(() => import('./Scene3D').then((m) => ({ default: m.Scene3D })));

import { api } from '@/lib/nexus-api';
import type { Document } from '@nexus/contracts';

export function VisualizationPage() {
  const [tab, setTab] = useState<'gallery' | 'graph' | '3d' | 'math' | 'eng' | 'doc'>('graph');
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<string>('');
  const [graph, setGraph] = useState<any>(null);
  const [layout, setLayout] = useState<'circular' | 'hierarchical' | 'radial' | 'force' | 'dag'>('circular');
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.listDocuments().then(setDocuments).catch(() => {});
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    setLoading(true);
    try {
      const out: any = await fn();
      setGraph(out?.data ?? out);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <PageHeader title="Visualization Studio" description="2D/3D scientific and engineering visualization." />
      {error ? <div className="text-danger text-sm pb-3">{error}</div> : null}
      <div className="flex flex-wrap gap-2 mb-4">
        {(['gallery', 'graph', '3d', 'math', 'eng', 'doc'] as const).map((t) => (
          <button key={t} className={`px-3 py-1 border rounded ${tab === t ? 'bg-accent text-on-accent' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'graph' && (
        <Panel className="p-4">
          <div className="flex gap-2 mb-3 flex-wrap">
            <Button onClick={() => run(() => api.vizCircuit(12, 4))} disabled={loading}>Sample circuit graph</Button>
            <button className="px-3 py-1 border rounded" onClick={() => {
              const svg = document.querySelector('svg');
              if (!svg) return;
              const serializer = new XMLSerializer();
              const source = serializer.serializeToString(svg);
              const img = new Image();
              const svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
              const url = URL.createObjectURL(svgBlob);
              img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = svg.clientWidth || 400;
                canvas.height = svg.clientHeight || 400;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.fillStyle = '#ffffff';
                  ctx.fillRect(0, 0, canvas.width, canvas.height);
                  ctx.drawImage(img, 0, 0);
                  const a = document.createElement('a');
                  a.download = 'visualization.png';
                  a.href = canvas.toDataURL('image/png');
                  a.click();
                }
                URL.revokeObjectURL(url);
              };
              img.src = url;
            }}>Export PNG</button>
            <select className="border border-line rounded px-2 py-1" value={layout} onChange={(e) => setLayout(e.target.value as any)}>
              <option value="circular">Circular</option>
              <option value="hierarchical">Hierarchical</option>
              <option value="radial">Radial</option>
              <option value="force">Force</option>
              <option value="dag">DAG</option>
            </select>
          </div>
          {graph ? <GraphView data={graph} layout={layout} /> : <EmptyState title="No graph" body="Generate a graph." />}
        </Panel>
      )}

      {tab === '3d' && (
        <Suspense fallback={<div className="p-4">Loading 3D…</div>}>
          <Scene3D />
        </Suspense>
      )}

      {tab === 'math' && <MathPlot />}

      {tab === 'eng' && <EngineeringView />}

      {tab === 'doc' && (
        <Panel className="p-4 space-y-3">
          <select className="border border-line rounded px-2 py-1" value={selectedDoc} onChange={(e) => setSelectedDoc(e.target.value)}>
            <option value="">Select document</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>{d.title}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!selectedDoc || loading} onClick={() => run(() => api.vizFromDocument(selectedDoc, 'concept_map'))}>Concept Map</Button>
            <Button disabled={!selectedDoc || loading} onClick={() => run(() => api.vizFromDocument(selectedDoc, 'knowledge_graph'))}>Knowledge Graph</Button>
          </div>
          {graph ? <GraphView data={graph} layout={layout} /> : null}
        </Panel>
      )}

      {tab === 'gallery' && (
        <Panel className="p-4">
          <Gallery />
        </Panel>
      )}
    </div>
  );
}

function GraphView({ data, layout = 'circular' }: { data: any; layout?: 'circular' | 'hierarchical' | 'radial' | 'force' | 'dag' }) {
  const [scale, setScale] = useState(1);
  const [cycleError, setCycleError] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragging = useRef(false);
  const last = useRef({ x: 0, y: 0 });
  const nodes = data?.nodes ?? [];
  const edges = data?.edges ?? [];
  const n = nodes.length || 1;
  const pos: Record<string, { x: number; y: number }> = {};
  if (layout === 'force') {
    // deterministic initial circular positions
    nodes.forEach((node: any, i: number) => {
      const angle = (2 * Math.PI * i) / n;
      pos[node.id] = { x: 200 + 100 * Math.cos(angle), y: 200 + 100 * Math.sin(angle) };
    });
    // bounded force-directed iterations
    const ids = nodes.map((nd: any) => nd.id);
    for (let iter = 0; iter < 40; iter++) {
      const forces: Record<string, { x: number; y: number }> = {};
      for (const id of ids) forces[id] = { x: 0, y: 0 };
      // repulsion
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = pos[ids[i]], b = pos[ids[j]];
          const dx = b.x - a.x, dy = b.y - a.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const rep = 800 / (dist * dist);
          forces[ids[i]].x -= (dx / dist) * rep;
          forces[ids[i]].y -= (dy / dist) * rep;
          forces[ids[j]].x += (dx / dist) * rep;
          forces[ids[j]].y += (dy / dist) * rep;
        }
      }
      // attraction along edges
      for (const e of edges) {
        const a = pos[e.source], b = pos[e.target];
        if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const att = (dist - 80) * 0.05;
        forces[e.source].x += (dx / dist) * att;
        forces[e.source].y += (dy / dist) * att;
        forces[e.target].x -= (dx / dist) * att;
        forces[e.target].y -= (dy / dist) * att;
      }
      // apply
      for (const id of ids) {
        pos[id].x += forces[id].x * 0.1;
        pos[id].y += forces[id].y * 0.1;
      }
    }
  } else if (layout === 'dag') {
    const ids = nodes.map((nd: any) => nd.id);
    // cycle detection
    const adj: Record<string, string[]> = {};
    for (const n of nodes) adj[n.id] = [];
    for (const e of edges) {
      if (adj[e.source]) adj[e.source].push(e.target);
    }
    const color: Record<string, number> = {}; // 0 unvisited,1 visiting,2 done
    let hasCycle = false;
    const dfs = (u: string) => {
      color[u] = 1;
      for (const v of adj[u] || []) {
        if (!color[v]) { if (dfs(v)) return true; }
        else if (color[v] === 1) { hasCycle = true; return true; }
      }
      color[u] = 2;
      return false;
    };
    for (const n of nodes) {
      if (!color[n.id]) { if (dfs(n.id)) break; }
    }
    if (hasCycle) {
      setCycleError(true);
      // fallback hierarchical
      // (reuse simple levels)
      nodes.forEach((node: any, i: number) => {
        pos[node.id] = { x: 200, y: 60 + i * 40 };
      });
    } else {
      setCycleError(false);
      // topological levels
      const levels: Record<string, number> = {};
      const indeg: Record<string, number> = {};
      for (const n of nodes) { indeg[n.id] = 0; levels[n.id] = 0; }
      for (const e of edges) { if (indeg[e.target] !== undefined) indeg[e.target]++; }
      const queue: string[] = nodes.filter((n: any) => indeg[n.id] === 0).map((n: any) => n.id);
      const topo: string[] = [];
      const indegCopy = { ...indeg };
      while (queue.length) {
        const u = queue.shift()!;
        topo.push(u);
        for (const v of adj[u] || []) {
          indegCopy[v]--;
          if (indegCopy[v] === 0) queue.push(v);
          levels[v] = Math.max(levels[v], levels[u] + 1);
        }
      }
      const byLevel: Record<number, string[]> = {};
      for (const id of ids) {
        const lvl = levels[id] ?? 0;
        byLevel[lvl] = byLevel[lvl] || [];
        byLevel[lvl].push(id);
      }
      const maxLevel = Math.max(...Object.keys(byLevel).map(Number), 0);
      for (let lvl = 0; lvl <= maxLevel; lvl++) {
        const idsL = byLevel[lvl] || [];
        idsL.forEach((id, i) => {
          pos[id] = { x: 80 + lvl * 120, y: 60 + i * 60 };
        });
      }
    }
  } else if (layout === 'hierarchical') {
    // simple level by edge depth from first node
    const levels: Record<string, number> = {};
    const root = nodes[0]?.id;
    const queue: string[] = root ? [root] : [];
    levels[root] = 0;
    const adj: Record<string, string[]> = {};
    for (const e of edges) {
      adj[e.source] = adj[e.source] || [];
      adj[e.source].push(e.target);
    }
    while (queue.length) {
      const cur = queue.shift()!;
      for (const t of adj[cur] || []) {
        if (levels[t] === undefined) {
          levels[t] = levels[cur] + 1;
          queue.push(t);
        }
      }
    }
    const byLevel: Record<number, string[]> = {};
    for (const node of nodes) {
      const lvl = levels[node.id] ?? 0;
      byLevel[lvl] = byLevel[lvl] || [];
      byLevel[lvl].push(node.id);
    }
    const maxLevel = Math.max(...Object.keys(byLevel).map(Number), 0);
    for (let lvl = 0; lvl <= maxLevel; lvl++) {
      const ids = byLevel[lvl] || [];
      ids.forEach((id, i) => {
        pos[id] = { x: 80 + lvl * 120, y: 60 + i * 60 };
      });
    }
  } else if (layout === 'radial') {
    nodes.forEach((node: any, i: number) => {
      const angle = (2 * Math.PI * i) / n;
      const r = 60 + (i % 3) * 40;
      pos[node.id] = { x: 200 + r * Math.cos(angle), y: 200 + r * Math.sin(angle) };
    });
  } else {
    nodes.forEach((node: any, i: number) => {
      const angle = (2 * Math.PI * i) / n;
      pos[node.id] = { x: 200 + 120 * Math.cos(angle), y: 200 + 120 * Math.sin(angle) };
    });
  }
  return (
    <div className="overflow-hidden border border-line rounded" style={{ height: 400 }}>
      <svg
        width="100%"
        height="400"
        onWheel={(e) => { e.preventDefault(); setScale((s) => Math.max(0.3, Math.min(3, s - e.deltaY * 0.001))); }}
        onMouseDown={(e) => { dragging.current = true; last.current = { x: e.clientX, y: e.clientY }; }}
        onMouseMove={(e) => {
          if (!dragging.current) return;
          setOffset((o) => ({ x: o.x + (e.clientX - last.current.x), y: o.y + (e.clientY - last.current.y) }));
          last.current = { x: e.clientX, y: e.clientY };
        }}
        onMouseUp={() => { dragging.current = false; }}
        style={{ cursor: 'grab' }}
      >
        <g transform={`translate(${offset.x},${offset.y}) scale(${scale})`}>
          {edges.map((e: any, i: number) => {
            const s = pos[e.source]; const t = pos[e.target];
            if (!s || !t) return null;
            return <line key={i} x1={s.x} y1={s.y} x2={t.x} y2={t.y} stroke="#888" strokeWidth={1} />;
          })}
          {nodes.map((node: any) => {
            const p = pos[node.id];
            return (
              <g key={node.id} transform={`translate(${p.x},${p.y})`}>
                <circle r={18} fill="#4f46e5" />
                <text textAnchor="middle" y={4} fill="white" fontSize={9}>{String(node.label).slice(0, 12)}</text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

function MathPlot() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [expr, setExpr] = useState('sin(x)');
  const [result, setResult] = useState<any>(null);
  const draw = (samples: { x: number; y: number | null }[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width; const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#4f46e5';
    ctx.beginPath();
    let first = true;
    for (const s of samples) {
      if (s.y === null || !isFinite(s.y as number)) { first = true; continue; }
      const x = ((s.x + 5) / 10) * w;
      const y = h - (((s.y as number) + 5) / 10) * h;
      if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  return (
    <Panel className="p-4 space-y-3">
      <div className="flex gap-2">
        <input className="border border-line rounded px-2 py-1 flex-1" value={expr} onChange={(e) => setExpr(e.target.value)} />
        <Button onClick={async () => {
          try {
            const r: any = await api.vizMathPlot(expr);
            setResult(r);
            draw(r.data.samples);
          } catch (e) {
            setResult({ error: e instanceof Error ? e.message : 'failed' });
          }
        }}>Plot</Button>
      </div>
      <canvas ref={canvasRef} width={400} height={300} className="border border-line rounded" />
      {result?.error ? <div className="text-danger text-sm">{result.error}</div> : null}
    </Panel>
  );
}

function EngineeringView() {
  const [voltage, setVoltage] = useState(12);
  const [resistance, setResistance] = useState(4);
  const [data, setData] = useState<any>(null);
  return (
    <Panel className="p-4 space-y-3">
      <div className="flex gap-2">
        <input className="border border-line rounded px-2 py-1" value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} />
        <input className="border border-line rounded px-2 py-1" value={resistance} onChange={(e) => setResistance(Number(e.target.value))} />
        <Button onClick={async () => {
          try { setData(await api.vizCircuit(voltage, resistance)); } catch (e) { setData({ error: e instanceof Error ? e.message : 'failed' }); }
        }}>Generate</Button>
      </div>
      {data?.data ? (
        <svg width="400" height="120" className="border border-line rounded">
          <text x="10" y="20" fontSize="12">V={data.data.voltage}V I={data.data.current.toFixed(3)}A R={data.data.resistance}Ω P={data.data.power.toFixed(3)}W</text>
        </svg>
      ) : null}
      {data?.error ? <div className="text-danger text-sm">{data.error}</div> : null}
    </Panel>
  );
}

function Gallery() {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    api.listVisualizations().then(setItems).catch(() => {});
  }, []);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {items.map((v: any) => (
        <div key={v.id} className="border border-line rounded p-3">
          <div className="font-medium">{v.title}</div>
          <div className="text-xs text-ink-faint">{v.viz_type}</div>
        </div>
      ))}
      {items.length === 0 ? <EmptyState title="No saved visualizations" body="Generate and save visualizations." /> : null}
    </div>
  );
}