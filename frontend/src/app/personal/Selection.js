'use client';
import { useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import s from './study.module.css';

function format(seconds) {
  const value = Math.round(seconds * 1000);
  const parts = [Math.floor(value / 3600000), Math.floor(value / 60000) % 60, Math.floor(value / 1000) % 60];
  return parts.map(n => String(n).padStart(2, '0')).join(':') +
    (value % 1000 ? '.' + String(value % 1000).padStart(3, '0') : '');
}

function seconds(label) {
  const parts = label.split(':');
  if (!/^(?:\d+:){0,2}\d+(?:\.\d{1,3})?$/.test(label) || parts.slice(1).some(n => Number(n) >= 60)) return NaN;
  return parts.reduce((sum, part) => sum * 60 + Number(part), 0);
}

export function Interval({ segments, onChange, seek }) {
  const max = Math.ceil(Math.max(0, ...segments.map(row => row.endTime)));
  const [from, setFrom] = useState('00:00:00');
  const [to, setTo] = useState(format(max));
  const [anchor, setAnchor] = useState(null);
  const [error, setError] = useState('');
  function update(a, b) {
    setFrom(a);
    setTo(b);
    const start = seconds(a), end = seconds(b);
    const valid = start >= 0 && start < end && end <= max &&
      segments.some(r => r.startTime >= start && r.startTime < end && r.endTime <= end);
    setError(valid ? '' : 'Choose an interval with at least one complete caption.');
    onChange(!valid ? false : start === 0 && end === max ? null : { start, end });
  }
  if (!max) return <p>No timed captions available.</p>;
  return <section className={'glass-panel ' + s.block}>
    <div className={s.row}><h3>Study interval</h3>
      <button className="btn btn-secondary" onClick={() => { update(format(0), format(max)); setAnchor(null); }}>Full lecture</button>
    </div>
    <div className={s.row}>
      <label>Start<input value={from} onChange={e => update(e.target.value, to)}/>
        <input type="range" min="0" max={max} value={seconds(from) || 0} aria-label="Start time" onChange={e => update(format(+e.target.value), to)}/></label>
      <label>End<input value={to} onChange={e => update(from, e.target.value)}/>
        <input type="range" min="0" max={max} value={seconds(to) || 0} aria-label="End time" onChange={e => update(from, format(+e.target.value))}/></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <details>
      <summary style={{cursor:'pointer'}}>Select from transcript</summary>
      <small>{anchor === null ? 'Choose the first caption, then the last.' : 'Choose the last caption.'} Only complete captions are included.</small>
      <div className={s.cues}>{segments.map((row, i) =>
        <button key={i} aria-pressed={row.startTime >= seconds(from) && row.endTime <= seconds(to)}
          onClick={() => {
            const first = segments[Math.min(anchor ?? i, i)];
            const last = segments[Math.max(anchor ?? i, i)];
            update(format(first.startTime), format(last.endTime));
            setAnchor(anchor === null ? i : null);
            seek(first.startTime);
          }}><strong>{format(row.startTime)}</strong>{row.text}</button>)}</div>
    </details>
  </section>;
}

function pageList(value, max) {
  const pages = new Set();
  for (const piece of value.split(',')) {
    const match = piece.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return [];
    const first = +match[1], last = +(match[2] || match[1]);
    if (first < 1 || first > last || last > max) return [];
    for (let i = first; i <= last; i++) pages.add(i);
  }
  return [...pages].sort((a,b) => a-b);
}

export function Reader({ source, page, setPage, onChange }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState('');
  const [passage, setPassage] = useState('');
  const [notice, setNotice] = useState('');
  const text = useRef(null);
  const n = source.pageCount;
  const rows = source.transcript.segments;
  const current = rows.find(r => r.pageNumber === page);
  useEffect(() => {
    const controller = new AbortController();
    let file;
    api.get('/personal/pdf/' + source._id + '/file', { responseType: 'blob', signal: controller.signal })
      .then(res => { file = URL.createObjectURL(res.data); setUrl(file); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (file) URL.revokeObjectURL(file); };
  }, [source._id]);

  function choose(value) {
    setRange(value);
    setPassage('');
    const pages = pageList(value, n);
    const valid = pages.some(p => rows[p - 1]?.text?.trim());
    setNotice(!value || valid ? '' : 'Enter readable pages between 1 and ' + n + '.');
    onChange(!value ? null : valid ? { pages } : false);
    if (valid) setPage(pages[0]);
  }
  function highlight() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !text.current.contains(selection.getRangeAt(0).commonAncestorContainer)) return;
    const value = selection.toString().trim();
    if (!value || !current.text.includes(value)) return;
    setPassage(value);
    setRange(String(page));
    setNotice('');
    onChange({ pages: [page], passage: value });
  }
  return <>
    <section className={'glass-panel ' + s.block}>
      <div className={s.row}><h3>Study pages</h3>
        <button className="btn btn-secondary" onClick={() => choose('')}>Entire PDF</button>
        <button className="btn btn-secondary" onClick={() => choose(String(page))}>Page {page} only</button>
      </div>
      <input aria-label="Page selection" placeholder={'All ' + n + ' pages · e.g. 2, 5-8, 12'} value={range}
        onChange={e => choose(e.target.value)}/>
      {source.chapters?.length > 0 && <select aria-label="Select chapter" value="" onChange={e => choose(e.target.value)}>
        <option value="" disabled>Choose a chapter</option>
        {source.chapters.map(c => <option key={c.start} value={c.start + '-' + c.end}>{c.title} · pp. {c.start}–{c.end}</option>)}
      </select>}
      {notice && <p role="alert">{notice}</p>}
      {passage && <small>Selected passage · page {range} · {passage.length} characters</small>}
    </section>
    <section className={'glass-panel ' + s.block}>
      <div className={s.row}>
        <button className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {n}</span>
        <button className="btn btn-secondary" disabled={page >= n} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      <small>Highlight a passage in the text below to study just that passage.</small>
      <div className={s.text} key={page} ref={text} tabIndex={0} onMouseUp={highlight} onTouchEnd={highlight} onKeyUp={highlight}>
        {current?.text || 'This page has no selectable text. Scanned pages require OCR.'}
      </div>
      {failed ? <p>Original PDF unavailable. The extracted text is still readable.</p> :
        url && <iframe className={s.reader} title={source.title} key={page} src={url + '#page=' + page}/>}
    </section>
  </>;
}
