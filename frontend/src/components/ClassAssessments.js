import { useState, useEffect, useCallback } from 'react';
import AssessmentSettings, { defaults } from './AssessmentSettings';
import { Loader, Button } from '@/components/ui/Button';
import api from '@/lib/api';
import s from '@/app/personal/study.module.css';

export default function ClassAssessments({ classroom, setClassroom }) {
  const base = '/classroom/' + classroom._id;
  const [settings, setSettings] = useState(defaults);
  const [video, setVideo] = useState(classroom.videos[0]?._id || '');
  const [reviews, setReviews] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setReviews((await api.get(base + '/reviews')).data);
  }, [base]);
  useEffect(() => {
    refresh().catch(() => setError('Unable to load reviews.'));
  }, [refresh]);

  async function action(path, data, method = 'put') {
    setError('');
    setBusy(true);
    try {
      await api[method](base + path, data);
      setClassroom((await api.get(base)).data.classroom);
      await refresh();
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed. Reload and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={'glass-panel ' + s.block}>
      <h2>Assessments</h2>
      {classroom.videos.length > 0 && (
        <details>
          <summary>Create an assessment</summary>
          <form
            className={s.block}
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              const selection =
                values.get('start') || values.get('end')
                  ? { start: Number(values.get('start')), end: Number(values.get('end')) }
                  : undefined;
              action(
                '/generate-quiz',
                { ...settings, videoId: video || classroom.videos[0]._id, selection },
                'post',
              );
            }}
          >
            <select aria-label="Lecture" value={video} onChange={(e) => setVideo(e.target.value)}>
              {classroom.videos.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.title}
                </option>
              ))}
            </select>
            <div className={s.row}>
              <label>
                Start in seconds
                <input type="number" name="start" min="0" />
              </label>
              <label>
                End in seconds
                <input type="number" name="end" min="1" />
              </label>
            </div>
            <small>Leave both blank for the whole lecture.</small>
            <AssessmentSettings value={settings} onChange={setSettings} />
            <Button busy={busy}>Generate draft</Button>
          </form>
        </details>
      )}
      {classroom.quizzes.map((q) => (
        <details key={q._id}>
          <summary>
            {q.title} · {q.totalMCQs + q.totalSAQs} questions · {q.isPublished ? 'Published' : 'Draft'}
          </summary>
          {[...q.mcqs, ...q.shortAnswerQuestions].map((item) => (
            <p key={item._id}>
              {item.question} · {item.expectedAnswer || item.correctAnswer}
            </p>
          ))}
          {!q.isPublished && (
            <Button busy={busy} onClick={() => action('/quiz/' + q._id + '/publish', {})}>
              Publish
            </Button>
          )}
        </details>
      ))}
      <h3>Written answer review</h3>
      {!reviews && !error && <Loader label="Loading reviews" />}
      {reviews && (
        <small>
          {reviews.rows.filter((r) => r.pending).length} awaiting review · {reviews.compared}{' '}
          instructor-scored
          {reviews.compared > 0 &&
            ' · Mean absolute difference ' +
              reviews.meanAbsoluteErrorPercent.toFixed(1) +
              '% of available marks'}
        </small>
      )}
      {reviews?.rows.map(({ question: q, answer: a, pending, student, attemptId, version }) => (
        <details key={attemptId + q._id + version}>
          <summary>
            {pending ? 'Needs review' : a.review?.at ? 'Reviewed' : 'Graded'} · {student} · {a.score}/
            {q.maxMarks}
          </summary>
          <form
            className={s.block}
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              action('/reviews/' + attemptId + '/' + q._id, {
                version,
                score: Number(form.get('score')),
                feedback: form.get('feedback'),
              });
            }}
          >
            <strong>{q.question}</strong>
            <p>{a.answer || 'Unanswered'}</p>
            <p>Reference · {q.expectedAnswer}</p>
            <blockquote>{q.sourceTimestamp.transcriptExcerpt}</blockquote>
            {q.rubric.map((c, i) => (
              <p key={i}>
                {c.description} · AI {a.criteria[i].score}/{c.marks} · {a.criteria[i].feedback}
              </p>
            ))}
            <label>
              Final mark{' '}
              <input
                type="number"
                name="score"
                min="0"
                step="0.5"
                max={q.maxMarks}
                defaultValue={a.score}
                required
              />
            </label>
            <input
              name="feedback"
              aria-label="Decision reason"
              placeholder="Explain the final mark"
              defaultValue={a.review?.feedback}
              required
              maxLength={1200}
            />
            <Button busy={busy}>Save instructor mark</Button>
          </form>
        </details>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
