import { useResource } from '@/components/ui/Workspace';
import { Loader } from '@/components/ui/Button';

export default function Charts() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error } = useResource('/personal/learning?zone=' + encodeURIComponent(zone));
  if (error) return <p>Weekly activity unavailable.</p>;
  if (!data) return <Loader label="Loading activity" />;
  const days = data.report?.days || [];
  const max = Math.max(1, ...days.map(day => day.questions + day.reviews));
  const total = days.reduce((sum, day) => sum + day.questions + day.reviews, 0);
  const average = data.report?.current?.average;
  return <section className="week-charts">
    <h3>Last 7 days</h3>
    <div className="between"><small>Questions &amp; reviews</small><strong>{total}</strong></div>
    <div className="activity-bars">
      {days.map(d => {
        const label = d.date + ' · ' + d.questions + ' questions, ' + d.reviews + ' reviews';
        return <div key={d.date} aria-label={label} title={label}>
          <small>{d.questions + d.reviews}</small>
          <div><i style={{height: (d.questions + d.reviews) / max * 100 + '%'}} /></div>
          <small>{new Date(d.date+'T12:00:00').toLocaleDateString('en',{weekday:'short'})}</small>
        </div>;
      })}
    </div>
    <div className="score-band">
      <div className="score-ring" style={{'--score': (average ?? 0) + '%'}}>
        <strong>{average == null ? '—' : average + '%'}</strong>
      </div>
      <div>Average score<small>{average == null ? 'Complete a quiz to get started' :
        data.report.current.questions + ' graded questions'}</small></div>
    </div>
  </section>;
}
