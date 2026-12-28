'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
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
    api.get('/personal/video/' + videoId, { signal: controller.signal })
      .then(res => setData(res.data))
      .catch(() => { if (!controller.signal.aborted) setError('Could not load this material.'); });
    return () => controller.abort();
  }, [videoId, loading, user]);
  if (loading) return <p>Checking session…</p>;
  if (!user) return <p><Link href="/auth/login">Sign in</Link> to open this material.</p>;
  if (error) return <p role="alert">{error} <Link href="/personal">Return to library</Link></p>;
  return data ? <Workspace key={videoId} source={data.video} quizzes={data.quizzes}/> : <p>Loading material…</p>;
}

function Workspace({ source, quizzes }) {
  const [selection, setSelection] = useState(null);
  const [page, setPage] = useState(() => Math.min(source.pageCount || 1,
    Math.max(1, parseInt(new URLSearchParams(window.location.search).get('page'), 10) || 1)));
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
  const seek = seconds => { player.current?.seekTo(seconds, true); player.current?.playVideo(); };
  const regenerate = async () => {
    setBusy(true);
    try {
      await api.post('/personal/generate-transcript', { videoId: source._id });
      window.location.reload();
    } catch (err) { alert(err.response?.data?.message || 'Unable to retrieve captions.'); setBusy(false); }
  };
  const label = !selection ? (pdf ? 'Entire PDF' : 'Full lecture') : pdf
    ? (selection.passage ? 'Highlighted text · page ' + selection.pages[0] : selection.pages.length + ' selected page(s)')
    : selection.start + 's – ' + selection.end + 's';
  return <>
    <Link href="/personal">← Library</Link>
    <h1 style={{margin:'1rem 0', fontSize:'1.55rem', overflowWrap:'anywhere'}}>{source.title}</h1>
    {!pdf && <section className={s.playback} aria-label="Lecture and transcript">
      <div>
          <VideoPlayer videoId={source.youtubeVideoId} onReady={event => {
            player.current = event.target;
            const start = Number(new URLSearchParams(window.location.search).get('t'));
            if (Number.isFinite(start) && start > 0) event.target.seekTo(start, true);
          }}/>
      </div>
      <div className={s.transcript}>
          <TranscriptPanel segments={segments} onTimestampClick={seek} activeTime={time} loading={busy}
            onGenerate={regenerate} title={source.title} youtubeUrl={source.youtubeUrl}/>
      </div>
    </section>}
    <div className={s.layout}>
      <div>{pdf ? <Reader source={source} page={page} setPage={setPage} onChange={setSelection}/> :
        <Interval segments={segments} onChange={setSelection} seek={seek}/>}
      </div>
      <div>
        <section className={'glass-panel ' + s.block}>
          <small>STUDY SCOPE</small>
          <strong aria-live="polite">{selection === false ? 'Check your selection' : label}</strong>
          <div className={s.row}>{['Quiz','Summary','Ask AI'].map(name =>
            <button key={name} onClick={() => setTab(name)} aria-pressed={name === tab}
              className={'btn ' + (name === tab ? 'btn-primary' : 'btn-secondary')}>{name}</button>)}</div>
        </section>
        {selection !== false && <Activities key={JSON.stringify(selection)} source={source} selection={selection}
          tab={tab} setPage={setPage} seek={seek}/>}
        {quizzes.length > 0 && <section className={'glass-panel ' + s.block}>
          <h3>All quizzes for this material</h3>
          {quizzes.map(q => <Link key={q._id} href={'/personal/quiz/' + q._id +
            (q.completedAttemptId ? '/results?attemptId=' + q.completedAttemptId : '')}>
            {q.title} · {q.totalMCQs + (q.totalSAQs || 0)} questions · {q.isCompleted ? 'Results' : 'Start'} →
          </Link>)}
        </section>}
      </div>
    </div>
  </>;
}

function Activities({ source, selection, tab, setPage, seek }) {
  const router = useRouter();
  const [summary, setSummary] = useState(selection ? null : source.summary);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(defaults);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  async function generate(quiz) {
    setStatus(quiz ? 'Generating quiz…' : 'Summarizing…');
    setError('');
    try {
      const { data } = await api.post('/personal/' + (quiz ? 'generate-quiz' : 'generate-summary'), {
        videoId: source._id, selection, ...(quiz ? settings : {}), refresh: !quiz && !!summary?.shortSummary
      });
      if (!active.current) return;
      if (quiz) router.push('/personal/quiz/' + data.quiz._id);
      else setSummary(data.summary);
    } catch (err) { setError(err.response?.data?.message || 'Generation failed. Try again.'); }
    finally { setStatus(''); }
  }
  if (tab === 'Ask AI') return <ChatInterface videoId={source._id} selection={selection} onPage={setPage}/>;
  const citation = summary?.summaryCitation;
  return <section className={'glass-panel ' + s.block}>
    {tab === 'Quiz' ? <>
      <h3>Test your understanding</h3>
      <AssessmentSettings value={settings} onChange={setSettings}/>
      <button className="btn btn-primary" disabled={!!status} onClick={() => generate(true)}>{status || 'Generate assessment'}</button>
    </> : <>
      <button className="btn btn-primary" disabled={!!status} onClick={() => generate(false)}>
        {status || (summary?.shortSummary ? 'Regenerate summary' : 'Generate summary')}
      </button>
      {summary?.shortSummary && <ReactMarkdown skipHtml disallowedElements={['img']}>{summary.shortSummary}</ReactMarkdown>}
      {citation?.evidence && <>
        <blockquote>{citation.evidence}</blockquote>
        {citation.pageNumber ? <button className="btn btn-secondary" onClick={() => setPage(citation.pageNumber)}>Go to page {citation.pageNumber}</button> :
          citation.timestampRange && <button className="btn btn-secondary"
            onClick={() => seek(citation.timestampRange.split('-')[0].trim().split(':').reduce((n,p) => n * 60 + +p, 0))}>
            {citation.timestampRange}</button>}
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
