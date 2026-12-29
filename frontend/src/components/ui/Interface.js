'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { Moon, Sun } from 'lucide-react';
import Modal from './Modal';
import { Button } from './Button';

const Interface = createContext(null);
export const useInterface = () => useContext(Interface);

export function InterfaceProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === 'dark'), []);
  function toggle() {
    const update = () => {
      const theme = dark ? 'light' : 'dark';
      document.documentElement.dataset.theme = theme;
      setDark(!dark);
      try {
        localStorage.setItem('edu-theme', theme);
      } catch {}
    };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      document.startViewTransition(update);
    else update();
  }
  function ask(options) {
    return new Promise((resolve) => setDialog({ ...options, resolve }));
  }
  function finish(answer) {
    dialog?.resolve(answer);
    setDialog(null);
  }
  return (
    <Interface.Provider value={{ ask, toggle, dark }}>
      {children}
      <Toaster position="bottom-right" theme={dark ? 'dark' : 'light'} closeButton />
      <Modal title={dialog?.title} isOpen={!!dialog} onClose={() => finish(false)}>
        <p>{dialog?.text}</p>
        <div className="actions end">
          <Button variant="outline" onClick={() => finish(false)}>
            Cancel
          </Button>
          <Button variant={dialog?.danger ? 'destructive' : 'default'} onClick={() => finish(true)}>
            {dialog?.action}
          </Button>
        </div>
      </Modal>
    </Interface.Provider>
  );
}

export function ThemeToggle() {
  const { dark, toggle } = useInterface();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={dark ? 'Use light theme' : 'Use dark theme'}
    >
      <Sun className="sun" size={20} />
      <Moon className="moon" size={19} />
    </Button>
  );
}
