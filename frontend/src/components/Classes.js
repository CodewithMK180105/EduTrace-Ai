'use client';
import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Users, Plus, Copy, ArrowRight } from 'lucide-react';
import { Button, Loader } from '@/components/ui/Button';
import { Access, useResource } from '@/components/ui/Workspace';
import Modal from '@/components/ui/Modal';
import api from '@/lib/api';

export function Code({ value }) {
  return (
    <Button
      variant="outline"
      aria-label={'Copy join code ' + value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success('Join code copied.');
        } catch {
          toast.error('Copy the code manually.');
        }
      }}
    >
      <Copy size={15} />
      {value}
    </Button>
  );
}
function ClassList({ role }) {
  const teacher = role === 'instructor';
  const { data, setData, error } = useResource('/classroom/' + role + '/my-classes');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const action = teacher ? 'Create class' : 'Join class';
  async function save(e) {
    e.preventDefault();
    const value = new FormData(e.currentTarget).get('value').trim();
    if (!value) return;
    setBusy(true);
    setNotice('');
    try {
      const res = await api.post(
        '/classroom/' + (teacher ? 'create' : 'join'),
        teacher ? { name: value } : { classCode: value },
      );
      setData({ ...data, classrooms: [...data.classrooms, res.data.classroom] });
      setOpen(false);
      toast.success(teacher ? 'Class created.' : 'Joined class.');
    } catch (err) {
      setNotice(err.response?.data?.message || 'Unable to save. Try again.');
    } finally {
      setBusy(false);
    }
  }
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <Loader />;
  return (
    <div className="narrow">
      <div className="between page-header">
        <div>
          <div className="eyebrow">
            <Users size={18} />
            {teacher ? 'Instructor' : 'Student'}
          </div>
          <h1 className="page-title">Classrooms</h1>
        </div>
        <Button
          onClick={() => {
            setNotice('');
            setOpen(true);
          }}
        >
          <Plus size={18} />
          {action}
        </Button>
      </div>
      {!data.classrooms.length && (
        <div className="empty">
          <Users />
          <h3>No classes yet</h3>
          <p>
            {teacher
              ? 'Create a class and share its code with your students.'
              : 'Ask your instructor for a class code to get started.'}
          </p>
        </div>
      )}
      {data.classrooms.map((c) => (
        <div className="list-row" key={c._id}>
          <div>
            <Link href={'/college/' + role + '/' + c._id}>
              <h3>{c.name}</h3>
            </Link>
            <small>
              {teacher ? c.students.length + ' students' : c.instructorId?.name} · {c.videos.length}{' '}
              lectures · {c.quizzes.length} assessments
            </small>
          </div>
          {teacher && <Code value={c.classCode} />}
          <Button variant="ghost" asChild>
            <Link href={'/college/' + role + '/' + c._id}>
              Open <ArrowRight size={16} />
            </Link>
          </Button>
        </div>
      ))}
      <Modal isOpen={open} onClose={() => setOpen(false)} title={action}>
        <form className="stack" onSubmit={save}>
          <label>
            {teacher ? 'Class name' : 'Join code'}
            <input
              name="value"
              required
              placeholder={
                teacher ? 'Introduction to data structures' : 'Enter the code from your instructor'
              }
            />
          </label>
          {notice && <p role="alert">{notice}</p>}
          <Button busy={busy}>{action}</Button>
        </form>
      </Modal>
    </div>
  );
}
export default function Classes({ role }) {
  return (
    <Access role={role}>
      <ClassList role={role} />
    </Access>
  );
}
