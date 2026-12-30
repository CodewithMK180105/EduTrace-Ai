'use client';
import Dropdown from '@/components/ui/Select';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, History, ListChecks, BookOpen, Pencil, Sparkles } from 'lucide-react';
import { Button, Loader } from '@/components/ui/Button';
import { useResource } from '@/components/ui/Workspace';
import api from '@/lib/api';
import s from './assistant.module.css';

export const base = '/personal/workflows';
export const names = {
  explain: 'Explain a concept',
  summarize: 'Summarize the material',
  assess: 'Take an assessment',
  evaluate: 'Check your score',
  revise: 'Review key concepts',
  recommend: 'Choose your next activity',
};
export const states = {
  ready: 'Ready',
  awaiting_submission: 'Assessment',
  awaiting_review: 'Instructor review',
  completed: 'Complete',
};
export const pending = new Set();
const examples = [
  'Summarize the key ideas',
  'Give me 5 hard questions, grade them and review my mistakes',
];
function useStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  async function start(body) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (!request.current || request.current.key !== JSON.stringify(body)) {
        request.current = { key: JSON.stringify(body), id: crypto.randomUUID() };
      }
      const { data } = await api.post(base, { ...body, requestId: request.current.id });
      open(data.workflow.id);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not save this plan. Try again.');
      setBusy(false);
    }
  }
  function open(id) {
    pending.add(id);
    router.push('/doubt-solver/' + encodeURIComponent(id));
  }
  return { busy, error, start, open };
}

export function ReviewPlan({ workflow, quizId, attemptId }) {
  const { busy, error, start, open } = useStart();
  return (
    <div className={s.review}>
      <Button
        busy={busy}
        variant="outline"
        onClick={() =>
          workflow
            ? open(workflow)
            : start({
                quizId,
                attemptId,
                goal: 'Review my answers and suggest what to study next.',
                steps: ['evaluate', 'revise', 'recommend'],
              })
        }
      >
        <BookOpen size={17} />
        {workflow ? 'Continue study plan' : 'Review with AI'}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function Composer({ videoId, selection }) {
  const [goal, setGoal] = useState('');
  const [plan, setPlan] = useState(null);
  const [kind, setKind] = useState('numMCQs');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const { start, error, busy } = useStart();
  async function preview(e) {
    e.preventDefault();
    if (!goal.trim() || loading) return;
    setLoading(true);
    setMessage('');
    try {
      const { data } = await api.post('/personal/agents/plan', { question: goal.trim() });
      const { steps, count, difficulty } = data.plan;
      if (!steps.length || steps.includes('clarify'))
        return setMessage(
          'Which concept should we cover? Add a topic and say whether you want an explanation, summary or quiz.',
        );
      if (
        !steps.includes('assess') &&
        steps.some((k) => ['evaluate', 'revise', 'recommend'].includes(k))
      )
        return setMessage(
          'To review a past assessment, open Results and choose Review with AI. For a new one, ask for a quiz first.',
        );
      const order = steps.filter((k) => k === 'explain' || k === 'summarize');
      if (steps.includes('assess'))
        order.push('assess', 'evaluate', ...steps.filter((k) => ['revise', 'recommend'].includes(k)));
      setPlan({
        steps: order,
        ...(order.includes('assess') ? { count: count ?? 5, difficulty: difficulty ?? 'medium' } : {}),
      });
    } catch (e) {
      setMessage(e.response?.data?.message || 'Could not prepare a plan. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  const limit = kind === 'numMCQs' ? 25 : 10;
  function approve() {
    const { steps, count, difficulty } = plan;
    const settings = count ? { [kind]: count, numMCQs: kind === 'numMCQs' ? count : 0, difficulty } : {};
    start({
      videoId,
      selection,
      goal: goal.trim(),
      steps,
      ...settings,
      ...(steps.includes('explain') ? { question: goal.trim() } : {}),
    });
  }
  if (plan)
    return (
      <section className={s.stack}>
        <p className={s.goal}>{goal}</p>
        <div className="between">
          <h2>Your study plan</h2>
          <Button variant="ghost" disabled={busy} onClick={() => setPlan(null)}>
            <Pencil size={15} />
            Edit goal
          </Button>
        </div>
        <ol className={s.plan}>
          {plan.steps.map((k, i) => (
            <li key={k}>
              <span>{i + 1}</span>
              <div>
                {names[k]}
                {k === 'assess' && (
                  <div className={s.fields}>
                    <label>
                      Question type
                      <Dropdown
                        label="Question type"
                        value={kind}
                        onChange={setKind}
                        options={[
                          ['numMCQs', 'Multiple choice'],
                          ['short', 'Short answer'],
                          ['long', 'Long answer'],
                          ['scenario', 'Scenario'],
                        ]}
                      />
                    </label>
                    <label>
                      Questions (1–{limit})
                      <input
                        type="number"
                        min={1}
                        max={limit}
                        value={plan.count}
                        onChange={(e) =>
                          setPlan({
                            ...plan,
                            count: e.target.value === '' ? '' : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label>
                      Difficulty
                      <Dropdown
                        label="Difficulty"
                        value={plan.difficulty}
                        onChange={(difficulty) => setPlan({ ...plan, difficulty })}
                        options={['easy', 'medium', 'hard']}
                      />
                    </label>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
        {error && <p role="alert">{error}</p>}
        <Button
          busy={busy}
          disabled={
            plan.count !== undefined &&
            (!Number.isInteger(plan.count) || plan.count < 1 || plan.count > limit)
          }
          onClick={approve}
        >
          Start plan <ArrowRight size={17} />
        </Button>
      </section>
    );
  return (
    <form className={s.stack} onSubmit={preview}>
      <label htmlFor="goal">What would you like to learn?</label>
      <textarea
        id="goal"
        value={goal}
        rows={4}
        maxLength={4000}
        disabled={loading}
        onChange={(e) => setGoal(e.target.value)}
        placeholder="Explain how a queue works, then quiz me…"
      />
      {message && (
        <p role="alert">
          {message}{' '}
          <Link className="text-link" href="/results">
            Results
          </Link>
        </p>
      )}
      <div className="between">
        <small>{goal.length} / 4000</small>
        <Button busy={loading} disabled={!goal.trim()}>
          <ListChecks size={17} />
          Preview plan
        </Button>
      </div>
      <div className={s.examples}>
        <small>Try a goal</small>
        {examples.map((text) => (
          <button disabled={loading} type="button" key={text} onClick={() => setGoal(text)}>
            <Sparkles size={15} />
            {text}
          </button>
        ))}
      </div>
    </form>
  );
}

function Recent() {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError('');
    api
      .get(base + (cursor ? '?before=' + cursor : ''), { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setItems((prev) => [...prev, ...(data.workflows || [])]);
        setMore(data.before);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load saved plans.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [cursor]);
  return (
    <aside className={s.recent}>
      <Link className="text-link" href="/learning">My learning · Flashcards and weekly progress →</Link>
      <h2>
        <History size={19} />
        Saved plans
      </h2>
      {items.map((w) => (
        <Link key={w.id} href={'/doubt-solver/' + w.id}>
          <small>
            {states[w.status]} · {new Date(w.updatedAt).toLocaleDateString()}
          </small>
          <strong>{w.goal || w.title || names[w.steps[0]]}</strong>
          {w.goal && <small>{w.title}</small>}
        </Link>
      ))}
      {busy ? (
        <Loader label="Loading plans" />
      ) : error ? (
        <p role="alert">{error}</p>
      ) : more ? (
        <Button variant="ghost" onClick={() => setCursor(more)}>
          Older plans
        </Button>
      ) : (
        !items.length && <p>Your plans will appear here when you start one.</p>
      )}
    </aside>
  );
}

export default function Assistant() {
  const { data, error } = useResource('/personal/history');
  const [chosen, setChosen] = useState('');
  const current = chosen || data?.videos?.[0]?._id;
  return (
    <div className={s.layout}>
      <section className={s.stack}>
        <h2>New study plan</h2>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <Loader />
        ) : !current ? (
          <p>
            Add a PDF or video to{' '}
            <Link href="/personal" className="text-link">
              your library
            </Link>{' '}
            to get started.
          </p>
        ) : (
          <>
            <label>
              Study material
              <Dropdown
                label="Study material"
                value={current}
                onChange={setChosen}
                options={data.videos.map((v) => [v._id, v.title])}
              />
            </label>
            <small>
              Using the full material.{' '}
              <Link className="text-link" href={'/personal/video/' + current}>
                Select a section in Library, then open Plan →
              </Link>
            </small>
            <Composer key={current} videoId={current} />
          </>
        )}
      </section>
      <Recent />
    </div>
  );
}
