'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import s from '@/app/personal/study.module.css';

export default function StudentClassroomDetail() {
  const { classId } = useParams();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api.get('/classroom/' + classId).then(r => setRoom(r.data.classroom)).catch(() => setError(true));
  }, [classId]);
  if (!room) return <p>{error ? 'Classroom unavailable.' : 'Loading classroom…'}</p>;
  return <main className={s.library}>
    <Link href="/college/student">← My classes</Link>
    <h1>{room.name}</h1>
    <p>{room.description}</p>
    <section className={'glass-panel ' + s.block}>
      <h2>Published assessments</h2>
      {!room.quizzes.length && <p>No published assessments yet.</p>}
      {room.quizzes.map(q => <div key={q._id} className={s.entry}>
        <div><strong>{q.title}</strong><small>{q.totalMCQs + q.totalSAQs} questions · {q.format} · {q.timeLimit ? q.timeLimit + ' min' : 'Untimed'}</small></div>
        <Link className="btn btn-primary" href={'/personal/quiz/' + q._id}>Open assessment or results →</Link>
      </div>)}
    </section>
  </main>;
}
