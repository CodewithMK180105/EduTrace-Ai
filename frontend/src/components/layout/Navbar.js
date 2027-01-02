'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Library, MessagesSquare, Users, ClipboardList, Gift, Target, Plug, BookOpen, ArrowUpRight, Menu, X, LogOut, Coins } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCoins } from '@/context/CoinsContext';
import { ThemeToggle } from '@/components/ui/Interface';
import { Button } from '@/components/ui/Button';

export function Brand() {
  return (
    <Link href="/" className="brand">
      <span>
        <BookOpen size={23} strokeWidth={2.3} />
      </span>
      EduTrace
    </Link>
  );
}

const icons = { Dashboard: LayoutDashboard, Library, 'Ask AI': MessagesSquare,
  Classes: Users, Results: ClipboardList, Rewards: Gift, Learning: Target, Connections: Plug };

function NavIcon({ name }) {
  const Icon = icons[name];
  return Icon ? <Icon size={18} aria-hidden="true" /> : null;
}

export default function Navbar() {
  const { user, logout, loading } = useAuth();
  const { coins } = useCoins();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState('/');
  useEffect(() => {
    if (path !== '/' || user) return;
    const update = () => {
      const active = ['features', 'how', 'faq']
        .filter((id) => {
          const node = document.getElementById(id);
          return node && node.getBoundingClientRect().top <= window.innerHeight * 0.45;
        })
        .pop();
      setSection(active ? '/#' + active : '/');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [path, user]);
  useEffect(() => {
    setOpen(false);
  }, [path]);
  const links = user
    ? [
        ['Dashboard', '/dashboard'],
        ...(user.role === 'student'
          ? [
              ['Library', '/personal'],
              ['Ask AI', '/doubt-solver'],
              ['Learning', '/learning'],
            ]
          : []),
        ['Classes', '/college/' + user.role],
        ['Results', '/results'],
        ['Rewards', '/store'],
        ...(user.role === 'student' ? [['Connections', '/connections']] : []),
      ]
    : [
        ['Overview', '/'],
        ['How it works', '/#how'],
        ['Features', '/#features'],
        ['FAQ', '/#faq'],
      ];
  return (
    <header
      className={user && path !== '/' ? 'topbar signed-nav' : 'topbar'}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <nav className="navbar" aria-label="Main navigation">
        <Brand />
        <div id="navigation" className={'nav-links ' + (open ? 'open' : '')}>
          {links.map(([name, href]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={
                (
                  path === '/'
                    ? section === href
                    : path === href || (href !== '/' && path.startsWith(href + '/'))
                )
                  ? 'active'
                  : ''
              }
            >
              <NavIcon name={name} />{name}
            </Link>
          ))}
          {user ? (
            <button className="mobile-link" onClick={logout}>
              Sign out
            </button>
          ) : (
            <Link className="mobile-link" href="/auth/login">
              Log in
            </Link>
          )}
        </div>
        <div className="nav-actions">
          <ThemeToggle />
          {loading ? (
            <span className="nav-skeleton" />
          ) : user ? (
            <>
              <Link className="balance" href="/store">
                <Coins size={17} />
                {coins}
              </Link>
              <Link href="/profile" className="avatar" aria-label="My profile">
                {user.name?.slice(0, 1)}
              </Link>
              <Button
                size="icon"
                variant="ghost"
                className="desktop"
                onClick={logout}
                aria-label="Sign out"
              >
                <LogOut size={18} />
              </Button>
            </>
          ) : (
            <>
              <Link className="login-link desktop" href="/auth/login">
                Log in
              </Link>
              <Button asChild>
                <Link href="/auth/signup">
                  Get started <ArrowUpRight size={17} />
                </Link>
              </Button>
            </>
          )}
          <Button
            className="menu"
            variant="ghost"
            size="icon"
            aria-expanded={open}
            aria-controls="navigation"
            aria-label="Toggle menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </nav>
    </header>
  );
}
