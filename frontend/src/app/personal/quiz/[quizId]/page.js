'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Check, LoaderCircle } from 'lucide-react';
import { useInterface } from '@/components/ui/Interface';
import { Loader, Button } from '@/components/ui/Button';
import api from '@/lib/api';
import s from '../../study.module.css';

function report(quizId, attemptId) {
  const plan = new URLSearchParams(window.location.search).get('workflow');
  return (
    '/results/' +
    quizId +
    '?attemptId=' +
    attemptId +
    (plan ? '&workflow=' + encodeURIComponent(plan) : '')
  );
}

function payload(attempt, answers) {
  const rows = (questions, key) =>
    questions.filter((q) => answers[q._id]).map((q) => ({ questionId: q._id, [key]: answers[q._id] }));
  return {
    attemptId: attempt.attemptId,
    mcqAnswers: rows(attempt.quiz.mcqs, 'selectedAnswer'),
    saqAnswers: rows(attempt.quiz.shortAnswerQuestions, 'answer'),
  };
}

export default function QuizTakingPage() {
  const { ask } = useInterface();
  const { quizId } = useParams();
  const router = useRouter();
  const base = '/quiz/' + quizId;
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const latest = useRef({});
  const saves = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    api
      .post(base + '/start', {})
      .then(({ data }) => {
        if (!active) return;
        if (data.alreadyCompleted) return router.replace(report(quizId, data.attemptId));
        const a = data.attempt;
        const restored = {};
        for (const row of a.draft?.mcqAnswers || []) restored[row.questionId] = row.selectedAnswer;
        for (const row of a.draft?.saqAnswers || []) restored[row.questionId] = row.answer;
        latest.current = restored;
        setAnswers(restored);
        setAttempt({
          ...a,
          end: a.deadline ? Date.now() + Date.parse(a.deadline) - Date.parse(a.serverTime) : null,
        });
      })
      .catch(() => setError('Unable to start this assessment.'));
    return () => {
      active = false;
    };
  }, [base, quizId, router]);

  const submit = useCallback(async () => {
    if (!attempt || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await saves.current;
      await api.post(base + '/submit', payload(attempt, latest.current));
      router.replace(report(quizId, attempt.attemptId));
    } catch (err) {
      locked.current = false;
      setBusy(false);
      setError(
        err.response?.data?.message || 'Submission failed. Retry or reload to check for a saved result.',
      );
    }
  }, [attempt, base, quizId, router]);

  useEffect(() => {
    if (!attempt?.end) return;
    function tick() {
      const left = Math.max(0, Math.ceil((attempt.end - Date.now()) / 1000));
      setRemaining(left);
      if (!left) {
        clearInterval(timer);
        submit();
      }
    }
    const timer = setInterval(tick, 500);
    tick();
    return () => clearInterval(timer);
  }, [attempt, submit]);

  function change(value) {
    const next = { ...latest.current, [q._id]: value };
    setAnswers(next);
    latest.current = next;
    setSaving('Saving…');
    saves.current = saves.current.then(async () => {
      if (latest.current !== next) return;
      try {
        await api.put(base + '/draft', payload(attempt, next));
        if (latest.current === next) setSaving('Saved');
      } catch {
        setSaving('Draft not saved. Check connection.');
      }
    });
  }

  if (!attempt) return error ? <p role="alert">{error}</p> : <Loader label="Opening assessment" />;
  const { quiz } = attempt;
  const questions = [...quiz.mcqs, ...quiz.shortAnswerQuestions];
  const q = questions[index];
  const answered = questions.filter((item) => answers[item._id]?.trim()).length;
  const disabled = busy || remaining === 0;
  return (
    <div className={s.library}>
      <section className={s.block} style={{ paddingInline: 0 }}>
        <small>
          {quiz.format.toUpperCase()} · {quiz.difficulty} · {quiz.language}
        </small>
        <h1>{quiz.title}</h1>
        <div className={s.row}>
          <strong>
            {answered} of {questions.length} answered
          </strong>
          {remaining !== null && (
            <strong role="timer">
              {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} left
            </strong>
          )}
          <small role="status">
            {saving === 'Saving…' && <LoaderCircle size={14} className="spin" />} {saving}
          </small>
        </div>
        <progress
          aria-label="Questions answered"
          style={{ width: '100%' }}
          value={answered}
          max={questions.length}
        />
        {attempt.end && <small>At expiry only answers saved on the server count.</small>}
        <div className={s.row}>
          {questions.map((item, i) => (
            <button
              key={item._id}
              onClick={() => setIndex(i)}
              aria-current={index === i ? 'step' : undefined}
              className={'btn ' + (index === i ? 'btn-primary' : 'btn-secondary')}
            >
              {i + 1}
              {answers[item._id]?.trim() && <Check size={14} aria-label="answered" />}
            </button>
          ))}
        </div>
      </section>
      <section className={'glass-panel ' + s.block}>
        <small>
          {q.kind || 'Multiple choice'} · {q.maxMarks || quiz.mcqMarks} marks
        </small>
        <h3 id="prompt">
          {index + 1}. {q.question}
        </h3>
        {q.kind ? (
          <textarea
            aria-labelledby="prompt"
            rows={q.kind === 'short' ? 5 : 10}
            disabled={disabled}
            maxLength={5000}
            value={answers[q._id] || ''}
            onChange={(e) => change(e.target.value)}
            style={{
              padding: 16,
              background: 'var(--bg-secondary)',
              color: 'inherit',
              borderRadius: 10,
              font: 'inherit',
            }}
            placeholder="Explain your reasoning in your own words."
          />
        ) : (
          q.options.map((o) => (
            <label
              className={s.option}
              key={o.label}
              style={{
                padding: 14,
                border: '1px solid var(--border-color)',
                borderRadius: 10,
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name={q._id}
                checked={answers[q._id] === o.label}
                disabled={disabled}
                onChange={() => change(o.label)}
              />
              {o.label}. {o.text}
            </label>
          ))
        )}
        {quiz.format === 'practice' && q.sourceTimestamp?.transcriptExcerpt && (
          <details>
            <summary>Source hint</summary>
            {q.sourceTimestamp.transcriptExcerpt}
          </details>
        )}
        <div className={s.row}>
          <button className="btn btn-secondary" disabled={!index} onClick={() => setIndex(index - 1)}>
            Previous
          </button>
          {index + 1 < questions.length && (
            <button className="btn btn-primary" onClick={() => setIndex(index + 1)}>
              Next
            </button>
          )}
          <Button
            busy={busy}
            onClick={async () => {
              const missed = questions.length - answered;
              if (
                remaining === 0 ||
                (await ask({
                  title: 'Submit assessment?',
                  action: 'Submit',
                  text: missed
                    ? missed + ' unanswered. These questions will receive zero marks.'
                    : 'All questions answered. You cannot edit answers after submission.',
                }))
              )
                submit();
            }}
          >
            {busy ? 'Grading…' : 'Submit assessment'}
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
