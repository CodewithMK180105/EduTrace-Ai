'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FileText, Video, Trash2, ArrowRight, Upload } from 'lucide-react';
import api from '@/lib/api';
import styles from './study.module.css';

export default function PersonalModeHome() {
  const router = useRouter();
  const [pdf, setPdf] = useState(false);
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [items, setItems] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/personal/history').then(({ data }) => setItems(data.videos))
      .catch(() => { setItems([]); setError('Unable to load your library. Check your sign-in.'); });
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (pdf && (!file || file.size > 8 * 1024 * 1024)) return setError('Choose a PDF up to 8 MB.');
    setStatus(pdf ? 'Uploading PDF…' : 'Getting captions from SerpApi…');
    try {
      const { data } = pdf
        ? await api.post('/personal/pdf', file, {
            headers: { 'Content-Type': 'application/pdf' },
            params: { title: file.name.replace(/\.pdf$/i, '') },
            onUploadProgress: ({ progress }) => {
              if (progress === 1) setStatus('Extracting pages and chapters…');
            }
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
    if (!confirm('Delete this material, its chats, quizzes and attempts?')) return;
    try {
      await api.delete('/personal/video/' + item._id);
      setItems(prev => prev.filter(entry => entry._id !== item._id));
    } catch { setError('Could not delete this material. Check the service and try again.'); }
  }

  return <main className={styles.library}>
    <h1 className="page-title">Personal learning</h1>
    <p className="page-description">Study an entire lecture or book, or choose a section to focus on.</p>
    <form className={'glass-panel ' + styles.block} onSubmit={submit}>
      <div className={styles.row}>
        {[false, true].map(value => <button key={String(value)} type="button" disabled={!!status}
          className={'btn ' + (pdf === value ? 'btn-primary' : 'btn-secondary')} aria-pressed={pdf === value}
          onClick={() => { setPdf(value); setFile(null); setError(''); }}>
          {value ? <FileText size={16}/> : <Video size={16}/>} {value ? 'PDF document' : 'YouTube lecture'}
        </button>)}
      </div>
      {pdf ? <>
        <label className={styles.drop}><Upload size={21}/> {file?.name || 'Choose a PDF'}
          <input required type="file" accept=".pdf,application/pdf" onChange={e => setFile(e.target.files[0])}/>
        </label>
        <small>Text-based PDFs up to 8 MB and 500 pages. Scans require OCR first. Study requests send selected text to Gemini.</small>
      </> : <input className="input-field" type="url" required aria-label="YouTube URL"
        placeholder="Paste a YouTube link with available captions" value={url} onChange={e => setUrl(e.target.value)}/>}
      <button disabled={!!status} className="btn btn-primary" aria-live="polite">
        {status || (pdf ? 'Upload and read' : 'Open lecture')} <ArrowRight size={16}/>
      </button>
      {error && <p role="alert" style={{color:'var(--danger)'}}>{error}</p>}
    </form>
    <h2>Your library</h2>
    {items === null ? <p>Loading…</p> : !items.length ? <p>Added documents and lectures will appear here.</p> :
      items.map(item => <div key={item._id} className={'glass-card ' + styles.entry}>
        <Link href={'/personal/video/' + item._id}>
          {item.sourceType === 'pdf' ? <FileText/> : <Video/>}
          <span>{item.title}<small>{item.pageCount ? item.pageCount + ' pages' : 'YouTube'} · {new Date(item.createdAt).toLocaleDateString()}</small></span>
        </Link>
        <button type="button" aria-label={'Delete ' + item.title} className="btn btn-secondary" onClick={() => remove(item)}><Trash2 size={16}/></button>
      </div>)}
  </main>;
}
