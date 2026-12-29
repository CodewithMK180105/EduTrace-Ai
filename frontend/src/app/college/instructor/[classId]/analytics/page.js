'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useResource } from '@/components/ui/Workspace';
import { Loader } from '@/components/ui/Button';

export default function Analytics() {
  const { classId } = useParams();
  const { data, error } = useResource('/classroom/' + classId + '/analytics');
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <Loader />;
  const a = data.analytics;
  const percent = (v) => (v == null ? '—' : v + '%');
  return (
    <div className="narrow">
      <Link className="text-link" href={'/college/instructor/' + classId}>
        ← {a.className}
      </Link>
      <h1 className="page-title">Class progress</h1>
      <div className="stats">
        <div>
          <small>Students</small>
          <strong>{a.totalStudents}</strong>
        </div>
        <div>
          <small>Average score</small>
          <strong>{percent(a.averageClassScore)}</strong>
        </div>
        <div>
          <small>Completion</small>
          <strong>{percent(a.completionRate)}</strong>
        </div>
      </div>
      <h2>Published assessments</h2>
      {!a.assessments.length && <p>No published assessments yet.</p>}
      {a.assessments.map((q) => (
        <div className="list-row" key={q.id}>
          <div>
            {q.name}
            <small>
              {q.count} of {a.totalStudents} completed
            </small>
          </div>
          <progress value={q.average || 0} max="100" aria-label="Average mark" />
          <strong>{percent(q.average)}</strong>
        </div>
      ))}
      <h2>Student performance</h2>
      {!a.studentPerformance.length && <p>No students have joined yet.</p>}
      {a.studentPerformance.map((u) => (
        <div className="list-row" key={u.id}>
          <div>
            {u.name}
            <small>{u.count} completed</small>
          </div>
          <strong>{percent(u.average)}</strong>
        </div>
      ))}
    </div>
  );
}
