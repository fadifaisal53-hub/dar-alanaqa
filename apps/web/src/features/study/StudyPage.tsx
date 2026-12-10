import { useEffect, useState } from 'react';
import { PageHeader, Panel, Button, EmptyState } from '@/components/ui';
import { api } from '@/lib/nexus-api';
import type { Document } from '@nexus/contracts';

export function StudyPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [flashcards, setFlashcards] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [due, setDue] = useState<any[]>([]);

  useEffect(() => {
    api.listDocuments().then(setDocuments).catch(() => {});
    api.studyStats().then(setStats).catch(() => {});
  }, []);

  const selectedDoc = documents.find((d) => d.id === selected);

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    setLoading(true);
    try {
      const out = await fn();
      setResult(JSON.stringify(out, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setLoading(false);
    }
  };

  const refreshFlashcards = async () => {
    if (!selected) return;
    const r = await api.studyFlashcards(selected);
    setFlashcards(r.flashcards as any[]);
    const d = await api.dueFlashcards(selected);
    setDue(d.flashcards as any[]);
  };

  const refreshQuestions = async () => {
    if (!selected) return;
    const r = await api.studyQuestions(selected);
    setQuestions(r.questions as any[]);
  };

  useEffect(() => {
    if (selected) {
      refreshFlashcards();
      refreshQuestions();
    }
  }, [selected]);

  return (
    <div>
      <PageHeader title="Study Workspace" description="Document intelligence and study material generation." />
      {error ? <div className="text-danger text-sm pb-3">{error}</div> : null}

      <Panel className="p-4 space-y-3 mb-4">
        <div className="flex flex-wrap gap-2 items-center">
          <select
            className="border border-line rounded px-2 py-1"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Select a document</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <span className="text-xs text-ink-faint">
            {stats ? `Docs: ${stats.documents} · Cards: ${stats.flashcards} · Due: ${stats.flashcards_due} · Q: ${stats.questions} · Exams: ${stats.exams}` : ''}
          </span>
        </div>
      </Panel>

      {selected ? (
        <>
          <Panel className="p-4 space-y-3 mb-4">
            <h3 className="font-medium">Document Intelligence</h3>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => run(() => api.analyzeDocument(selected))} disabled={loading}>Analyze</Button>
              <Button onClick={() => run(() => api.summarizeDocument(selected, 'short'))} disabled={loading}>Summary (short)</Button>
              <Button onClick={() => run(() => api.summarizeDocument(selected, 'detailed'))} disabled={loading}>Summary (detailed)</Button>
              <Button onClick={() => run(() => api.summarizeDocument(selected, 'exam'))} disabled={loading}>Summary (exam)</Button>
              <Button onClick={() => run(() => api.conceptsDocument(selected))} disabled={loading}>Concepts</Button>
              <Button onClick={() => run(() => api.generateGlossary(selected))} disabled={loading}>Glossary</Button>
              <Button onClick={() => run(() => api.generatePlan(selected))} disabled={loading}>Study Plan</Button>
              <Button onClick={() => run(() => api.generateMindmap(selected))} disabled={loading}>Mind Map</Button>
            </div>
          </Panel>

          <Panel className="p-4 space-y-3 mb-4">
            <h3 className="font-medium">Comparison & QA</h3>
            <div className="flex flex-wrap gap-2 items-center">
              <Button onClick={() => {
                const ids = documents.map((d) => d.id).slice(0, 2);
                run(() => api.compareDocuments(ids));
              }} disabled={loading || documents.length < 2}>Compare first 2 docs</Button>
            </div>
            <QABox documentId={selected} />
          </Panel>

          <Panel className="p-4 space-y-3 mb-4">
            <h3 className="font-medium">Study Generation</h3>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => run(async () => { const r = await api.generateFlashcards(selected, 8); await refreshFlashcards(); return r; })} disabled={loading}>Generate Flashcards</Button>
              <Button onClick={() => run(async () => { const r = await api.generateQuestions(selected, 'mcq', 5); await refreshQuestions(); return r; })} disabled={loading}>Generate Questions</Button>
              <Button onClick={() => run(() => api.generateExam(selected, 5))} disabled={loading}>Generate Exam</Button>
              <Button onClick={() => run(() => api.generateSummary(selected, 'short'))} disabled={loading}>Summary Artifact</Button>
            </div>
          </Panel>

          <Panel className="p-4 space-y-3 mb-4">
            <h3 className="font-medium">Flashcards ({flashcards.length}) · Due ({due.length})</h3>
            <div className="space-y-2 max-h-64 overflow-auto">
              {flashcards.map((fc: any) => (
                <div key={fc.id} className="border border-line rounded p-2 text-sm">
                  <div className="font-medium">{fc.front}</div>
                  <div className="text-ink-soft">{fc.back}</div>
                  <div className="flex gap-2 mt-1">
                    {[1,2,3,4,5].map((c) => (
                      <button key={c} className="px-2 py-0.5 border rounded text-xs" onClick={() => run(async () => { await api.reviewFlashcard(fc.id, c); await refreshFlashcards(); return { reviewed: fc.id, confidence: c }; })}>
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {flashcards.length === 0 ? <EmptyState title="No flashcards" body="Generate flashcards from the document." /> : null}
            </div>
          </Panel>

          <Panel className="p-4 space-y-3 mb-4">
            <h3 className="font-medium">Questions ({questions.length})</h3>
            <div className="space-y-2 max-h-64 overflow-auto">
              {questions.map((q: any) => (
                <div key={q.id} className="border border-line rounded p-2 text-sm">
                  <div className="font-medium">{q.question_text}</div>
                  <div className="text-ink-faint text-xs">{q.question_type} · {q.difficulty}</div>
                  {q.options ? <div className="text-xs">{JSON.parse(q.options).join(' | ')}</div> : null}
                  <div className="text-xs text-ok">Answer: {q.correct_answer}</div>
                </div>
              ))}
              {questions.length === 0 ? <EmptyState title="No questions" body="Generate questions from the document." /> : null}
            </div>
          </Panel>

          <Panel className="p-4">
            <h3 className="font-medium mb-2">Result</h3>
            <pre className="text-xs bg-raised p-2 rounded overflow-auto max-h-96 whitespace-pre-wrap">{loading ? 'Loading…' : result}</pre>
          </Panel>
        </>
      ) : (
        <EmptyState title="Select a document" body="Choose an indexed document to start." />
      )}
    </div>
  );
}

function QABox({ documentId }: { documentId: string }) {
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <input className="border border-line rounded px-2 py-1 w-full" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ask a question..." />
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api.qaDocuments(query, [documentId], 5);
            setAnswer(r);
          } catch (e) {
            setAnswer({ error: e instanceof Error ? e.message : 'failed' });
          } finally {
            setBusy(false);
          }
        }}
      >
        Ask
      </Button>
      {answer ? <pre className="text-xs bg-raised p-2 rounded overflow-auto max-h-64 whitespace-pre-wrap">{JSON.stringify(answer, null, 2)}</pre> : null}
    </div>
  );
}