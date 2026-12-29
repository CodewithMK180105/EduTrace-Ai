'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Access, useResource } from '@/components/ui/Workspace';
import { Loader } from '@/components/ui/Button';
import ChatInterface from '@/components/chat/ChatInterface';
import Assistant from './Assistant';
import { Video } from 'lucide-react';

function Tutor() {
  const { data, error } = useResource('/classroom/student/my-classes');
  const [chosen, setChosen] = useState('');
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <Loader />;
  const videos = data.classrooms.flatMap((c) => c.videos);
  const current = chosen || videos[0]?._id;
  return (
    <>
      <div className="page-header">
        <p>
          Choose a class lecture or open a document in{' '}
          <Link href="/personal" className="text-link">
            your library
          </Link>
          .
        </p>
      </div>
      {!videos.length ? (
        <div className="empty">
          <Video />
          <p>Join a classroom to ask about its lectures.</p>
          <Link className="text-link" href="/college/student">
            Go to classes →
          </Link>
        </div>
      ) : (
        <div className="tutor">
          <aside>
            {data.classrooms
              .filter((c) => c.videos.length)
              .map((c) => (
                <div key={c._id}>
                  <h3>{c.name}</h3>
                  {c.videos.map((v) => (
                    <button
                      key={v._id}
                      aria-pressed={v._id === current}
                      onClick={() => setChosen(v._id)}
                    >
                      <Video size={17} />
                      {v.title}
                    </button>
                  ))}
                </div>
              ))}
          </aside>
          <ChatInterface videoId={current} />
        </div>
      )}
    </>
  );
}
export default function Page() {
  const [classes, setClasses] = useState(false);
  return (
    <Access role="student">
      <div className="between page-header">
        <h1 className="page-title">Ask AI</h1>
        <div className="segmented" style={{ whiteSpace: 'nowrap' }}>
          <button aria-pressed={!classes} onClick={() => setClasses(false)}>
            Study plans
          </button>
          <button aria-pressed={classes} onClick={() => setClasses(true)}>
            Class chat
          </button>
        </div>
      </div>
      {classes ? <Tutor /> : <Assistant />}
    </Access>
  );
}
