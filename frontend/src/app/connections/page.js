'use client';
import { useState } from 'react';
import s from './workspace.module.css';
import GoogleWorkspace from './GoogleWorkspace';
import Link from 'next/link';
import { KeyRound, Unplug } from 'lucide-react';
import { Access, useResource } from '@/components/ui/Workspace';
import { Button, Loader } from '@/components/ui/Button';
import { useInterface } from '@/components/ui/Interface';
import api from '@/lib/api';

const permissions = {
  materials: 'Search personal and classroom materials and read summaries',
  progress: 'View results, progress, weak topics and review cards',
  create: 'Save personal quizzes and study plans using your generation quota',
};

function Connections() {
  const { data, setData, error } = useResource('/mcp/grants');
  const { ask } = useInterface();
  const [busy,setBusy] = useState('');
  const [issue,setIssue] = useState('');
  const [issued,setIssued] = useState(null);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <Loader />;
  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const scopes = values.getAll('scope');
    const name = values.get('name').trim();
    if (!scopes.length || !name) return setIssue('Name your assistant and select at least one permission.');
    setBusy('new');
    setIssue('');
    try {
      const {data:result} = await api.post('/mcp/grants',{name,scopes});
      setData({grants:[result.grant,...data.grants]});
      setIssued(result);
      form.reset();
    } catch {
      setIssue('Unable to create the key. Please try again.');
    } finally { setBusy(''); }
  }
  async function revoke(grant) {
    if (!await ask({title:'Revoke access?',text:grant.name+' will lose access on its next request.',action:'Revoke access',danger:true})) return;
    setBusy(grant._id);
    setIssue('');
    try {
      await api.delete('/mcp/grants/'+grant._id);
      setData({grants:data.grants.filter(item=>item._id!==grant._id)});
      if(issued?.grant._id===grant._id) setIssued(null);
    } catch {setIssue('Could not revoke access. Refresh and check the connection.');}
    finally {setBusy('');}
  }

  return <div className={s.container}>
    <Link href="/profile" className="eyebrow">My profile</Link>
    <h1 className="page-title">Connections</h1>
    <GoogleWorkspace/>
    <details className={s.keys} open><summary>Assistant keys</summary><div className="stack">
    <p>Connect a trusted MCP assistant for 30 days. It can access the data you select without asking again.</p>
    {issued ? <section className="stack" role="status">
      <h2>Connect {issued.grant.name}</h2>
      <p>Choose Streamable HTTP in your assistant. Save this key now. It only appears once. Keep it out of chats and URLs.</p>
      <label>Server URL<input readOnly value={api.getUri({url:'/mcp'})} onFocus={e=>e.target.select()}/></label>
      <label>Bearer token<input type="text" autoComplete="off" spellCheck={false} readOnly value={issued.token} onFocus={e=>e.target.select()}/></label>
      <Button onClick={()=>setIssued(null)}>Done</Button>
    </section> : <form className="stack" onSubmit={create}>
      <label>Assistant name<input name="name" required maxLength={60} placeholder="Study assistant"/></label>
      <h2>Permissions</h2>
      {Object.entries(permissions).map(([scope,label])=><label key={scope}>
        <input type="checkbox" name="scope" value={scope}/> {label}
      </label>)}
      <div><Button busy={busy==='new'} disabled={!!busy}><KeyRound size={16}/>Create key</Button></div>
    </form>}
    {issue && <p role="alert">{issue}</p>}
    <h2>Active connections</h2>
    {!data.grants.length && <p>No assistants have access.</p>}
    {data.grants.map(grant=><div className="list-row" key={grant._id}>
      <div><strong>{grant.name}</strong><br/><small>{grant.scopes.join(' · ')} · Expires {new Date(grant.expiresAt).toLocaleDateString()}</small></div>
      <Button variant="outline" busy={busy===grant._id} disabled={!!busy} onClick={()=>revoke(grant)}><Unplug size={16}/>Revoke</Button>
    </div>)}
    </div></details>
  </div>;
}

export default function Page(){
  return <Access role="student"><Connections/></Access>;
}
