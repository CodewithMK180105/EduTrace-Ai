import { BookOpen, Clock, RefreshCw, NotebookPen } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import s from './study.module.css';

export default function StudyNotes({ summary, status, generate, setPage, seek }) {
  const detailed = summary?.keyTopics?.some((t) => t.points?.length);
  function source(c) {
    if (!c?.pageNumber && !c?.timestampRange) return null;
    function jump() {
      if (c.pageNumber) setPage(c.pageNumber);
      else
        seek(
          c.timestampRange
            .split('-')[0]
            .trim()
            .split(':')
            .reduce((n, p) => 60 * n + Number(p), 0),
        );
      document
        .querySelector(
          c.pageNumber ? '[aria-label="Document reader"]' : '[aria-label="Lecture and transcript"]',
        )
        ?.scrollIntoView({ block: 'nearest' });
    }
    return (
      <div className={s.sources}>
        <button onClick={jump}>
          {c.pageNumber ? (
            <>
              <BookOpen size={15} />
              Page {c.pageNumber}
            </>
          ) : (
            <>
              <Clock size={15} />
              {c.timestampRange}
            </>
          )}
        </button>
        {c.evidence && (
          <details>
            <summary>Source excerpt</summary>
            <blockquote>{c.evidence}</blockquote>
          </details>
        )}
      </div>
    );
  }
  return (
    <article className={s.notes}>
      {!detailed && (
        <>
          <NotebookPen size={26} />
          <h3>Study notes</h3>
          <p>Review the main ideas, key terms and takeaways with links back to the source.</p>
          <Button busy={!!status} onClick={generate}>
            {status || (summary?.shortSummary ? 'Generate detailed summary' : 'Generate summary')}
          </Button>
        </>
      )}
      {summary?.shortSummary && (
        <>
          <div className="between">
            <h3>Overview</h3>
            {detailed && (
              <Button variant="outline" busy={!!status} onClick={generate}>
                <RefreshCw size={15} />
                {status || 'Regenerate'}
              </Button>
            )}
          </div>
          <p>{summary.shortSummary}</p>
          {!detailed && source(summary.summaryCitation)}
          {detailed &&
            summary.keyTopics.map((t, i) => (
              <section key={i}>
                <h4>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  {t.topic}
                </h4>
                <p>{t.description}</p>
                <ul>
                  {t.points?.map((p, j) => (
                    <li key={j}>{p}</li>
                  ))}
                </ul>
                {source(t.citation)}
              </section>
            ))}
          {!!summary.keyTerms?.length && (
            <section>
              <h3>Key terms</h3>
              <dl>
                {summary.keyTerms.map((t, i) => (
                  <div key={i}>
                    <dt>{t.term}</dt>
                    <dd>{t.definition}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {!!summary.takeaways?.length && (
            <aside>
              <h3>Takeaways</h3>
              <ul>
                {summary.takeaways.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </aside>
          )}
        </>
      )}
    </article>
  );
}
