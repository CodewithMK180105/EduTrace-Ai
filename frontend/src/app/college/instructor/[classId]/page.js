'use client';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { BarChart3, Plus, Video, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Code } from '@/components/Classes';
import { Access, useResource } from '@/components/ui/Workspace';
import { Button, Loader } from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import ClassAssessments from '@/components/ClassAssessments';
import api from '@/lib/api';

function Classroom() {
  const { classId } = useParams();
  const base = '/classroom/' + classId;
  const { data, error, setData } = useResource(base);
  const [tab, setTab] = useState('Lectures');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <Loader />;
  const room = data.classroom;
  async function upload(e) {
    e.preventDefault();
    const youtubeUrl = new FormData(e.currentTarget).get('url');
    setBusy(true);
    setNotice('');
    try {
      const { data: result } = await api.post(base + '/video', { youtubeUrl });
      setData({ classroom: { ...room, videos: [...room.videos, result.video] } });
      setOpen(false);
      toast.success('Lecture added.');
    } catch (err) {
      setNotice(err.response?.data?.message || 'Unable to add lecture.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="narrow">
      <Link href="/college/instructor" className="text-link">
        ← Classes
      </Link>
      <div className="between page-header">
        <h1 className="page-title">{room.name}</h1>
        <div className="actions">
          <Code value={room.classCode} />
          <Button asChild variant="outline">
            <Link href={'/college/instructor/' + classId + '/analytics'}>
              <BarChart3 size={17} />
              Analytics
            </Link>
          </Button>
        </div>
      </div>
      <div className="between">
        <div className="segmented">
          {['Lectures', 'Assessments', 'Students'].map((t) => (
            <button key={t} onClick={() => setTab(t)} aria-pressed={t === tab}>
              {t}
            </button>
          ))}
        </div>
        {tab === 'Lectures' && (
          <Button
            onClick={() => {
              setNotice('');
              setOpen(true);
            }}
          >
            <Plus size={17} />
            Add lecture
          </Button>
        )}
      </div>
      {tab === 'Lectures' &&
        (!room.videos.length ? (
          <div className="empty">
            <Video />
            Add a lecture to create your first assessment.
          </div>
        ) : (
          room.videos.map((v) => (
            <div className="list-row" key={v._id}>
              <Video />
              <div>
                <strong>{v.title}</strong>
                <small>{room.quizzes.filter((q) => q.videoId === v._id).length} assessments</small>
              </div>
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
          ))
        ))}
      {tab === 'Assessments' && (
        <ClassAssessments classroom={room} setClassroom={(classroom) => setData({ classroom })} />
      )}
      {tab === 'Students' &&
        (!room.students.length ? (
          <div className="empty">
            <Users />
            Share the join code to invite students.
          </div>
        ) : (
          room.students.map((u) => (
            <div className="list-row" key={u._id}>
              <span className="avatar">{u.name[0]}</span>
              <div>
                {u.name}
                <small>{u.email}</small>
              </div>
            </div>
          ))
        ))}
      <Modal isOpen={open} title="Add lecture" onClose={() => setOpen(false)}>
        <form className="stack" onSubmit={upload}>
          <label>
            YouTube link
            <input type="url" name="url" required placeholder="Paste a captioned video URL" />
          </label>
          {notice && <p role="alert">{notice}</p>}
          <Button busy={busy}>{busy ? 'Fetching captions' : 'Add lecture'}</Button>
        </form>
      </Modal>
    </div>
  );
}
export default function Page() {
  return (
    <Access role="instructor">
      <Classroom />
    </Access>
  );
}
