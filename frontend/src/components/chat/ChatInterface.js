'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, BookOpen, MessagesSquare, Clock } from 'lucide-react';
import { Button, Loader } from '@/components/ui/Button';
import api from '@/lib/api';

export default function ChatInterface({ videoId, selection, onPage }) {
  return <LectureChat key={videoId} videoId={videoId} selection={selection} onPage={onPage} />;
}

function LectureChat({ videoId, selection, onPage }) {
  const [historyError, setHistoryError] = useState(false);
  const [messages, setMessages] = useState([]);
  const [preview, setPreview] = useState('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [sessionId, setSessionId] = useState(null);
  const [youtubeVideoId, setYoutubeVideoId] = useState(null);
  const messagesEndRef = useRef(null);

  const convertTimestampToSeconds = (timestamp) => {
    if (!timestamp || typeof timestamp !== 'string') return 0;

    const parts = timestamp.split(':');
    if (parts.length === 3) {
      // HH:MM:SS format
      const hours = parseInt(parts[0]) || 0;
      const minutes = parseInt(parts[1]) || 0;
      const seconds = parseInt(parts[2]) || 0;
      return hours * 3600 + minutes * 60 + seconds;
    } else if (parts.length === 2) {
      // MM:SS format
      const minutes = parseInt(parts[0]) || 0;
      const seconds = parseInt(parts[1]) || 0;
      return minutes * 60 + seconds;
    } else {
      // Invalid format
      return 0;
    }
  };

  const extractAllTimestamps = (timestampRange) => {
    if (!timestampRange) return [];

    // Split by comma to get multiple ranges
    const ranges = timestampRange.split(',').map((range) => range.trim());
    // Extract start times from each range
    return ranges.map((range) => {
      const startTime = range.split('-')[0].trim();
      const seconds = convertTimestampToSeconds(startTime);

      return {
        display: startTime,
        seconds: seconds,
      };
    });
  };

  const scrollToBottom = () => {
    const list = messagesEndRef.current?.parentElement;
    list?.scrollTo({ top: list.scrollHeight });
  };

  useEffect(() => {
    if (!videoId) return;
    const controller = new AbortController();
    api
      .post('/chat/' + videoId + '/history', { selection }, { signal: controller.signal })
      .then(({ data }) => {
        const latest = data.sessions[0];
        setYoutubeVideoId(data.youtubeVideoId);
        setSessionId(latest?._id || null);
        setMessages(latest?.messages || []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [videoId, selection]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, historyLoading, preview]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || historyLoading || loading || !videoId) return;

    const userQuestion = input.trim();
    setInput('');
    setLoading(true);

    // Optimistically add user message
    const tempUserMsg = { role: 'user', content: userQuestion, timestamp: new Date() };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const { data } = await api.post(
        '/chat/' + videoId,
        {
          question: userQuestion,
          selection,
          sessionId,
        },
        {
          adapter: 'fetch',
          responseType: 'stream',
          headers: { Accept: 'application/x-ndjson' },
        },
      );
      const reader = data.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) throw new Error('Incomplete chat response');
        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.error) throw Object.assign(new Error(), { chatMessage: event.error });
          if (event.preview) setPreview(event.preview);
          if (event.success) {
            setSessionId(event.sessionId);
            setMessages((prev) => [...prev, event.response]);
            return;
          }
        }
      }
    } catch (error) {
      let detail = error.response?.data;
      if (detail?.getReader) {
        try {
          detail = await new Response(detail).json();
        } catch {
          detail = null;
        }
      }
      const message =
        error.response?.status === 401
          ? 'Session expired. Sign in again.'
          : detail?.message || error.chatMessage || 'Could not complete the answer. Please retry.';
      setInput(userQuestion);
      setMessages((prev) => [
        ...prev.filter((m) => m !== tempUserMsg),
        {
          role: 'assistant',
          shortAnswer: 'Unable to answer',
          mainAnswer: message,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setPreview('');
      setLoading(false);
    }
  };

  return (
    <section className="chat">
      <header className="actions">
        <MessagesSquare size={20} />
        <h3>Study chat</h3>
      </header>
      <div className="messages" role="log">
        {historyLoading ? (
          <Loader label="Loading conversation" />
        ) : (
          !messages.length && (
            <p>
              {historyError
                ? 'Unable to load earlier messages. Refresh to retry.'
                : 'What would you like to understand better?'}
            </p>
          )
        )}
        {messages.map((msg, i) => (
          <article key={i} className={msg.role === 'user' ? 'question' : 'answer'}>
            <small>
              {msg.role === 'user' ? 'You' : 'EduTrace'} ·{' '}
              {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </small>
            {msg.shortAnswer && <strong>{msg.shortAnswer}</strong>}
            <p>{msg.content || msg.mainAnswer}</p>
            {!!msg.evidence?.length && (
              <details>
                <summary>
                  <BookOpen size={15} /> Source{' '}
                  {msg.confidenceLevel && ' · ' + msg.confidenceLevel + ' confidence'}
                </summary>
                {msg.youtubeVideoTitle && <small>{msg.youtubeVideoTitle}</small>}
                {msg.evidence.map((ev, n) => (
                  <div key={n}>
                    <blockquote>{ev.transcriptExcerpt}</blockquote>
                    {ev.pageNumber && onPage && (
                      <button className="text-link" onClick={() => onPage(ev.pageNumber)}>
                        Page {ev.pageNumber}
                      </button>
                    )}
                  </div>
                ))}
                {msg.timestampRange &&
                  youtubeVideoId &&
                  extractAllTimestamps(msg.timestampRange).map((ts, n) => (
                    <a
                      key={n}
                      target="_blank"
                      rel="noreferrer"
                      className="text-link"
                      href={
                        'https://www.youtube.com/watch?v=' +
                        encodeURIComponent(youtubeVideoId) +
                        '&t=' +
                        ts.seconds +
                        's'
                      }
                    >
                      <Clock size={15} /> {ts.display}{' '}
                    </a>
                  ))}
              </details>
            )}
          </article>
        ))}
        {loading && (
          <div role="status" className="answer">
            {preview || (
              <>
                <span className="agent-orbit" aria-hidden="true" /> Checking your material<span className="typing-dots" aria-hidden="true"><i/><i/><i/></span>
              </>
            )}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
      <form onSubmit={handleSend} className="composer">
        <input
          aria-label="Question"
          placeholder="Ask about this material…"
          value={input}
          maxLength={4000}
          onChange={(e) => setInput(e.target.value)}
          disabled={historyLoading || loading || !videoId}
        />
        <Button
          size="icon"
          aria-label="Send question"
          disabled={historyLoading || loading || !input.trim() || !videoId}
        >
          <Send size={17} />
        </Button>
      </form>
    </section>
  );
}
