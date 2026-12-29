'use client';
import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { ArrowRight, BookOpen, Eye, EyeOff } from 'lucide-react';
import student from '../../public/student.png';

function PasswordField({ name, label, register, mismatch }) {
  const [visible, setVisible] = useState(false);
  const confirmation = name === 'confirmPassword';
  return (
    <div>
      <label htmlFor={name}>{label}</label>
      <div className="password">
        <input
          id={name}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={register ? 'new-password' : 'current-password'}
          minLength={register && !confirmation ? 8 : undefined}
          placeholder={confirmation ? 'Re-enter your password' : register ? 'At least 8 characters' : 'Your password'}
          aria-invalid={mismatch || undefined}
          aria-describedby={mismatch ? 'password-mismatch' : undefined}
          required
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={(visible ? 'Hide ' : 'Show ') + (confirmation ? 'password confirmation' : 'password')}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </Button>
      </div>
      {mismatch && <p role="alert" id="password-mismatch">Passwords do not match.</p>}
    </div>
  );
}

export default function AuthForm({ register = false }) {
  const { login, signup } = useAuth();
  const [role, setRole] = useState('student');
  const [mismatch, setMismatch] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('role') === 'instructor') setRole('instructor');
  }, []);
  async function submit(event) {
    event.preventDefault();
    const { confirmPassword, ...values } = Object.fromEntries(new FormData(event.currentTarget));
    if (register && values.password !== confirmPassword) {
      setError('');
      setMismatch(true);
      event.currentTarget.elements.confirmPassword.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (register) await signup({ ...values, role });
      else await login(values.email, values.password);
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout animate-fade-in">
      <form className="stack" onSubmit={submit} onInput={event => {
        if (error) setError('');
        if (mismatch) {
          const { password, confirmPassword } = event.currentTarget.elements;
          setMismatch(password.value !== confirmPassword.value);
        }
      }}>
        <div>
          <div className="eyebrow">
            <BookOpen size={17} />
            EduTrace
          </div>
          <h1 className="page-title">{register ? 'Create account' : 'Welcome back'}</h1>
          <p>{register ? 'Choose how you’ll use EduTrace.' : 'Log in to continue studying.'}</p>
        </div>
        {register && (
          <>
            <div className="segmented">
              {['student', 'instructor'].map((v) => (
                <button type="button" key={v} onClick={() => setRole(v)} aria-pressed={role === v}>
                  {v === 'student' ? 'Student' : 'Instructor'}
                </button>
              ))}
            </div>
            <label>
              Full name
              <input name="name" autoComplete="name" required placeholder="Your full name" />
            </label>
          </>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="email" placeholder="you@example.com" required />
        </label>
        <PasswordField name="password" label="Password" register={register} />
        {register && <PasswordField name="confirmPassword" label="Confirm password" register mismatch={mismatch} />}
        {error && <p role="alert">{error}</p>}
        <Button busy={busy}>
          {register ? 'Create account' : 'Log in'}
          <ArrowRight size={17} />
        </Button>
        <p>
          {register ? 'Already registered?' : 'New to EduTrace?'}{' '}
          <Link className="text-link" href={register ? '/auth/login' : '/auth/signup'}>
            {register ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      </form>
      <aside>
        <Image src={student} alt="" priority sizes="45vw" />
      </aside>
    </div>
  );
}
