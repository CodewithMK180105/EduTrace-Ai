'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  ChartNoAxesColumn,
  Layers,
  Target,
  Pencil,
  Check,
  BookOpen,
} from 'lucide-react';
import { Access } from '@/components/ui/Workspace';
import { Button, Loader } from '@/components/ui/Button';
import api from '@/lib/api';
import s from './learning.module.css';

const base = '/personal/learning';
const date = (value) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const percent = (n) => (n == null ? '—' : n + '%');

function Evidence({ item }) {
  const c = item.citation;
  const link =
    c && !item.classroomId
      ? '/personal/video/' +
        item.videoId +
        (c.pageNumber ? '?page=' + c.pageNumber : '?t=' + (c.startTime || 0))
      : item.report;
  return (
    <div className={s.links}>
      {link && (
        <Link className="text-link" href={link}>
          <BookOpen size={15} />
          {item.classroomId
            ? 'Original report'
            : c?.pageNumber
              ? 'Page ' + c.pageNumber
              : 'Review in context'}
        </Link>
      )}
      {c?.transcriptExcerpt && c.transcriptExcerpt !== item.back && (
        <details>
          <summary>Source excerpt</summary>
          <p>{c.transcriptExcerpt}</p>
        </details>
      )}
    </div>
  );
}

function Week({ report }) {
  const { current, previous, days } = report;
  const max = Math.max(1, ...days.map((d) => d.questions + d.reviews));
  const diff =
    current.average != null && previous.average != null ? current.average - previous.average : null;
  return (
    <section className={s.section}>
      <h2>Last seven days</h2>
      <div className={s.metrics}>
        {[
          ['Questions', current.questions],
          ['Card reviews', current.reviews],
          ['Average score', percent(current.average)],
        ].map(([label, n]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <p>
        {diff === null
          ? 'Scores are based on graded questions. Card ratings count toward your goal only.'
          : diff === 0
            ? 'Your average matches the previous seven days.'
            : Math.abs(diff) +
              ' percentage points ' +
              (diff > 0 ? 'above' : 'below') +
              ' the previous seven days.'}
      </p>
      <div className={s.chart} aria-label="Daily activity">
        {days.map((d) => {
          const total = d.questions + d.reviews;
          const weekday = new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, {
            weekday: 'short',
          });
          return (
            <div
              key={d.date}
              title={d.date + ' · ' + d.questions + ' questions, ' + d.reviews + ' reviews'}
            >
              <strong>{total}</strong>
              <div className={s.bar}>
                <span style={{ height: (100 * total) / max + '%' }} />
              </div>
              <small>{weekday}</small>
            </div>
          );
        })}
      </div>
      <p>Each bar counts questions and flashcard reviews for that day.</p>
    </section>
  );
}

function Learning() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('Plan');
  const [filter, setFilter] = useState('');
  const [revealed, setRevealed] = useState('');
  const [goal, setGoal] = useState(null);
  const [practice, setPractice] = useState(null);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++latest.current;
    try {
      const res = await api.get(base, {
        params: { zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      if (latest.current === seq) setData(res.data);
    } catch {
      if (latest.current === seq) setError('Unable to refresh progress. Try again.');
    }
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      latest.current++;
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  useEffect(() => {
    if (!data) return;
    const midnight = new Date();
    midnight.setHours(24, 0, 1, 0);
    const next = data.nextDue ? Date.parse(data.nextDue) : Infinity;
    const timer = setTimeout(refresh, Math.max(1000, Math.min(next + 500, +midnight) - Date.now()));
    return () => clearTimeout(timer);
  }, [data, refresh]);

  async function run(key, fn) {
    if (busy) return;
    setBusy(key);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(e.response?.data?.message || 'Could not complete that action. Please try again.');
      if ([404, 409].includes(e.response?.status)) {
        setPractice(null);
        await refresh();
      }
    } finally {
      setBusy('');
    }
  }
  function switchTab(name, topic = '') {
    setTab(name);
    setFilter(topic);
    setRevealed('');
    setNotice('');
    setError('');
  }
  function test(topic) {
    run(topic, async () => {
      const res = await api.post(base + '/practice', { topic });
      setPractice(res.data);
      setChoice('');
    });
  }
  const alert = error && (
    <div role="alert">
      {error}{' '}
      <Button
        variant="ghost"
        onClick={() => {
          setError('');
          refresh();
        }}
      >
        Refresh
      </Button>
    </div>
  );
  if (!data) return alert || <Loader label="Loading learning profile" />;
  const { topics, flashcards } = data;
  const cards = filter ? flashcards.filter((c) => c.topicId === filter) : flashcards;
  const card = cards[0];
  const active = topics.find((t) => t.id === practice?.topic);
  const open = card && revealed === card.id;
  const done = data.progress >= data.goal;
  function rate(recalled) {
    run('rate', async () => {
      const res = await api.post(base + '/review', { id: card.id, version: card.version, recalled });
      setRevealed('');
      setNotice('Next review · ' + date(res.data.due));
      await refresh();
    });
  }
  return (
    <div className={s.page}>
      <Link className="text-link" href="/dashboard">
        <ArrowLeft size={16} /> Dashboard
      </Link>
      <header className={s.header}>
        <h1 className="page-title">My learning</h1>
        <p>Practice the topics that need your attention.</p>
      </header>
      <section className={s.goal}>
        <div className="between">
          <strong>
            <Target size={19} /> {done ? 'Daily goal reached' : 'Daily goal'}
          </strong>
          {goal === null ? (
            <Button variant="ghost" onClick={() => setGoal(String(data.goal))}>
              <Pencil size={14} /> Edit goal
            </Button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run('goal', async () => {
                  await api.put(base + '/goal', { goal: Number(goal) });
                  setGoal(null);
                  await refresh();
                });
              }}
            >
              <input
                aria-label="Daily goal"
                type="number"
                required
                min="1"
                max="100"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
              <Button busy={busy === 'goal'}>Save</Button>
              <Button type="button" variant="ghost" onClick={() => setGoal(null)}>
                Cancel
              </Button>
            </form>
          )}
        </div>
        <progress
          aria-label="Daily progress"
          max={data.goal}
          value={Math.min(data.progress, data.goal)}
        />
        <p>
          {data.progress} of {data.goal} questions or card reviews today
        </p>
      </section>
      <div className={s.tabs}>
        {[
          ['Plan', Target],
          ['Cards', Layers],
          ['Weekly', ChartNoAxesColumn],
        ].map(([name, Icon]) => (
          <button
            key={name}
            disabled={!!busy}
            aria-pressed={tab === name}
            onClick={() => switchTab(name)}
          >
            <Icon size={17} />
            {name}
            {name === 'Cards' ? ' (' + flashcards.length + ')' : ''}
          </button>
        ))}
      </div>
      {alert}
      {notice && <p role="status">{notice}</p>}
      {tab === 'Weekly' ? (
        <Week report={data.report} />
      ) : !topics.length ? (
        <div className="empty">
          <BookOpen />
          <h2>Start with an assessment</h2>
          <p>Complete a quiz or viva to unlock your study plan.</p>
          <Link className="text-link" href="/personal">
            Open library →
          </Link>
        </div>
      ) : tab === 'Cards' ? (
        <section className={s.section}>
          <div className="between">
            <h2>Flashcards</h2>
            {filter && (
              <Button variant="ghost" onClick={() => switchTab('Cards')}>
                All due cards
              </Button>
            )}
          </div>
          {card ? (
            <article className={s.exercise} key={card.id}>
              <small>
                {topics.find((t) => t.id === card.topicId)?.name} · {cards.length} due
              </small>
              <h3>{card.front}</h3>
              {!!card.options?.length && (
                <ul className={s.options}>
                  {card.options.map((option, index) => (
                    <li key={index}>{option}</li>
                  ))}
                </ul>
              )}
              {!open ? (
                <Button onClick={() => setRevealed(card.id)}>Reveal answer</Button>
              ) : (
                <>
                  <p>{card.back}</p>
                  <Evidence item={card} />
                  <div className={s.links}>
                    <Button disabled={!!busy} variant="outline" onClick={() => rate(false)}>
                      Again · 10 min
                    </Button>
                    <Button busy={busy === 'rate'} onClick={() => rate(true)}>
                      <Check size={16} />
                      Got it
                    </Button>
                  </div>
                </>
              )}
            </article>
          ) : (
            <p>
              No cards due{filter ? ' for this topic' : ''}.
              {!filter && data.nextDue ? ' Next review ' + date(data.nextDue) + '.' : ''}
            </p>
          )}
        </section>
      ) : practice && active ? (
        <section className={s.section}>
          <div className="between">
            <h2>{active.name}</h2>
            <Button variant="ghost" disabled={!!busy} onClick={() => setPractice(null)}>
              Back to plan
            </Button>
          </div>
          <article className={s.exercise}>
            <small>Practice · {practice.difficulty} · No effect on grades or coins</small>
            <h3>{practice.question}</h3>
            {practice.options.map((o) => (
              <button
                className={s.answer}
                key={o.label}
                aria-pressed={choice === o.label}
                disabled={!!practice.result || !!busy}
                onClick={() => setChoice(o.label)}
              >
                {o.label}. {o.text}
              </button>
            ))}
            {practice.result ? (
              <>
                <strong role="status">
                  {practice.result.correct ? 'Correct' : 'Review this answer'} · {active.mastery}%
                  mastery
                </strong>
                <p>{practice.result.solution}</p>
                <p>{practice.result.explanation}</p>
                <Evidence item={practice.result} />
                <Button onClick={() => setPractice(null)}>
                  See updated plan <ArrowRight size={16} />
                </Button>
              </>
            ) : (
              <Button
                disabled={!choice}
                busy={busy === 'answer'}
                onClick={() =>
                  run('answer', async () => {
                    const res = await api.post(base + '/answer', { id: practice.id, answer: choice });
                    setPractice({ ...practice, result: res.data });
                    await refresh();
                  })
                }
              >
                Check answer
              </Button>
            )}
          </article>
        </section>
      ) : (
        <section className={s.section}>
          <h2>Today’s study plan</h2>
          <p>Lowest mastery first. Review the cards, then check your understanding.</p>
          {topics.map((t, i) => (
            <article key={t.id} className={s.topic}>
              <div className="between">
                <h3>
                  {i + 1}. {t.name}
                </h3>
                <strong>{t.mastery}% mastery</strong>
              </div>
              <small>
                {t.title} · Latest {t.latest}% · {t.sessions} {t.sessions === 1 ? 'session' : 'sessions'}
              </small>
              <p>{t.action}.</p>
              <div className={s.links}>
                {t.due > 0 && (
                  <Button variant="outline" disabled={!!busy} onClick={() => switchTab('Cards', t.id)}>
                    <Layers size={16} />
                    Review {t.due} {t.due === 1 ? 'card' : 'cards'}
                  </Button>
                )}
                {t.focus && (
                  <Button disabled={!!busy} busy={busy === t.id} onClick={() => test(t.id)}>
                    Practice · {t.difficulty}
                    <ArrowRight size={16} />
                  </Button>
                )}
                {!t.focus && !t.due && (
                  <Link className="text-link" href="/results">
                    Review past results
                  </Link>
                )}
              </div>
            </article>
          ))}
          <details>
            <summary>How mastery works</summary>
            <p>
              Each topic starts with your first score. Each later session contributes 40% to the updated
              estimate. Scores below 60% get easier practice and scores of 85% or more get harder
              questions. Card ratings only change review timing. Pending classroom marks are excluded.
              Expired vivas leave your profile.
            </p>
          </details>
        </section>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Access role="student">
      <Learning />
    </Access>
  );
}
