'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Trophy, ArrowLeft, Coins, Download, FileText } from 'lucide-react';
import api from '@/lib/api';
import { useCoins } from '@/context/CoinsContext';
import s from '../../../study.module.css';

export default function QuizResultsPage() {
  const { quizId } = useParams();
  const searchParams = useSearchParams();
  const attemptId = searchParams.get('attemptId');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const { fetchCoins } = useCoins();
  const downloadButtonRef = useRef(null);

  useEffect(() => {
    if (!attemptId) {
      setError('No attempt ID provided');
      return;
    }

    const fetchResults = async () => {
      try {
        const res = await api.get(`/quiz/${quizId}/results/${attemptId}`);
        if(res.data.success) {
           setResults(res.data.results);
           // Update coins in Navbar
           fetchCoins();
        }
      } catch (err) {
        console.error(err);
        setError('Failed to load results');
      }
    };
    fetchResults();
  }, [quizId, attemptId, fetchCoins]);

  const extractStartTime = (timestamp) => {
    if (!timestamp) return '';
    
    // Handle range format "MM:SS-MM:SS" or "H:MM:SS-H:MM:SS"
    if (timestamp.includes('-')) {
      return timestamp.split('-')[0].trim();
    }
    
    // Handle single timestamp format
    return timestamp;
  };

  const handleDownload = async () => {
    const button = downloadButtonRef.current;
    button.disabled = true;
    try {
      const { data } = await api.get('/quiz/' + quizId + '/download/' + attemptId, { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = 'Assessment-' + attemptId + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch { alert('Unable to download report. Please retry.'); }
    finally { button.disabled = false; }
  };

  if (error) return <div style={{ textAlign: 'center', marginTop: '4rem', color: 'var(--danger)' }}>{error}</div>;

  if (!results) return <div style={{ textAlign: 'center', marginTop: '4rem' }}>Loading Results...</div>;

  return (
    <div className="animate-fade-in" style={{ maxWidth: '800px', margin: '0 auto' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', gap: '1rem', flexWrap: 'wrap' }}>
        <Link href={results.classroomId ? '/college/student/' + results.classroomId : '/personal/video/' + results.videoId} className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
          <ArrowLeft size={16} /> Back to material
        </Link>
        <button ref={downloadButtonRef} onClick={handleDownload} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1.25rem', fontSize: '0.85rem' }}>
          <Download size={16} /> Download PDF
        </button>
      </div>

      {/* Big Score Card */}
      <div className="glass-card" style={{ textAlign: 'center', padding: '3rem 2rem', marginBottom: '3rem', position: 'relative', overflow: 'hidden' }}>
        {results.totalScore >= 50 && (
          <div style={{ position: 'absolute', top: '-50px', right: '-50px', opacity: 0.1, color: 'var(--success)' }}>
            <Trophy size={300} />
          </div>
        )}
        <h1 style={{ fontSize: '1.5rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>{results.classroomId && results.written.some(q => q.uncertain && !q.review) ? 'Provisional score' : 'Assessment complete'}</h1>
        <div style={{ fontSize: '5rem', fontWeight: '800', lineHeight: 1, fontFamily: 'var(--font-display)', marginBottom: '1.5rem', 
                      color: results.totalScore >= 50 ? 'var(--success)' : 'var(--danger)' }}>
          {results.totalScore}%
        </div>
        
        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '2rem', background: 'var(--bg-tertiary)', padding: '1rem 2rem', borderRadius: 'var(--radius-full)' }}>
          {!!results.detailedResults.length && <>
          <div>
             <span style={{ display: 'block', fontSize: '1.5rem', fontWeight: 'bold' }}>{results.correctAnswers}</span>
             <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MCQs correct</span>
          </div>
          <div style={{ width: '1px', background: 'var(--border-color)', height: '30px' }}></div>
          <div>
             <span style={{ display: 'block', fontSize: '1.5rem', fontWeight: 'bold' }}>{results.incorrectAnswers}</span>
             <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MCQs missed</span>
          </div>
          <div style={{ width: '1px', background: 'var(--border-color)', height: '30px' }}></div>
          </>}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: results.coinsEarned >= 0 ? 'var(--coin-gold)' : 'var(--danger)' }}>
             <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '1.5rem', fontWeight: 'bold' }}>
               <Coins size={20} /> {results.coinsEarned >= 0 ? `+${results.coinsEarned}` : results.coinsEarned}
             </span>
             <span style={{ fontSize: '0.8rem' }}>Coins</span>
          </div>
        </div>
      </div>

      <section className={'glass-panel ' + s.block}>
        <h2>Section marks</h2>
        {results.sections.map(row => <p key={row.name}>{row.name} · {row.score} / {row.max}</p>)}
        <h3>Topic accuracy</h3>
        {results.topics.map(row => <p key={row.name}>{row.name} · {Math.round(100 * row.score / row.max)}%</p>)}
      </section>
      {results.written.map(q => <section key={q.questionId} className={'glass-panel ' + s.block}>
        <strong>{q.kind} · {q.score} / {q.maxMarks} marks</strong>
        <h3>{q.question}</h3>
        <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{q.answer || 'Unanswered'}</p>
        {q.review ? <strong>Instructor decision · {q.review.feedback}</strong> :
          q.uncertain && <strong>{results.classroomId ? 'Provisional mark awaiting instructor review' : 'Uncertain estimate. Check your answer against the source.'}</strong>}
        <h4>AI marking breakdown</h4>
        {q.criteria.map((c,i) => <div key={i}><b>{c.score}/{c.marks} · {c.description}</b><p>{c.feedback}</p></div>)}
        <p><strong>Revise</strong> · {q.revision}</p>
        <blockquote>{q.sourceTimestamp.transcriptExcerpt}</blockquote>
        {results.classroomId ? <small>Video at {q.sourceTimestamp.startTime}s</small> :
          <Link href={'/personal/video/' + results.videoId + (q.sourceTimestamp.pageNumber ?
            '?page=' + q.sourceTimestamp.pageNumber : '?t=' + q.sourceTimestamp.startTime)}>
            {q.sourceTimestamp.pageNumber ? 'Page ' + q.sourceTimestamp.pageNumber : 'Video at ' + q.sourceTimestamp.startTime + 's'} →</Link>}
      </section>)}
      {/* Detailed Review */}
      {!!results.detailedResults.length && <h2>Multiple choice · {results.mcqMarks} marks each</h2>}
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {results.detailedResults.map((item, idx) => (
          <div key={idx} className="glass-card question-card" style={{ borderLeft: `4px solid ${item.isCorrect ? 'var(--success)' : 'var(--danger)'}`, position: 'relative' }}>
            {/* Confidence Badge */}
            <div style={{ position: 'absolute', top: '1rem', right: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-end' }}>
              <span 
                className={`badge ${item.confidence === 'High' ? 'badge-success' : item.confidence === 'Low' ? 'badge-danger' : 'badge-warning'}`} 
                style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}
              >
                {item.confidence || 'Medium'}
              </span>
              {item.topic && (
                <span className="badge badge-purple" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {item.topic}
                </span>
              )}
            </div>
            
            <div style={{ paddingRight: '6rem', marginBottom: '1.5rem' }}>
              <h3 style={{ fontSize: '1.1rem', lineHeight: 1.4, fontWeight: '600' }}>
                <span style={{ color: 'var(--text-secondary)', marginRight: '0.5rem' }}>Q{idx + 1}.</span>
                {item.question}
              </h3>
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.5rem', background: 'var(--bg-tertiary)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
              <div>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.4rem', textTransform: 'uppercase', fontWeight: 'bold' }}>Your Answer</p>
                <p style={{ fontWeight: '600', fontSize: '1.05rem', color: item.isCorrect ? 'var(--success)' : 'var(--danger)' }}>
                  {item.selectedAnswer === 'No option selected' ? 'No option selected' : item.selectedAnswer + '. ' + (item.options?.find(o => o.label === item.selectedAnswer)?.text || '')}
                </p>
              </div>
              <div>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.4rem', textTransform: 'uppercase', fontWeight: 'bold' }}>Correct Answer</p>
                <p style={{ fontWeight: '600', fontSize: '1.05rem', color: 'var(--success)' }}>{item.correctAnswer}. {item.options?.find(o => o.label === item.correctAnswer)?.text}</p>
              </div>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <FileText size={14} /> Explanation
                </p>
                <div style={{ fontSize: '0.95rem', lineHeight: 1.6, background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
                  {item.explanation}
                </div>
              </div>

              {/* Study material Section */}
              {item.youtubevideotitle && (
                <div>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    📹 Study material
                  </p>
                  <div style={{ fontSize: '0.9rem', lineHeight: 1.6, background: 'rgba(139, 92, 246, 0.05)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid rgba(139, 92, 246, 0.2)', color: 'var(--text-secondary)' }}>
                    <div>
                      <strong>Source</strong> {item.youtubevideotitle}
                    </div>
                    {extractStartTime(item.exacttimestamp) && (
                      <div>
                        <strong>Timestamp:</strong> {extractStartTime(item.exacttimestamp)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {item.sourceTimestamp?.transcriptExcerpt && (
                <div>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontWeight: '700' }}>
                    📎 Source excerpt
                  </p>
                  <div style={{ fontSize: '0.9rem', lineHeight: 1.6, fontStyle: 'italic', background: 'rgba(59, 130, 246, 0.05)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid rgba(59, 130, 246, 0.2)', color: 'var(--text-secondary)' }}>
                    "{item.sourceTimestamp.transcriptExcerpt}"
                  </div>
                </div>
              )}
            </div>
            
            {item.sourceTimestamp?.pageNumber && <Link className="btn btn-secondary"
              href={'/personal/video/' + results.videoId + '?page=' + item.sourceTimestamp.pageNumber}>
              Review page {item.sourceTimestamp.pageNumber}
            </Link>}
            {!results.classroomId && results.sourceType !== 'pdf' && (item.exacttimestamp || item.sourceTimestamp) && (
              <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
                 <span 
                   className="badge badge-blue" 
                   style={{ cursor: 'pointer', padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                   onClick={() => {
                     // Use exacttimestamp if available, otherwise fallback to sourceTimestamp
                     const timestamp = extractStartTime(item.exacttimestamp) || '';
                     let youtubeUrl = '';
                     
                     if (results.youtubeUrl) {
                       // Extract video ID from YouTube URL or use the stored youtubeVideoId
                       const videoId = results.youtubeVideoId || 
                         results.youtubeUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/)?.[1];
                       
                       if (videoId && timestamp) {
                         // Convert timestamp format "MM:SS" to seconds for YouTube t parameter
                         const timeParts = timestamp.split(':');
                         let seconds = 0;
                         if (timeParts.length === 2) {
                           seconds = parseInt(timeParts[0]) * 60 + parseInt(timeParts[1]);
                         }
                         
                         // Create YouTube URL with timestamp
                         youtubeUrl = `https://www.youtube.com/watch?v=${videoId}&t=${seconds}`;
                       } else if (videoId) {
                         youtubeUrl = `https://www.youtube.com/watch?v=${videoId}`;
                       }
                     }
                     
                     // Open YouTube video in new tab
                     if (youtubeUrl) {
                       window.open(youtubeUrl, '_blank');
                     } else {
                       // Fallback: redirect to local video page
                       window.open(`${window.location.origin}/personal/video/${results.videoId}?t=${timestamp}`, '_blank');
                     }
                   }}
                 >
                   Watch Concept in Video ({extractStartTime(item.exacttimestamp) || '0:00'})
                 </span>
              </div>
            )}
          </div>
        ))}
      </div>

    </div>
  );
}
