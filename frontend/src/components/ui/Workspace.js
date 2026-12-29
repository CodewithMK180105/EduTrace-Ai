'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { useCoins } from '@/context/CoinsContext';
import api from '@/lib/api';
import { Loader } from './Button';

export function useResource(url) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setData(null);
    setError('');
    api
      .get(url, { signal: controller.signal })
      .then((res) => setData(res.data))
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err.response?.data?.message || 'Unable to load this page. Please refresh.');
      });
    return () => controller.abort();
  }, [url]);
  return { data, setData, error };
}

export function Access({ role, children }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace('/auth/login');
    else if (user && role && role !== user.role) router.replace('/dashboard');
  }, [loading, user, role, router]);
  return loading || !user || (role && role !== user.role) ? <Loader /> : children;
}

export function Stats({ user, profile }) {
  const { coins } = useCoins();
  return (
    <div className="stats">
      <div>
        <small>{profile ? 'Coins earned' : 'Coin balance'}</small>
        <strong>{profile ? (user.totalCoinsEarned ?? coins) : coins}</strong>
      </div>
      <div>
        <small>Assessments completed</small>
        <strong>{user.quizzesTaken || 0}</strong>
      </div>
      <div>
        <small>Average score</small>
        <strong>{user.quizzesTaken ? Math.round(user.averageScore || 0) + '%' : '—'}</strong>
      </div>
    </div>
  );
}
