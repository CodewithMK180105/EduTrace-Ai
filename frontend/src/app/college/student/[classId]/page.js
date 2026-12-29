'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Loader } from '@/components/ui/Button';
import api from '@/lib/api';

export default function StudentClassroomDetail() {
  const { classId } = useParams();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api
      .get('/classroom/' + classId)
      .then((r) => setRoom(r.data.classroom))
      .catch(() => setError(true));
  }, [classId]);
  if (!room) return error ? <p role="alert">Classroom unavailable.</p> : <Loader />;
  return (
    <div className="narrow">
      <Link className="text-link" href="/college/student">
        ← My classes
      </Link>
      <h1 className="page-title">{room.name}</h1>
      <p>{room.description}</p>
      <h2>Published assessments</h2>
      {!room.quizzes.length && <p>No published assessments yet.</p>}
      {room.quizzes.map((q) => (
        <div key={q._id} className="list-row">
          <div>
            <strong>{q.title}</strong>
            <small>
              {q.totalMCQs + q.totalSAQs} questions · {q.format} ·{' '}
              {q.timeLimit ? q.timeLimit + ' min' : 'Untimed'}
            </small>
          </div>
          <Link className="btn btn-primary" href={'/personal/quiz/' + q._id}>
            Open assessment
          </Link>
        </div>
      ))}
      <h2>Lectures</h2>
      {!room.videos.length && <p>No lectures yet.</p>}
      {room.videos.map((v) => (
        <div key={v._id} className="list-row">
          <div>{v.title}</div>
          {v.youtubeVideoId && (
            <a
              className="text-link"
              target="_blank"
              rel="noreferrer"
              href={'https://www.youtube.com/watch?v=' + encodeURIComponent(v.youtubeVideoId)}
            >
              Watch ↗
            </a>
          )}
        </div>
      ))}
    </div>
  );
}
