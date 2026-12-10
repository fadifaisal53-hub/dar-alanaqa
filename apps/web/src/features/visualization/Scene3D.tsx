import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Panel, Button } from '@/components/ui';

class ErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { hasError: boolean }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function Scene3D() {
  const [radius, setRadius] = useState(1);
  const [webgl, setWebgl] = useState<boolean>(() => {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch {
      return false;
    }
  });
  const [contextLost, setContextLost] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, []);

  if (!webgl) {
    return (
      <Panel className="p-4 space-y-3">
        <p className="text-sm">WebGL is not available in this browser. 3D view is disabled.</p>
        <Button onClick={() => setWebgl(true)}>Retry detection</Button>
      </Panel>
    );
  }

  return (
    <Panel className="p-4 space-y-3">
      <div className="flex items-center gap-2">
        <label>Radius</label>
        <input type="range" min={0.2} max={2} step={0.1} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
        <span>{radius.toFixed(1)}</span>
      </div>
      {contextLost ? <p className="text-sm text-warning">WebGL context lost. Attempting recovery…</p> : null}
      <div style={{ height: 400 }}>
        <ErrorBoundary fallback={<p className="text-sm text-danger">3D rendering failed.</p>}>
          <Canvas camera={{ position: [3, 3, 3] }} gl={{ preserveDrawingBuffer: true }} onCreated={({ gl }) => {
            const canvas = gl.domElement;
            canvasRef.current = canvas;
          }}>
            <ambientLight intensity={0.6} />
            <directionalLight position={[5, 5, 5]} />
            <mesh>
              <sphereGeometry args={[radius, 32, 32]} />
              <meshStandardMaterial color="#4f46e5" />
            </mesh>
            <OrbitControls />
            <gridHelper args={[10, 10]} />
            <axesHelper args={[3]} />
          </Canvas>
        </ErrorBoundary>
      </div>
      <Button onClick={() => setWebgl(false)}>Disable 3D</Button>
    </Panel>
  );
}