'use client';
import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import { Loader } from '@/components/ui/Button';
import s from './study.module.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export default function PdfPage({ url, page, zoom, onFailure }) {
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
      <Document file={url} loading={<Loader label="Opening PDF" />} onLoadError={onFailure}>
        {width > 0 && (
          <Page
            key={page}
            pageNumber={page}
            width={width}
            scale={zoom / 100}
            devicePixelRatio={Math.min(2, window.devicePixelRatio || 1)}
            renderAnnotationLayer={false}
            loading={<Loader label="Rendering page" />}
            onRenderError={onFailure}
            onLoadError={onFailure}
          />
        )}
      </Document>
    </div>
  );
}
