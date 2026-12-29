'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ClipboardList } from 'lucide-react';
import { Access, useResource } from '@/components/ui/Workspace';
import { Loader } from '@/components/ui/Button';

function History() {
  const { data, error } = useResource('/quiz/history');
  const [scope, setScope] = useState('All');
  const [query, setQuery] = useState('');
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <Loader label="Loading results" />;
  const attempts = data.attempts.filter((row) =>
    (scope === 'All' || (scope === 'Classes' ? row.classroom : !row.classroom)) &&
    [row.title, row.classroom].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <div className="narrow">
      <div className="page-header">
        <div className="eyebrow"><ClipboardList size={18} /> Assessments</div>
        <h1 className="page-title">Past results</h1>
        <p>Open a completed assessment to review feedback or download your report.</p>
      </div>
      {!data.attempts.length ? (
        <div className="empty">
          <h3>No completed assessments yet</h3>
          <Link className="text-link" href="/personal">Open library →</Link>
        </div>
      ) : (
        <>
          <div className="between">
            <div className="segmented">
              {['All', 'Personal', 'Classes'].map((label) => (
                <button key={label} aria-pressed={scope === label} onClick={() => setScope(label)}>
                  {label}
                </button>
              ))}
            </div>
            <input type="search" style={{maxWidth: 320}} aria-label="Search results"
              placeholder="Search assessments or classes" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {!attempts.length && <p className="empty">No matching assessments.</p>}
          {attempts.map((row) => (
            <Link className="list-row" key={row.attemptId}
              href={'/results/' + row.quizId + '?attemptId=' + row.attemptId}>
              <div>
                <strong>{row.title}</strong>
                <small>{[row.classroom || 'Personal', row.format, row.difficulty,
                  row.questions ? row.questions + ' questions' : '',
                  row.completedAt && new Date(row.completedAt).toLocaleString(undefined, {
                    dateStyle: 'medium', timeStyle: 'short'
                  })].filter(Boolean).join(' · ')}</small>
                {row.provisional && <span className="badge badge-warning">Awaiting instructor review</span>}
              </div>
              <strong>{row.totalScore}%</strong>
              <ArrowRight size={18} />
            </Link>
          ))}
        </>
      )}
    </div>
  );
}

export default function Results() {
  return <Access><History /></Access>;
}
