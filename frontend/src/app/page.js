'use client';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowLeft,
  CirclePlay,
  PenLine,
  MessagesSquare,
  Files,
  ListChecks,
  ChartNoAxesColumn,
  Sparkles,
  Plus,
  BookOpen,
  Play,
  Check,
  Send,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Brand } from '@/components/layout/Navbar';
import { useAuth } from '@/context/AuthContext';
import student from '../../public/student.png';
import s from './page.module.css';

const tools = [
  [Files, 'Smart summaries', 'Pull out the key ideas from a lecture or chapter.'],
  [MessagesSquare, 'AI study tutor', 'Ask follow-ups and jump to the source.'],
  [ListChecks, 'Custom quizzes', 'Mix multiple choice and written questions.'],
  [ChartNoAxesColumn, 'Progress reports', 'See your marks and what to review next.'],
];
const steps = [
  [
    'Pick your material',
    'Open a captioned YouTube video or upload a text PDF. Choose a time range, pages or a highlighted passage.',
  ],
  [
    'Explore the ideas',
    'Read a summary or ask a question. Follow the citation back to the exact moment or page.',
  ],
  [
    'Check your understanding',
    'Practise at your own pace or set a timer. Review the marks and feedback for each answer.',
  ],
];
const faq = [
  [
    'What materials can I use?',
    'Use a YouTube video with available captions or a text-based PDF up to 8 MB and 500 pages. Scanned documents need text recognition first.',
  ],
  [
    'Can I study one part of a lecture?',
    'Yes. Set a start and end time or select captions. For a PDF, choose pages, a chapter or a passage. Your summary, chat and assessment use that selection.',
  ],
  [
    'How are written answers graded?',
    'Each question has its own marking criteria. You can earn partial marks and see feedback for each one. Instructors can review and adjust classroom grades.',
  ],
  [
    'Can I use EduTrace with a class?',
    'Instructors create classrooms and share a join code. Students use the code to access published assessments and review their work.',
  ],
];
function Reveal({ children }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={false}
      whileInView={reduced ? {} : { y: [18, 0], opacity: [0.55, 1] }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.55 }}
    >
      {children}
    </motion.div>
  );
}
export default function Home() {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState('');
  const href = user ? '/dashboard' : '/auth/signup';
  const start = user ? 'Open dashboard' : 'Start learning';
  return (
    <div className={s.home}>
      <section className={s.hero}>
        <div className={s.copy}>
          <div className="eyebrow">
            <Sparkles size={18} /> AI study companion
          </div>
          <h1>
            Turn lectures
            <br />
            into interactive
            <br />
            <em>study sessions.</em>
          </h1>
          <p>
            Bring a YouTube video or PDF. Get clear summaries, ask questions and practise with quizzes
            built from your material.
          </p>
          <div className="actions">
            <Button asChild size="lg">
              <Link href={href}>
                {start}
                <ArrowRight size={19} />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <a href="#how">
                <CirclePlay size={22} /> How it works
              </a>
            </Button>
          </div>
        </div>
        <div className={s.art}>
          <Image
            src={student}
            alt="Student taking notes while watching a lecture"
            priority
            sizes="(max-width:760px) 95vw, 53vw"
          />
        </div>
      </section>
      <section id="features" className={s.band} aria-label="Features">
        <div>
          {tools.map(([Icon, title, text]) => (
            <article key={title}>
              <Icon size={27} />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className={s.how} id="how">
        <div>
          <div className="eyebrow">
            <BookOpen size={18} /> How it works
          </div>
          <h2>
            One lesson, <em>three steps.</em>
          </h2>
          {steps.map(([name, desc], i) => (
            <button key={name} className={s.step} aria-pressed={step === i} onClick={() => setStep(i)}>
              <span>0{i + 1}</span>
              <span>
                <strong>{name}</strong>
                {step === i && <span className={s.desc}>{desc}</span>}
              </span>
              <ArrowRight size={18} />
            </button>
          ))}
        </div>
        <div className={s.paper} aria-label="Interactive study example">
          <div className={s.sheet} key={step} aria-live="polite">
            <small>Computer science · Sample lesson</small>
            <h3>How queues work</h3>
            {step === 0 ? (
              <>
                <div className={s.player}>
                  <Play fill="currentColor" />
                  <span>02:15 – 04:30</span>
                </div>
                <p>A queue processes items in the order they arrive. Think of a line at a café.</p>
              </>
            ) : step === 1 ? (
              <>
                <strong>Which item leaves first?</strong>
                <p>The oldest item leaves first. If you add A, then B, the first removal gives you A.</p>
                <small>Source · 02:15</small>
              </>
            ) : (
              <>
                <p>A enters a queue before B. Which leaves first?</p>
                {['A', 'B'].map((v) => (
                  <Button
                    variant={choice === v ? 'default' : 'outline'}
                    key={v}
                    onClick={() => setChoice(v)}
                  >
                    Item {v}
                  </Button>
                ))}
                {choice && (
                  <p>
                    {choice === 'A'
                      ? 'Correct. A arrived first.'
                      : 'Try again. Think about arrival order.'}
                  </p>
                )}
              </>
            )}
          </div>
          <div className={s.controls}>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Previous example"
              onClick={() => setStep((step + 2) % 3)}
            >
              <ArrowLeft />
            </Button>
            {step + 1} / 3
            <Button
              size="icon"
              variant="ghost"
              aria-label="Next example"
              onClick={() => setStep((step + 1) % 3)}
            >
              <ArrowRight />
            </Button>
          </div>
        </div>
      </section>
      <Reveal>
        <section className={s.classroom}>
          <div>
            <div className="eyebrow">
              <PenLine size={17} /> For instructors
            </div>
            <h2>
              Teach with <em>your material.</em>
            </h2>
            <p>
              Share a classroom code, publish assessments and review written answers alongside the
              marking criteria.
            </p>
            <Button asChild>
              <Link href={user ? '/college/' + user.role : '/auth/signup?role=instructor'}>
                {user ? 'My classes' : 'Create an instructor account'}
                <ArrowRight size={18} />
              </Link>
            </Button>
          </div>
          <div className={s.flight} aria-hidden="true">
            <svg viewBox="0 0 350 160">
              <path
                d="M6 132 Q170 95 134 41 C92 -22 36 145 251 66 L330 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="6 6"
              />
            </svg>
            <Send size={46} className={s.plane} />
            <BookOpen size={55} />
            <Check size={25} />
          </div>
        </section>
      </Reveal>
      <section className={s.faq} id="faq">
        <h2>
          Common <em>questions.</em>
        </h2>
        <div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={20} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className={s.footer}>
        <Brand />
        <a href="#how">How it works</a>
        <a href="#features">Features</a>
        <Link href={href}>{start} →</Link>
      </footer>
    </div>
  );
}
