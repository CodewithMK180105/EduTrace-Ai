'use client';
import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import { DotWave } from '@/components/ui/Button';
import s from './study.module.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export default function PdfPage({ url, page, zoom, onFailure, onPages }) {
  const container = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    container.current.scrollTo(0, 0);
  }, [page]);

  return (
    <div ref={container} className={s.canvas} tabIndex={0} aria-label="PDF preview">
      <Document onLoadSuccess={({ numPages }) => onPages?.(numPages)} onPassword={onPages ? onFailure : undefined} file={url} loading={<DotWave />} onLoadError={onFailure}>
        {width > 0 && (
          <Page
            key={page}
            pageNumber={page}
            width={width}
            scale={zoom / 100}
            devicePixelRatio={Math.min(2, window.devicePixelRatio || 1)}
            renderAnnotationLayer={false}
            loading={<DotWave />}
            onRenderError={onFailure}
            onLoadError={onFailure}
          />
        )}
      </Document>
    </div>
  );
}

export function Cover({ file, onFailure, onReady }) {
  return (
    <Document file={file} loading={null} onPassword={onFailure} onLoadError={onFailure} error={null}>
      <Page pageNumber={1} onRenderSuccess={onReady} width={112} renderTextLayer={false} renderAnnotationLayer={false}
        loading={null} onLoadError={onFailure} onRenderError={onFailure} />
    </Document>
  );
}
