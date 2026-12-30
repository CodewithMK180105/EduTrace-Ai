'use client';
import { useState, useEffect, useRef } from 'react';
import { Mic, Square, Volume2, AudioLines, Trash2, ArrowRight, Send } from 'lucide-react';
import { Button, Loader } from '@/components/ui/Button';
import Dropdown from '@/components/ui/Select';
import { useInterface } from '@/components/ui/Interface';
import api from '@/lib/api';
import { useSpeech, languages } from './useSpeech';
import { tutorTurn } from './turn';
import s from './voice.module.css';

export default function Voice({ videoId, selection, setPage, seek }) {
  const speech = useSpeech();
  const { ask } = useInterface();
  const [mode, setMode] = useState('Tutor');
  const [language, setLanguage] = useState('English');
  const [count, setCount] = useState('3');
  const [difficulty, setDifficulty] = useState('medium');
  const [keep, setKeep] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [preview, setPreview] = useState('');
  const [messages, setMessages] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const request = useRef(null);
  const handsFree = useRef(false);
  const base = { videoId, selection };
  const viva = mode === 'Viva';
  const lang = session?.language || language;
  const canAnswer = !viva || session?.question;
  const last = session?.turns.at(-1);
  const lock = busy || live || speech.listening;

  function stop() {
    handsFree.current = false;
    setLive(false);
    speech.reset();
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setPreview('');
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) {
        handsFree.current = false;
        setLive(false);
        speech.reset();
      }
    }
    document.addEventListener('visibilitychange', hide);
    return () => {
      handsFree.current = false;
      request.current?.abort();
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
  useEffect(() => {
    if (!viva || session) return;
    const controller = new AbortController();
    setLoading(true);
    api
      .post('/personal/voice/history', { videoId, selection }, { signal: controller.signal })
      .then(({ data }) => setSessions(data.sessions || []))
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load previous viva sessions.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [viva, session, videoId, selection]);

  function source(c) {
    if (!c) return null;
    const start =
      c.startTime ??
      c.timestampRange
        ?.split('-')[0]
        .trim()
        .split(':')
        .reduce((sum, v) => sum * 60 + Number(v), 0);
    return (
      <div className={s.source}>
        <button
          type="button"
          className="text-link"
          onClick={() => {
            if (c.pageNumber) setPage(c.pageNumber);
            else seek(start);
            document
              .querySelector(
                c.pageNumber
                  ? '[aria-label="Document reader"]'
                  : '[aria-label="Lecture and transcript"]',
              )
              ?.scrollIntoView({ block: 'nearest' });
          }}
        >
          {c.pageNumber ? 'Page ' + c.pageNumber : c.timestampRange || 'Video at ' + start + 's'}
        </button>
        <details>
          <summary>Source excerpt</summary>
          <blockquote>{c.evidence || c.transcriptExcerpt}</blockquote>
        </details>
      </div>
    );
  }
  function play(text) {
    return (
      speech.playback && (
        <Button variant="ghost" disabled={lock} onClick={() => speech.speak(text, lang)}>
          <Volume2 size={16} />
          Listen
        </Button>
      )
    );
  }
  function cycle(history) {
    if (!handsFree.current) return;
    speech.listen(language, (words) => send(words, history), stop);
  }
  async function send(words, history = messages) {
    const question = words.trim().slice(0, 3500);
    if (!question || request.current) return;
    speech.reset();
    setError('');
    setPreview('');
    setBusy(true);
    setDraft(question);
    const controller = new AbortController();
    request.current = controller;
    try {
      const turns = history.slice(-6).flatMap((m) => [
        { role: 'user', content: m.question },
        { role: 'assistant', content: m.text.slice(0, 4000) },
      ]);
      const answer = await tutorTurn(
        { ...base, language, question, history: turns },
        setPreview,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const next = [...history, { question, ...answer }].slice(-12);
      setMessages(next);
      setDraft('');
      setPreview('');
      if (autoplay && !document.hidden) speech.speak(answer.text, language, () => cycle(next));
      else if (handsFree.current) queueMicrotask(() => cycle(next));
    } catch (e) {
      if (!controller.signal.aborted) {
        stop();
        setError(e.response?.data?.message || e.message || 'Try again.');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  async function action(name, entry = session) {
    if (request.current) return;
    if (
      name === 'remove' &&
      !(await ask({
        title: 'Delete this viva?',
        text: 'This removes the questions, answers and feedback.',
        action: 'Delete',
        danger: true,
      }))
    )
      return;
    speech.reset();
    setBusy(true);
    setError('');
    const controller = new AbortController();
    request.current = controller;
    try {
      const { data } = await api.post(
        '/personal/voice/' + name,
        {
          ...base,
          id: entry?.id,
          version: entry?.version,
          ...(name === 'start' ? { language, count: Number(count), difficulty, keep } : {}),
          ...(name === 'answer' ? { answer: draft.trim() } : {}),
        },
        { signal: controller.signal },
      );
      if (name === 'remove') {
        setSessions((prev) => prev.filter((v) => v.id !== entry.id));
        setSession(null);
        return;
      }
      const current = data.session;
      setSession(current);
      setDraft('');
      if (autoplay && !document.hidden) speech.speak(current.question || current.turns.at(-1)?.revision, current.language);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e.response?.data?.message || 'Could not update the viva. Please retry.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function open(entry) {
    stop();
    setError('');
    setDraft('');
    setSession(entry);
  }
  const exchange = messages.at(-1);
  return (
    <section className={s.voice} aria-label="Voice studio">
      <header className="between">
        <h2>
          <AudioLines size={21} />
          Voice studio
        </h2>
        <div className="segmented">
          {['Tutor', 'Viva'].map((m) => (
            <button
              key={m}
              disabled={busy && viva}
              aria-pressed={mode === m}
              onClick={() => {
                if (m !== mode) {
                  open(null);
                  setMode(m);
                }
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </header>
      {!session && (
        <label>
          Language
          <Dropdown
            label="Voice language"
            value={language}
            options={Object.keys(languages)}
            onChange={(v) => {
              speech.reset();
              setLanguage(v);
            }}
            disabled={lock}
          />
        </label>
      )}
      <small>
        EduTrace sends text to the AI and keeps no recordings. Your browser may process speech online.
      </small>
      {!speech.available && (
        <small>Speech recognition is unavailable here. Use the text box to participate.</small>
      )}
      {speech.playback && (
        <div className="between">
          <label className={s.check}>
            <input
              type="checkbox"
              checked={autoplay}
              disabled={live}
              onChange={(e) => {
                setAutoplay(e.target.checked);
                speech.silence();
              }}
            />
            Read replies aloud
          </label>
          {speech.speaking && (
            <Button variant="outline" onClick={stop}>
              <Square size={14} />
              Stop playback
            </Button>
          )}
        </div>
      )}
      {!viva && (
        <>
          {!exchange && (
            <p>
              Ask about the selected material. Speak once to edit your words, or start a hands-free
              conversation. Hands-free sends each turn after a pause.
            </p>
          )}
          {messages.length > 1 && (
            <details>
              <summary>Earlier turns ({messages.length - 1})</summary>
              {messages.slice(0, -1).map((m, i) => (
                <article key={i}>
                  <strong>{m.question}</strong>
                  <p>{m.text}</p>
                  {source(m.citation)}
                </article>
              ))}
            </details>
          )}
          {exchange && (
            <article>
              <strong>{exchange.question}</strong>
              <p>{exchange.text}</p>
              {source(exchange.citation)}
              {play(exchange.text)}
            </article>
          )}
          {speech.available && (
            <div className={s.actions}>
              <Button
                variant="outline"
                disabled={!live && lock}
                onClick={() => {
                  if (live) return stop();
                  handsFree.current = true;
                  setLive(true);
                  cycle(messages);
                }}
              >
                {live ? 'End conversation' : 'Start hands-free'}
              </Button>
              {live && !speech.listening && (
                <Button
                  variant="outline"
                  onClick={() => {
                    stop();
                    handsFree.current = true;
                    setLive(true);
                    cycle(messages);
                  }}
                >
                  Interrupt
                </Button>
              )}
            </div>
          )}
          {preview && <p>{preview}</p>}
        </>
      )}
      {viva && !session && (
        <>
          <div className={s.fields}>
            <label>
              Questions
              <Dropdown
                label="Viva questions"
                value={count}
                options={['3', '5', '10']}
                onChange={setCount}
              />
            </label>
            <label>
              Starting level
              <Dropdown
                label="Starting level"
                value={difficulty}
                options={['easy', 'medium', 'hard']}
                onChange={setDifficulty}
              />
            </label>
          </div>
          <p>Answer one question at a time. Your score guides the next question and its difficulty.</p>
          <label className={s.check}>
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            Keep this text report for 30 days
          </label>
          <small>
            Otherwise, your viva text expires one hour after you start. You can delete it sooner.
          </small>
          <Button busy={busy} onClick={() => action('start')}>
            Start viva
          </Button>
          {loading ? (
            <Loader label="Loading viva sessions" />
          ) : (
            sessions.length > 0 && (
              <>
                <h3>Previous sessions</h3>
                {sessions.map((v) => (
                  <div key={v.id} className="between">
                    <button className="text-link" disabled={busy} onClick={() => open(v)}>
                      {v.complete
                        ? 'Report · ' + v.score + '%'
                        : 'Resume · ' + v.turns.length + '/' + v.count}{' '}
                      · Expires {new Date(v.expiresAt).toLocaleString()}
                    </button>
                    <Button
                      variant="ghost"
                      aria-label="Delete viva"
                      disabled={busy}
                      onClick={() => action('remove', v)}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                ))}
              </>
            )
          )}
        </>
      )}
      {viva && session && (
        <>
          <div className="between">
            <strong>
              {lang} · {session.turns.length}/{session.count} answered
            </strong>
            <Button disabled={busy} variant="ghost" onClick={() => open(null)}>
              All sessions
            </Button>
          </div>
          <progress value={session.turns.length} max={session.count} />
          {session.complete ? (
            <h2>Viva report · {session.score}%</h2>
          ) : session.question ? (
            <article>
              <small>
                Question {session.turns.length + 1} · {session.difficulty}
              </small>
              <h3>{session.question}</h3>
              {play(session.question)}
            </article>
          ) : (
            <Button busy={busy} onClick={() => action('next')}>
              Next question
              <ArrowRight size={16} />
            </Button>
          )}
          {(session.complete ? session.turns : session.question ? [] : [last]).map((t, i) => (
            <article key={i}>
              <div className="between">
                <strong>{t.topic}</strong>
                <strong>{t.score}/5</strong>
              </div>
              <p>{t.question}</p>
              <p>Your answer · {t.answer}</p>
              {t.uncertain && <small>AI estimate · check against the source.</small>}
              <ul>
                {t.feedback.map((f, j) => (
                  <li key={j}>{f}</li>
                ))}
              </ul>
              <p>{t.revision}</p>
              {source(t.citation)}
              {play(t.revision)}
            </article>
          ))}
        </>
      )}
      {canAnswer && (
        <>
          <textarea
            rows={3}
            maxLength={viva ? 4000 : 3500}
            aria-label={viva ? 'Viva answer' : 'Tutor question'}
            disabled={lock}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={viva ? 'Speak or type your answer…' : 'Speak or type your question…'}
          />
          {speech.listening && (
            <p role="status" className={s.listening}>
              {speech.interim || 'Listening…'}
            </p>
          )}
          <div className={s.actions}>
            {speech.available && !live && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  speech.listening
                    ? speech.stop()
                    : speech.listen(lang, (words) =>
                        setDraft((draft + ' ' + words).trim().slice(0, viva ? 4000 : 3500)),
                      )
                }
              >
                <Mic size={16} />
                {speech.listening ? 'Finish speaking' : 'Speak'}
              </Button>
            )}
            {!live && (
              <Button
                busy={busy}
                disabled={!draft.trim() || speech.listening}
                onClick={() => (viva ? action('answer') : send(draft))}
              >
                <Send size={16} />
                {viva ? 'Submit answer' : 'Ask tutor'}
              </Button>
            )}
            {busy && !viva && !live && (
              <Button variant="ghost" onClick={stop}>
                Cancel
              </Button>
            )}
          </div>
        </>
      )}
      {busy && live && <Loader label="Tutor responding" />}
      {speech.notice && <p role="status">{speech.notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
