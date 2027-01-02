'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Composer } from '@/app/doubt-solver/Assistant';
import Voice from '@/components/voice/Voice';
import StudyNotes from '../../StudyNotes';
import { Loader, Button } from '@/components/ui/Button';
import { toast } from 'sonner';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import AssessmentSettings, { defaults } from '@/components/AssessmentSettings';
import ChatInterface from '@/components/chat/ChatInterface';
import VideoPlayer from '@/components/video/VideoPlayer';
import TranscriptPanel from '@/components/video/TranscriptPanel';
import { Reader, Interval } from '../../Selection';
import s from '../../study.module.css';

export default function StudyPage() {
  const { videoId } = useParams();
  const { user, loading } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (loading || !user) return;
    const controller = new AbortController();
    api
      .get('/personal/video/' + videoId, { signal: controller.signal })
      .then((res) => setData(res.data))
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load this material.');
      });
    return () => controller.abort();
  }, [videoId, loading, user]);
  if (loading) return <Loader label="Checking session" />;
  if (!user)
    return (
      <p>
        <Link href="/auth/login">Sign in</Link> to open this material.
      </p>
    );
  if (error)
    return (
      <p role="alert">
        {error} <Link href="/personal">Return to library</Link>
      </p>
    );
  return data ? (
    <div className="study-handoff"><Workspace key={videoId} source={data.video} quizzes={data.quizzes} /></div>
  ) : (
    <Loader label="Loading material" />
  );
}

function Workspace({ source, quizzes }) {
  const [title, setTitle] = useState(source.title);
  const [saved, save] = useState(source.summary);
  const [selection, setSelection] = useState(null);
  const [page, setPage] = useState(() =>
    Math.min(
      source.pageCount || 1,
      Math.max(1, parseInt(new URLSearchParams(window.location.search).get('page'), 10) || 1),
    ),
  );
  const tabs = ['Quiz', 'Summary', 'Ask AI', 'Plan', 'Voice'];
  const [tab, setTab] = useState('Quiz');
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState(false);
  const player = useRef(null);
  const pdf = source.sourceType === 'pdf';
  const segments = source.transcript?.segments || [];
  useEffect(() => {
    if (pdf) return;
    const id = setInterval(() => setTime(player.current?.getCurrentTime?.() || 0), 1000);
    return () => clearInterval(id);
  }, [pdf]);
  const seek = (seconds) => {
    player.current?.seekTo(seconds, true);
    player.current?.playVideo();
  };
  const regenerate = async () => {
    setBusy(true);
    try {
      await api.post('/personal/generate-transcript', { videoId: source._id });
      window.location.reload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to retrieve captions.');
      setBusy(false);
    }
  };
  const label = !selection
    ? pdf
      ? 'Entire PDF'
      : 'Full lecture'
    : pdf
      ? selection.passage
        ? 'Highlighted text · page ' + selection.pages[0]
        : selection.pages.length + ' selected page(s)'
      : selection.start + 's – ' + selection.end + 's';
  return (
    <>
      <Link href="/personal">← Library</Link>
      <h1 style={{ margin: '.45rem 0 .85rem', fontSize: '1.32rem', overflowWrap: 'anywhere' }}>{title}</h1>
      {!pdf && (
        <section className={s.playback} aria-label="Lecture and transcript">
          <div>
            <VideoPlayer
              videoId={source.youtubeVideoId}
              onReady={(event) => {
                player.current = event.target;
                const published = event.target.getVideoData?.()?.title?.trim();
                if (published && published !== title && published.length <= 200) {
                  setTitle(published);
                  api.put('/personal/video/' + source._id + '/title', {
                    youtubeVideoId: source.youtubeVideoId, title: published
                  }).catch(() => { /* Playback remains available if saving fails. */ });
                }
                const start = Number(new URLSearchParams(window.location.search).get('t'));
                if (Number.isFinite(start) && start > 0) event.target.seekTo(start, true);
              }}
            />
          </div>
          <div className={s.transcript}>
            <TranscriptPanel
              segments={segments}
              onTimestampClick={seek}
              activeTime={time}
              loading={busy}
              onGenerate={regenerate}
              title={title}
              youtubeUrl={source.youtubeUrl}
            />
          </div>
        </section>
      )}
      <div className={pdf ? s.layout + ' ' + s.pdfLayout : s.layout}>
        <div>
          {pdf ? (
            <Reader source={source} page={page} setPage={setPage} onChange={setSelection} />
          ) : (
            <Interval segments={segments} onChange={setSelection} seek={seek} />
          )}
        </div>
        <div>
          <section className={'glass-panel ' + s.block}>
            <strong aria-live="polite">{selection === false ? 'Check your selection' : label}</strong>
            <div className="segmented study-tabs" style={{ '--index': tabs.indexOf(tab) }}>
              {tabs.map((name) => (
                <button key={name} onClick={() => setTab(name)} aria-pressed={name === tab}>
                  {name}
                </button>
              ))}
            </div>
          </section>
          {selection !== false && (
            <Activities
              saved={saved}
              save={save}
              key={JSON.stringify(selection)}
              source={source}
              selection={selection}
              tab={tab}
              setPage={setPage}
              seek={seek}
            />
          )}
          {quizzes.length > 0 && (
            <section className={'glass-panel ' + s.block}>
              <h3>Assessment history</h3>
              {quizzes.map((q) => (
                <Link
                  key={q._id}
                  href={
                    q.completedAttemptId
                      ? '/results/' + q._id + '?attemptId=' + q.completedAttemptId
                      : '/personal/quiz/' + q._id
                  }
                >
                  {q.title} · {q.totalMCQs + (q.totalSAQs || 0)} questions ·{' '}
                  {q.isCompleted ? 'Results' : 'Start'} →
                </Link>
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function Activities({ saved, save, source, selection, tab, setPage, seek }) {
  const router = useRouter();
  const [summary, setSummary] = useState(selection ? null : saved);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(defaults);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function generate(quiz) {
    setStatus(quiz ? 'Generating quiz…' : 'Summarizing…');
    setError('');
    try {
      const { data } = await api.post('/personal/' + (quiz ? 'generate-quiz' : 'generate-summary'), {
        videoId: source._id,
        selection,
        ...(quiz ? settings : {}),
        refresh: !quiz && !!summary?.shortSummary,
      });
      if (!active.current) return;
      if (quiz) router.push('/personal/quiz/' + data.quiz._id);
      else {
        setSummary(data.summary);
        if (!selection) save(data.summary);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Generation failed. Try again.');
    } finally {
      setStatus('');
    }
  }
  if (tab === 'Voice')
    return <Voice videoId={source._id} selection={selection} setPage={setPage} seek={seek} />;
  if (tab === 'Plan')
    return (
      <section className={s.block}>
        <Composer videoId={source._id} selection={selection} />
      </section>
    );
  if (tab === 'Ask AI')
    return <ChatInterface videoId={source._id} selection={selection} onPage={setPage} />;

  return (
    <section className={'glass-panel ' + s.block}>
      {tab === 'Quiz' ? (
        <>
          <h3>Test your understanding</h3>
          <AssessmentSettings value={settings} onChange={setSettings} />
          <Button busy={!!status} onClick={() => generate(true)}>
            {status || 'Generate assessment'}
          </Button>
        </>
      ) : (
        <StudyNotes
          summary={summary}
          status={status}
          generate={() => generate(false)}
          setPage={setPage}
          seek={seek}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
