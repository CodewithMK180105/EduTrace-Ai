'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, Video } from 'lucide-react';
import { Button, DotWave } from '@/components/ui/Button';
import api from '@/lib/api';
import styles from './study.module.css';

const Reader = dynamic(() => import('./PdfPage'), { ssr: false, loading: () => <DotWave /> });
const Cover = dynamic(() => import('./PdfPage').then(m => m.Cover), { ssr: false });

export function MaterialCover({ item }) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  if (item.sourceType === 'pdf') return <PdfCover id={item._id} />;
  const src = /^[A-Za-z0-9_-]{11}$/.test(item.youtubeVideoId)
    ? 'https://img.youtube.com/vi/' + item.youtubeVideoId + '/mqdefault.jpg'
    : item.thumbnail?.startsWith('https://img.youtube.com/') && item.thumbnail;
  return <span className={styles.cover + ' material-frame'} aria-hidden="true">
    {!src || broken ? <Video /> : <>
      {!loaded && <DotWave />}
      <img src={src} loading="lazy" alt="" onLoad={()=>setLoaded(true)} onError={()=>setBroken(true)} />
    </>}
  </span>;
}

function PdfCover({ id }) {
  const [ready, setReady] = useState(false);
  const box = useRef(null);
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let src;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      api.get('/personal/pdf/' + id + '/file', { responseType: 'blob', signal: controller.signal })
        .then(({ data }) => {
          if (controller.signal.aborted) return;
          src = URL.createObjectURL(data);
          setUrl(src);
        })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    });
    observer.observe(box.current);
    return () => {
      controller.abort();
      observer.disconnect();
      if (src) URL.revokeObjectURL(src);
    };
  }, [id]);
  return (
    <span ref={box} className={styles.cover + ' material-frame'} aria-hidden="true">
      {failed ? <FileText /> : url && <Cover file={url} onReady={() => setReady(true)} onFailure={() => setFailed(true)} />}
      {!failed && !ready && <DotWave />}
    </span>
  );
}

export function UploadPreview({ file }) {
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [failed, setFailed] = useState(false);
  if (file.size > 8388608) return <p role="alert">Choose a PDF up to 8 MB.</p>;
  if (failed) return <p role="alert">Preview unavailable. Choose a readable, unlocked PDF.</p>;
  return (
    <section aria-label="Upload preview" className={styles.preview}>
      <div className="between">
        <strong>Preview</strong>
        <small>{Math.max(1, Math.round(file.size / 1024))} KB</small>
        <div className="actions">
          <Button type="button" size="icon" variant="outline" aria-label="Previous preview page"
            disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17}/></Button>
          <span aria-live="polite">{pages ? page + ' / ' + pages : '...'}</span>
          <Button type="button" size="icon" variant="outline" aria-label="Next preview page"
            disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={17}/></Button>
        </div>
      </div>
      <Reader url={file} page={page} zoom={100} onPages={setPages} onFailure={() => setFailed(true)} />
      {pages > 500 && <p role="alert">Choose a PDF with up to 500 pages.</p>}
    </section>
  );
}
