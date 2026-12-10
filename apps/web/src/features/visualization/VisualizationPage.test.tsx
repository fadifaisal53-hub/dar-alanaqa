import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/nexus-api', () => ({
  api: {
    listDocuments: vi.fn().mockResolvedValue([]),
    vizCircuit: vi.fn().mockResolvedValue({ data: { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ source: 'a', target: 'b' }] } }),
    vizFromDocument: vi.fn(),
    vizMathPlot: vi.fn(),
    vizCircuit2: vi.fn(),
  },
}));

import { VisualizationPage } from './VisualizationPage';

describe('VisualizationPage', () => {
  it('renders tabs', () => {
    render(<VisualizationPage />);
    expect(screen.getByText(/visualization studio/i)).toBeInTheDocument();
  });
});