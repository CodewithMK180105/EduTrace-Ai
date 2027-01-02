'use client';
import Link from 'next/link';
import Charts from './Charts';
import { MaterialCover } from '../personal/PdfPreview';
import { ArrowRight, BookOpen, Users, MessagesSquare, Gift, ClipboardList, Target } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button, Loader } from '@/components/ui/Button';
import { Access, useResource, Stats } from '@/components/ui/Workspace';

function Overview() {
  const { user } = useAuth();
  const account = useResource('/auth/me');
  const student = user.role === 'student';
  const { data, error } = useResource(
    student ? '/personal/history' : '/classroom/instructor/my-classes',
  );
  const items = student ? data?.videos : data?.classrooms;
  const target = student ? '/personal' : '/college/instructor';
  return (
    <div className="animate-fade-in overview">
      <div className="between page-header">
        <div>
          <div className="eyebrow">Dashboard</div>
          <h1 className="page-title">Welcome back, {user.name.split(' ')[0]}</h1>
        </div>
        <Button asChild>
          <Link href={target}>
            {student ? 'Add material' : 'Manage classes'}
            <ArrowRight size={18} />
          </Link>
        </Button>
      </div>
      {account.data ? (
        <Stats user={account.data.user} />
      ) : account.error ? (
        <p role="alert">{account.error}</p>
      ) : (
        <Loader label="Loading progress" />
      )}
      <div className="workspace">
        <section>
          <div className="between">
            <h2>{student ? 'Recent material' : 'Your classes'}</h2>
            <Link className="text-link" href={target}>
              View all
            </Link>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : !items ? (
            <Loader />
          ) : !items.length ? (
            <div className="empty">
              <BookOpen />
              <h3>{student ? 'Start your library' : 'Create your first class'}</h3>
              <p>
                {student
                  ? 'Add a PDF or YouTube lecture to start your first study session.'
                  : 'Invite students with a class code and publish your first assessment.'}
              </p>
              <Link className="text-link" href={target}>
                {student ? 'Open library' : 'Open classes'} →
              </Link>
            </div>
          ) : (
            items.slice(0, 6).map((item) => (
              <Link
                className="list-row"
                key={item._id}
                href={target + (student ? '/video/' : '/') + item._id}
              >
                {student ? <MaterialCover item={item} /> : <Users />}
                <div>
                  <strong>{item.title || item.name}</strong>
                  <small>
                    {student
                      ? (item.pageCount ? item.pageCount + ' pages | ' : '') + new Date(item.createdAt).toLocaleDateString()
                      : item.students.length + ' students'}
                  </small>
                </div>
                <ArrowRight size={18} />
              </Link>
            ))
          )}
        </section>
        <aside className="side">
          {student && <Charts />}
          <h3>Quick links</h3>
          {student && (
            <Link className="list-row" href="/learning">
              <Target /> My learning
              <ArrowRight size={18} />
            </Link>
          )}
          <Link className="list-row" href="/results">
            <ClipboardList /> Past results
          </Link>
          <Link className="list-row" href={'/college/' + user.role}>
            <Users />
            Classrooms
          </Link>
          {student && (
            <Link className="list-row" href="/doubt-solver">
              <MessagesSquare />
              Ask about a lecture
            </Link>
          )}
          <Link className="list-row" href="/store">
            <Gift />
            Rewards
          </Link>
        </aside>
      </div>
    </div>
  );
}
export default function Dashboard() {
  return (
    <Access>
      <Overview />
    </Access>
  );
}
