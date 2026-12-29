'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FileText, Video, Trash2, ArrowRight, Upload } from 'lucide-react';
import { Loader, Button } from '@/components/ui/Button';
import { useInterface } from '@/components/ui/Interface';
import { Access } from '@/components/ui/Workspace';
import api from '@/lib/api';
import styles from './study.module.css';

export default function Library() {
  return (
    <Access>
      <PersonalModeHome />
    </Access>
  );
}

function PersonalModeHome() {
  const { ask } = useInterface();
  const router = useRouter();
  const [pdf, setPdf] = useState(false);
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [items, setItems] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/personal/history')
      .then(({ data }) => setItems(data.videos))
      .catch(() => {
        setItems([]);
        setError('Unable to load your library. Check your sign-in.');
      });
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (pdf && (!file || file.size > 8 * 1024 * 1024)) return setError('Choose a PDF up to 8 MB.');
    setStatus(pdf ? 'Uploading PDF…' : 'Fetching captions…');
    try {
      const { data } = pdf
        ? await api.post('/personal/pdf', file, {
            headers: { 'Content-Type': 'application/pdf' },
            params: { title: file.name.replace(/\.pdf$/i, '') },
            onUploadProgress: ({ progress }) => {
              if (progress === 1) setStatus('Extracting pages and chapters…');
            },
          })
        : await api.post('/personal/video', { youtubeUrl: url.trim() });
      setStatus('Opening your material…');
      router.push('/personal/video/' + (data.source || data.video)._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not add the material. Try again.');
      setStatus('');
    }
  }

  async function remove(item) {
    if (
      !(await ask({
        title: 'Delete material?',
        text: 'This permanently removes ' + item.title + ' and its chats, assessments and attempts.',
        action: 'Delete',
        danger: true,
      }))
    )
      return;
    try {
      await api.delete('/personal/video/' + item._id);
      setItems((prev) => prev.filter((entry) => entry._id !== item._id));
    } catch {
      setError('Could not delete this material. Check the service and try again.');
    }
  }

  return (
    <div className="narrow">
      <div className="page-header">
        <div className="eyebrow">Personal learning</div>
        <h1 className="page-title">My library</h1>
        <p>Open a lecture or PDF, then choose the part you want to study.</p>
      </div>
      <form className="library-input stack" onSubmit={submit}>
        <div className="segmented">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              disabled={!!status}
              aria-pressed={pdf === value}
              onClick={() => {
                setPdf(value);
                setFile(null);
                setError('');
              }}
            >
              {value ? <FileText size={16} /> : <Video size={16} />}{' '}
              {value ? 'PDF document' : 'YouTube lecture'}
            </button>
          ))}
        </div>
        <div className={pdf ? 'stack' : 'actions'}>
          {pdf ? (
            <>
              <label className={styles.drop}>
                <Upload size={21} /> {file?.name || 'Choose a PDF'}
                <input
                  required
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => setFile(e.target.files[0])}
                />
              </label>
              <small>
                Text-based PDFs up to 8 MB and 500 pages. Scans require OCR first. Study requests send
                selected text to Gemini.
              </small>
            </>
          ) : (
            <input
              className="input-field"
              type="url"
              required
              aria-label="YouTube URL"
              placeholder="Paste a YouTube link with available captions"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}
          <Button busy={!!status} aria-live="polite">
            {status || (pdf ? 'Upload and read' : 'Open lecture')} <ArrowRight size={16} />
          </Button>
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
      </form>
      <h2>Study material</h2>
      {items === null ? (
        <Loader />
      ) : !items.length ? (
        <p>Added documents and lectures will appear here.</p>
      ) : (
        items.map((item) => (
          <div key={item._id} className="list-row">
            <Link
              className="actions"
              style={{ flex: 1, flexWrap: 'nowrap' }}
              href={'/personal/video/' + item._id}
            >
              {item.sourceType === 'pdf' ? (
                <FileText />
              ) : item.thumbnail?.startsWith('https://img.youtube.com/') ? (
                <img src={item.thumbnail} alt="" />
              ) : (
                <Video />
              )}
              <span>
                {item.title}
                <small>
                  {item.pageCount ? item.pageCount + ' pages' : 'YouTube'} ·{' '}
                  {new Date(item.createdAt).toLocaleDateString()}
                </small>
              </span>
            </Link>
            <button
              type="button"
              aria-label={'Delete ' + item.title}
              className="btn btn-secondary"
              onClick={() => remove(item)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
