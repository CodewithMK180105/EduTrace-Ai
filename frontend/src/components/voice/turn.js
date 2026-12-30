import Cookies from 'js-cookie';
import api from '@/lib/api';

export async function tutorTurn(body, preview, signal) {
  const fallback = async () => (await api.post('/personal/voice/tutor', body, { signal })).data;
  if (!window.WebSocket) return fallback();
  const url = new URL(
    api.defaults.baseURL.replace(/\/$/, '') + '/personal/voice/live',
    window.location.origin,
  );
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    let sent = false;
    const abort = () => {
      socket.close();
      reject(new Error('Interrupted'));
    };
    const timeout = setTimeout(() => socket.close(), 8000);
    signal.addEventListener('abort', abort, { once: true });
    socket.onopen = () => {
      clearTimeout(timeout);
      if (signal.aborted) return;
      sent = true;
      socket.send(
        JSON.stringify({ ...body, token: Cookies.get('token') || localStorage.getItem('accessToken') }),
      );
    };
    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.preview) preview(data.preview);
      if (data.result) resolve(data.result);
      if (data.error) reject(new Error(data.error));
    };
    socket.onclose = () => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      if (signal.aborted) return;
      if (!sent) resolve(fallback());
      else reject(new Error('Connection interrupted. Your question is ready to retry.'));
    };
  });
}
