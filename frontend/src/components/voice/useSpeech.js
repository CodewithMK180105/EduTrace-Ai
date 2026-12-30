import { useEffect, useRef, useState } from 'react';

export const languages = {
  English: 'en-US',
  Spanish: 'es-ES',
  French: 'fr-FR',
  German: 'de-DE',
  Portuguese: 'pt-BR',
};

export function useSpeech() {
  const [available, setAvailable] = useState(false);
  const [playback, setPlayback] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interim, setInterim] = useState('');
  const [notice, setNotice] = useState('');
  const mic = useRef(null);
  const voice = useRef(null);
  const timer = useRef(null);

  function silence() {
    if (voice.current) {
      voice.current = null;
      window.speechSynthesis?.cancel();
    }
    setSpeaking(false);
  }
  function reset() {
    const active = mic.current;
    mic.current = null;
    active?.abort();
    clearTimeout(timer.current);
    setListening(false);
    setInterim('');
    silence();
  }
  useEffect(() => {
    setAvailable(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    setPlayback(Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance));
    return reset;
  }, []);

  function speak(text, language, after) {
    silence();
    if (!playback || !text) {
      after?.();
      return;
    }
    const parts = text.match(/[\s\S]{1,180}(?:\s|$)|[\s\S]{1,180}/g) || [];
    const next = () => {
      if (!parts.length) {
        voice.current = null;
        setSpeaking(false);
        after?.();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(parts.shift());
      utterance.lang = languages[language];
      voice.current = utterance;
      utterance.onend = () => {
        if (voice.current === utterance) next();
      };
      utterance.onerror = () => {
        if (voice.current !== utterance) return;
        voice.current = null;
        setSpeaking(false);
        setNotice('Playback unavailable. Read the text below.');
        after?.();
      };
      window.speechSynthesis.speak(utterance);
    };
    setSpeaking(true);
    next();
  }

  function listen(language, done, failed) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition || mic.current) return;
    silence();
    setNotice('');
    setInterim('');
    const rec = new Recognition();
    mic.current = rec;
    rec.lang = languages[language];
    rec.interimResults = true;
    rec.continuous = false;
    let words = '';
    const fail = (message) => {
      if (mic.current !== rec) return;
      reset();
      setNotice(message);
      failed?.();
    };
    rec.onresult = (e) => {
      if (mic.current !== rec) return;
      const results = Array.from(e.results);
      words = results
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript)
        .join(' ')
        .trim();
      setInterim(results.map((r) => r[0].transcript).join(' '));
    };
    rec.onerror = (e) =>
      fail(
        ['not-allowed', 'service-not-allowed'].includes(e.error)
          ? 'Microphone access denied. Allow it in browser settings or type below.'
          : 'Could not recognize speech. Try again or type below.',
      );
    rec.onend = () => {
      if (mic.current !== rec) return;
      if (!words) {
        fail('No speech detected. Try again or type below.');
        return;
      }
      clearTimeout(timer.current);
      mic.current = null;
      setListening(false);
      setInterim('');
      done(words);
    };
    try {
      setListening(true);
      rec.start();
      if (mic.current !== rec) return;
      timer.current = setTimeout(() => {
        if (mic.current === rec) rec.stop();
      }, 60000);
    } catch {
      fail('Microphone unavailable. Type below.');
    }
  }
  return {
    available,
    playback,
    notice,
    interim,
    listening,
    speaking,
    listen,
    speak,
    silence,
    reset,
    stop: () => mic.current?.stop(),
  };
}
