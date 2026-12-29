'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { ReviewPlan } from '@/app/doubt-solver/Assistant';
import api from '@/lib/api';
import { useCoins } from '@/context/CoinsContext';
import { Loader, Button } from '@/components/ui/Button';
import { toast } from 'sonner';

export default function QuizResultsPage() {
  const { quizId } = useParams();
  const searchParams = useSearchParams();
  const attemptId = searchParams.get('attemptId');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const { fetchCoins } = useCoins();
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setResults(null);
    setError('');
    if (!attemptId) {
      setError('No attempt ID provided');
      return;
    }

    const controller = new AbortController();
    const fetchResults = async () => {
      try {
        const res = await api.get(`/quiz/${quizId}/results/${attemptId}`, { signal: controller.signal });
        if (res.data.success) {
          setResults(res.data.results);
          // Update coins in Navbar
          fetchCoins();
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.response?.status === 404
          ? 'This assessment is unavailable or you no longer have access.'
          : 'Could not load this report. Check your connection and try again.');
      }
    };
    fetchResults();
    return () => controller.abort();
  }, [quizId, attemptId, fetchCoins]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const { data } = await api.get('/quiz/' + quizId + '/download/' + attemptId, {
        responseType: 'blob',
      });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = 'Assessment-' + attemptId + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      toast.error('Unable to download report. Please retry.');
    } finally {
      setDownloading(false);
    }
  };

  if (error) return <div className="stack"><p role="alert">{error}</p>
    <Link className="text-link" href="/results">View all results</Link></div>;
  if (!results) return <Loader label="Opening results" />;
  const back = results.classroomId
    ? '/college/student/' + results.classroomId
    : '/personal/video/' + results.videoId;
  const provisional = results.classroomId && results.written.some((q) => q.uncertain && !q.review);
  function source(row) {
    const ref = row.sourceTimestamp;
    if (!ref?.transcriptExcerpt) return null;
    const label = ref.pageNumber
      ? 'Page ' + ref.pageNumber
      : row.exacttimestamp || 'Video at ' + ref.startTime + 's';
    return (
      <details>
        <summary>Source · {label}</summary>
        <blockquote>{ref.transcriptExcerpt}</blockquote>
        {!results.classroomId && (
          <Link
            className="text-link"
            href={back + (ref.pageNumber ? '?page=' + ref.pageNumber : '?t=' + ref.startTime)}
          >
            Review in context →
          </Link>
        )}
      </details>
    );
  }
  return (
    <div className="narrow report">
      <div className="between">
        <Link href={back} className="text-link">
          <ArrowLeft size={16} /> {results.classroomId ? 'Classroom' : 'Study material'}
        </Link>
        <Link className="text-link" href="/results">All results</Link>
        <Button busy={downloading} onClick={handleDownload}>
          <Download size={17} />
          Download PDF
        </Button>
      </div>
      <h1 className="page-title">{provisional ? 'Provisional results' : 'Assessment results'}</h1>
      {results.title && <p className="page-header">{results.title}
        {results.completedAt && ' · ' + new Date(results.completedAt).toLocaleString()}
      </p>}
      <ReviewPlan workflow={searchParams.get('workflow')} quizId={quizId} attemptId={attemptId}/>
      <div className="stats">
        <div>
          <small>Overall score</small>
          <strong>{results.totalScore}%</strong>
        </div>
        <div>
          <small>Marks</small>
          <strong>
            {results.sections.reduce((sum, s) => sum + s.score, 0)} /{' '}
            {results.sections.reduce((sum, s) => sum + s.max, 0)}
          </strong>
        </div>
        <div>
          <small>Coin change</small>
          <strong>
            {results.coinsEarned > 0 ? '+' : ''}
            {results.coinsEarned}
          </strong>
        </div>
      </div>
      <div className="split">
        <section>
          <h3>Section marks</h3>
          {results.sections.map((s) => (
            <div className="list-row" key={s.name}>
              {s.name}
              <strong>
                {s.score}/{s.max}
              </strong>
            </div>
          ))}
          {!!results.detailedResults.length && (
            <small>
              {results.correctAnswers} correct · {results.incorrectAnswers} missed
            </small>
          )}
        </section>
        <section>
          <h3>Topic accuracy</h3>
          {results.topics.map((t) => (
            <div className="list-row" key={t.name}>
              <div>{t.name}</div>
              <progress aria-label={t.name} value={t.score} max={t.max} />
              <strong>{Math.round((100 * t.score) / t.max)}%</strong>
            </div>
          ))}
        </section>
      </div>
      {!!results.detailedResults.length && <h2>Multiple choice</h2>}
      {results.detailedResults.map((q, i) => {
        const option = (letter) => q.options?.find((o) => o.label === letter)?.text || letter;
        return (
          <article key={q.questionId} className="stack">
            <span className={'badge ' + (q.isCorrect ? '' : 'badge-red')}>
              {q.isCorrect ? 'Correct' : 'Missed'} · {q.isCorrect ? results.mcqMarks : 0}/
              {results.mcqMarks}
            </span>
            <h3>
              {i + 1}. {q.question}
            </h3>
            <p>Your answer · {option(q.selectedAnswer)}</p>
            {!q.isCorrect && <strong>Correct answer · {option(q.correctAnswer)}</strong>}
            <p>{q.explanation}</p>
            {source(q)}
          </article>
        );
      })}
      {!!results.written.length && <h2>Written answers</h2>}
      {results.written.map((q, i) => (
        <article className="stack" key={q.questionId}>
          <span className="badge">
            {q.kind} · {q.score}/{q.maxMarks} marks
          </span>
          <h3>
            {i + 1}. {q.question}
          </h3>
          <p style={{ whiteSpace: 'pre-wrap' }}>{q.answer || 'Unanswered'}</p>
          {q.review ? (
            <strong>Instructor feedback · {q.review.feedback}</strong>
          ) : (
            q.uncertain && (
              <strong>
                {results.classroomId
                  ? 'Awaiting instructor review'
                  : 'Check this estimate against the source.'}
              </strong>
            )
          )}
          <h4>AI marking breakdown</h4>
          {q.criteria.map((c, n) => (
            <div key={n}>
              <strong>
                {c.score}/{c.marks} · {c.description}
              </strong>
              <p>{c.feedback}</p>
            </div>
          ))}
          <p>Revision · {q.revision}</p>
          {source(q)}
        </article>
      ))}
    </div>
  );
}
