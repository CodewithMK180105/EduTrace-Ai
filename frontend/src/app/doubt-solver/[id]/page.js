'use client';
import { useState, useRef, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, BookOpen, Clock, RefreshCw } from 'lucide-react';
import { Access } from '@/components/ui/Workspace';
import { Button, Loader } from '@/components/ui/Button';
import api from '@/lib/api';
import { base, names, states, pending } from '../Assistant';
import s from '../assistant.module.css';

function Source({ flow, refData: c }) {
  if (!c) return null;
  const seconds =
    c.startTime ??
    c.timestampRange
      ?.split('-')[0]
      .trim()
      .split(':')
      .reduce((n, v) => n * 60 + Number(v), 0);
  const label = c.pageNumber
    ? 'Page ' + c.pageNumber
    : (c.timestampRange ??
      (Number.isFinite(seconds)
        ? Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
        : ''));
  const href =
    '/personal/video/' + flow.videoId + (c.pageNumber ? '?page=' + c.pageNumber : '?t=' + seconds);
  return (
    <div className={s.source}>
      {label &&
        (flow.classroomId ? (
          <strong>{label}</strong>
        ) : (
          <Link className="text-link" href={href}>
            {c.pageNumber ? <BookOpen size={15} /> : <Clock size={15} />} {label}
          </Link>
        ))}
      {c.evidence && (
        <details>
          <summary>Source excerpt</summary>
          <p>{c.evidence}</p>
        </details>
      )}
    </div>
  );
}

function Output({ flow, step }) {
  const out = flow.outputs?.[step];
  if (!out) return null;
  if (step === 'assess')
    return flow.status === 'awaiting_submission' || (!flow.attemptId && flow.status === 'completed') ? (
      <Button asChild>
        <Link href={'/personal/quiz/' + flow.quizId + '?workflow=' + flow.id}>
          {flow.attemptId ? 'Resume assessment' : 'Open assessment'}
          <ArrowRight size={16} />
        </Link>
      </Button>
    ) : (
      <p>Assessment created</p>
    );
  if (step === 'evaluate')
    return (
      <p>
        <strong>{out.totalScore}%</strong> ·{' '}
        <Link
          className="text-link"
          href={'/results/' + flow.quizId + '?attemptId=' + flow.attemptId + '&workflow=' + flow.id}
        >
          View full results
        </Link>
      </p>
    );
  if (step === 'revise')
    return out.cards.map((card) => (
      <article key={card.questionId}>
        <h3>{card.topic}</h3>
        <p>{card.explanation}</p>
        <p>
          <strong>Try this</strong> · {card.practice}
        </p>
        <Source flow={flow} refData={card.citation} />
      </article>
    ));
  if (step === 'recommend')
    return (
      <article>
        <h3>{out.activity.topic}</h3>
        <p>{out.activity.reason}</p>
        <strong>{out.activity.instruction}</strong>
        <Source flow={flow} refData={out.activity.citation} />
      </article>
    );
  return (
    <>
      <p>{out.text}</p>
      {!out.keyTopics?.length && <Source flow={flow} refData={out.citation} />}
      {out.keyTopics?.map((topic, i) => (
        <article key={i}>
          <h3>{topic.topic}</h3>
          <p>{topic.description}</p>
          <ul>
            {topic.points?.map((v, j) => (
              <li key={j}>{v}</li>
            ))}
          </ul>
          <Source flow={flow} refData={topic.citation} />
        </article>
      ))}
      {!!out.keyTerms?.length && (
        <details>
          <summary>Key terms</summary>
          {out.keyTerms.map((t, i) => (
            <p key={i}>
              <strong>{t.term}</strong> · {t.definition}
            </p>
          ))}
        </details>
      )}
      {!!out.takeaways?.length && (
        <>
          <h3>Takeaways</h3>
          <ul>
            {out.takeaways.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Thread({ id }) {
  const [flow, setFlow] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const path = base + '/' + encodeURIComponent(id);
  async function resume() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      setFlow((await api.post(path + '/resume', {})).data.workflow);
    } catch (e) {
      try {
        setFlow((await api.get(path)).data.workflow);
      } catch {
        setFlow(null);
      }
      setError(
        e.response?.data?.message || 'Could not continue. Your last saved step is available for retry.',
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    let active = true;
    api
      .get(path)
      .then(({ data }) => {
        if (!active) return;
        setFlow(data.workflow);
        if (pending.delete(id)) resume();
        else setBusy(false);
      })
      .catch((e) => {
        if (active) {
          setError(e.response?.data?.message || 'Unable to load this plan.');
          setBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [path, id]);
  const done = flow ? flow.steps.length - flow.remaining.length : 0;
  return (
    <section className={s.thread}>
      <div className="between">
        <Link href="/doubt-solver" className="text-link">
          <ArrowLeft size={16} /> Study plans
        </Link>
        {flow && <small>{busy ? 'Working…' : states[flow.status]}</small>}
      </div>
      {!flow && busy && <Loader label="Opening plan" />}
      {flow && (
        <>
          <h1>{flow.title || 'Study plan'}</h1>
          {flow.goal && <p className={s.goal}>{flow.goal}</p>}
          <div className="between">
            <strong>Study progress</strong>
            <small>
              {done} of {flow.steps.length} complete
            </small>
          </div>
          <progress max={flow.steps.length} value={done} aria-label="Study progress" />
          <ol className={s.plan}>
            {flow.steps.map((k, i) => (
              <li key={k} aria-current={i === done ? 'step' : undefined} data-future={i > done}>
                <span>{i < done ? <Check size={17} /> : i + 1}</span>
                <div>
                  <h2>{names[k]}</h2>
                  <Output step={k} flow={flow} />
                  {i === done &&
                    (busy ? (
                      <span role="status"><span className="agent-orbit" /> Working on your plan</span>
                    ) : flow.status === 'awaiting_review' ? (
                      <p>Your instructor is reviewing your answers. Check again after the review.</p>
                    ) : flow.status === 'awaiting_submission' ? (
                      <p>Submit your answers to continue.</p>
                    ) : null)}
                </div>
              </li>
            ))}
          </ol>
          {flow.status === 'awaiting_submission' && !flow.steps.includes('assess') && (
            <Link className="text-link" href={'/personal/quiz/' + flow.quizId + '?workflow=' + id}>
              Open assessment →
            </Link>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {flow && flow.status !== 'completed' && (
        <Button busy={busy} onClick={resume}>
          <RefreshCw size={16} />
          {error
            ? 'Retry'
            : flow.status === 'awaiting_review'
              ? 'Check review'
              : flow.status === 'awaiting_submission'
                ? 'Check submission'
                : 'Resume plan'}
        </Button>
      )}
      {flow?.status === 'completed' && (
        <Link className="text-link" href="/doubt-solver">
          Start another plan →
        </Link>
      )}
    </section>
  );
}

export default function Page() {
  const { id } = useParams();
  return (
    <Access role="student">
      <Thread key={id} id={id} />
    </Access>
  );
}
