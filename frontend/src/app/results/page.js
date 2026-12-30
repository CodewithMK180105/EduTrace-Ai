'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ClipboardList, Search, X } from 'lucide-react';
import { Access, useResource } from '@/components/ui/Workspace';
import { useAuth } from '@/context/AuthContext';
import Dropdown from '@/components/ui/Select';
import s from './results.module.css';

const scopes = ['All', 'Personal', 'Classes'];
const orders = [
  ['recent', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['high', 'Highest score'],
  ['low', 'Lowest score'],
];

function Placeholder({ ready }) {
  const [finished, setFinished] = useState(false);
  if (finished) return null;
  return (
    <div
      className={s.placeholder}
      data-ready={ready}
      aria-hidden={ready}
      onAnimationEnd={(e) => {
        if (ready && e.target === e.currentTarget) setFinished(true);
      }}
      role="status"
      aria-label="Loading results"
    >
      {[64, 49, 58, 42].map((width) => (
        <div className="list-row" key={width} aria-hidden="true">
          <div>
            <i style={{ width: width + '%' }} />
            <i />
          </div>
          <i />
        </div>
      ))}
    </div>
  );
}

function History() {
  const { user } = useAuth();
  const { data, error } = useResource('/quiz/history');
  const [scope, setScope] = useState('All');
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [order, setOrder] = useState('recent');
  const search = useRef(null);
  const attempts = (data?.attempts ?? []).filter(
    (row) =>
      (scope === 'All' || (scope === 'Classes' ? row.classroom : !row.classroom)) &&
      [row.title, row.classroom].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  attempts.sort((a, b) => {
    if (order === 'high') return b.totalScore - a.totalScore;
    if (order === 'low') return a.totalScore - b.totalScore;
    const delta = Date.parse(b.completedAt) - Date.parse(a.completedAt);
    return order === 'oldest' ? -delta : delta;
  });
  return (
    <div className="narrow">
      <div className="page-header">
        <div className="eyebrow">
          <ClipboardList size={18} /> Assessments
        </div>
        <div className="between">
          <h1 className="page-title">Past results</h1>
          {user?.role === 'student' && (
            <Link className="text-link" href="/learning">
              My learning <ArrowRight size={16} />
            </Link>
          )}
        </div>
        <p>Open a completed assessment to review feedback or download your report.</p>
      </div>
      <div className={s.toolbar}>
        <div
          className={s.tabs}
          role="group"
          aria-label="Assessment source"
          style={{ '--index': scopes.indexOf(scope) }}
        >
          {scopes.map((label) => (
            <button key={label} aria-pressed={scope === label} onClick={() => setScope(label)}>
              {label}
            </button>
          ))}
        </div>
        <div className={s.tools}>
          <div className={s.search} data-filled={!!query}>
            <Search size={17} aria-hidden="true" />
            <input
              ref={search}
              type="search"
              aria-label="Search results"
              placeholder={focused ? 'Search assessments or classes' : 'Search'}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.preventDefault();
                if (query) setQuery('');
                else e.currentTarget.blur();
              }}
            />
            {query && (
              <button
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  search.current.focus();
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
          <Dropdown label="Sort results" value={order} options={orders} onChange={setOrder} />
        </div>
      </div>
      <div className={s.stage} aria-busy={!data && !error}>
        {!error && <Placeholder ready={!!data} />}
        {error && <p role="alert">{error}</p>}
        {data && (
          <div className={s.loaded}>
            {!data.attempts.length ? (
              <div className="empty">
                <h3>No completed assessments yet</h3>
                <Link className="text-link" href="/personal">
                  Open library →
                </Link>
              </div>
            ) : (
              <div aria-live="polite">
                {!attempts.length && <p className="empty">No matching assessments.</p>}
                {attempts.map((row) => (
                  <Link
                    className="list-row"
                    key={row.attemptId}
                    href={'/results/' + row.quizId + '?attemptId=' + row.attemptId}
                  >
                    <div>
                      <strong>{row.title}</strong>
                      <small>
                        {[
                          row.classroom || 'Personal',
                          row.format,
                          row.difficulty,
                          row.questions ? row.questions + ' questions' : '',
                          row.completedAt &&
                            new Date(row.completedAt).toLocaleString(undefined, {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                      {row.provisional && (
                        <span className="badge badge-warning">Awaiting instructor review</span>
                      )}
                    </div>
                    <strong>{row.totalScore}%</strong>
                    <ArrowRight size={18} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Results() {
  return (
    <Access>
      <History />
    </Access>
  );
}
