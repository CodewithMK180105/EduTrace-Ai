'use client';

import { createContext, useContext, useState, useEffect } from 'react';
import api from '@/lib/api';
import Cookies from 'js-cookie';
import { useRouter } from 'next/navigation';

const AuthContext = createContext({});

// Expiry is a startup shortcut only. The server always verifies the signature.
function expired(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload));
    return Number.isFinite(exp) && exp * 1000 <= Date.now();
  } catch { return true; }
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = Cookies.get('token') || localStorage.getItem('accessToken');
    if (!token || expired(token)) {
      if (token) handleClearAuth();
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const current = () => !controller.signal.aborted &&
      (Cookies.get('token') || localStorage.getItem('accessToken')) === token;
    api.get('/auth/me', { signal: controller.signal }).then(({ data }) => {
      if (!current()) return;
      if (!data.success) return handleClearAuth();
      if (!Cookies.get('token')) Cookies.set('token', token, { expires: 7, path: '/' });
      localStorage.setItem('accessToken', token);
      setUser(data.user);
    }).catch(error => {
      if (!current()) return;
      if (error.response?.status === 401) handleClearAuth();
      else console.warn('Session check unavailable. Refresh to retry.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  const login = async (email, password) => {
    try {
      const res = await api.post('/auth/login', { email, password });
      if (res.data.success) {
        const token = res.data.token;
        setLoading(false);
        // Set both for redundancy and to satisfy user requirement
        Cookies.set('token', token, { expires: 7, path: '/' });
        localStorage.setItem('accessToken', token);
        setUser(res.data.user);
        router.push('/dashboard');
        return true;
      }
    } catch (error) {
      throw error.connectionMessage || error.response?.data?.message || 'Login failed';
    }
  };

  const signup = async (userData) => {
    try {
      const res = await api.post('/auth/signup', userData);
      if (res.data.success) {
        const token = res.data.token;
        setLoading(false);
        Cookies.set('token', token, { expires: 7, path: '/' });
        localStorage.setItem('accessToken', token);
        setUser(res.data.user);
        router.push('/dashboard');
        return true;
      }
    } catch (error) {
      throw error.connectionMessage || error.response?.data?.message || 'Signup failed';
    }
  };

  const handleClearAuth = () => {
    Cookies.remove('token', { path: '/' });
    localStorage.removeItem('accessToken');
    setUser(null);
  };

  const logout = () => {
    handleClearAuth();
    router.push('/auth/login');
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
