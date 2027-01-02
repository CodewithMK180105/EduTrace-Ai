'use client';
import { useEffect, useState } from 'react';
import s from './workspace.module.css';
import { CalendarPlus, FileDown, FileText, Search, Unplug } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button, Loader } from '@/components/ui/Button';
import { useInterface } from '@/components/ui/Interface';
import api from '@/lib/api';

const root = '/integrations/google';
const sessionKey = 'edutrace.google.verifier';

export default function GoogleWorkspace() {
  const router = useRouter();
  const { ask } = useInterface();
  const [status,setStatus] = useState(null);
  const [busy,setBusy] = useState('');
  const [message,setMessage] = useState('');
  const [files,setFiles] = useState(null);
  const [prefix,setPrefix] = useState('');
  const [mine,setMine] = useState(false);

  useEffect(()=>{
    const state = new URLSearchParams(window.location.hash.slice(1)).get('google');
    if (state) {
      window.history.replaceState(null,'',window.location.pathname);
      const verifier = sessionStorage.getItem(sessionKey);
      sessionStorage.removeItem(sessionKey);
      setBusy('finish');
      (async()=>{
        try {
          if (!verifier || state==='failed') throw Error();
          await api.post(root+'/finish',{state,verifier});
          setMessage('Google connected. Check the permissions below.');
        } catch {
          setMessage('Connection was cancelled or expired. Please try again.');
        } finally {
          setBusy('');
          await refresh();
        }
      })();
    } else refresh();
  },[]);

  async function refresh(){
    try { setStatus((await api.get(root)).data); }
    catch { setMessage('Could not load Google settings.'); }
  }
  async function run(action,task){
    setMessage('');
    setBusy(action);
    try { await task(); }
    catch(error){
      setMessage(action==='schedule' ? 'Could not confirm the event. Check your calendar before retrying.' :
        error.response?.data?.message || 'Unable to complete the request. Check your Google connection.');
    } finally { setBusy(''); }
  }
  function connect(e){
    e.preventDefault();
    const scopes = new FormData(e.currentTarget).getAll('scope');
    if (!scopes.length) return setMessage('Choose at least one permission.');
    run('connect',async()=>{
      const {data} = await api.post(root+'/connect',{scopes});
      sessionStorage.setItem(sessionKey,data.verifier);
      window.location.assign(data.url);
    });
  }
  function disconnect(){
    run('disconnect',async()=>{
      if (!await ask({title:'Disconnect Google?',text:'Imported PDFs and existing calendar events will remain.',action:'Disconnect',danger:true})) return;
      const {data} = await api.delete(root);
      setFiles(null);
      await refresh();
      setMessage(data.revoked?'Google disconnected.':'Local access removed. Revoke EduTrace in your Google account permissions too.');
    });
  }
  function browse(tokens = [], filters = {prefix: prefix.trim(), mine: mine ? 'yes' : 'no'}) {
    run('files', async () => {
      const params = {...filters, pageToken: tokens.at(-1)};
      const {data} = await api.get(root + '/files', {params});
      setFiles({...data, tokens, filters});
    });
  }
  function importFile(file){
    run(file.id,async()=>{
      if (!await ask({title:'Import PDF?',text:'Save “'+file.name+'” to your private library and index the text for study.',action:'Import PDF'})) return;
      const {data} = await api.post(root+'/import',{id:file.id});
      router.push('/personal/video/'+data.source._id);
    });
  }
  function schedule(e){
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const start = new Date(values.get('start'));
    if (start<=new Date()) return setMessage('Choose a future time.');
    run('schedule',async()=>{
      const {data} = await api.post(root+'/preview',{title:values.get('title'),start:start.toISOString(),minutes:Number(values.get('minutes'))});
      const when = new Date(data.start).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'long'});
      if (!await ask({title:'Add to your primary calendar?',text:'“'+data.title+'” on '+when+' for '+data.minutes+' minutes.',action:'Add event'})) return;
      await api.post(root+'/confirm',{id:data.id,confirmed:true});
      form.reset();
      setMessage('Revision session added to Google Calendar.');
    });
  }

  const scopes = status?.scopes || [];
  return <section className={s.workspace} aria-label="Google Workspace">
    <h2>Google Workspace</h2>
    {message && <p role="status">{message}</p>}
    {(!status && !message || busy==='finish') && <Loader/>}
    {status && !status.configured && <p>Google integration is unavailable on this server.</p>}
    {status?.configured && !scopes.length && busy!=='finish' &&
      <form className="stack" onSubmit={connect}>
        <p>Choose what EduTrace can access. During testing, sign in with an approved Google test account. If Google shows 403, ask the project owner to check the test-user list.</p>
        <label><input type="checkbox" name="scope" value="drive"/> Drive · Read files to browse and import PDFs</label>
        <label><input type="checkbox" name="scope" value="calendar"/> Calendar · Manage events on calendars you own to add revision sessions</label>
        <div><Button disabled={!!busy} busy={busy==='connect'}>Connect Google</Button></div>
      </form>}
    {!!scopes.length && <div className="between">
      <strong>Connected · {scopes.map(s=>s==='drive'?'Drive':'Calendar').join(' and ')}</strong>
      <Button variant="outline" disabled={!!busy} busy={busy==='disconnect'} onClick={disconnect}><Unplug size={16}/>Disconnect</Button>
    </div>}
    <div className={scopes.length === 2 ? s.columns : s.single}>
    {status?.configured && scopes.includes('drive') && <div className={s.drive}>
      <div className="between">
        <h3>Drive PDFs</h3>
        <label><input type="checkbox" checked={mine} disabled={!!busy}
          onChange={e => {
            setMine(e.target.checked);
            browse([], {prefix: prefix.trim(), mine: e.target.checked ? 'yes' : 'no'});
          }}/> Owned by me</label>
      </div>
      <form className={s.search} onSubmit={e => { e.preventDefault(); if (!busy) browse(); }}>
        <input type="search" aria-label="Search Drive PDFs" placeholder="Start of filename" maxLength={150}
          value={prefix} onChange={e => setPrefix(e.target.value)} />
        <Button type="submit" disabled={!!busy} busy={busy==='files'}>
          <Search size={15}/>{prefix.trim() ? 'Search' : files ? 'Refresh' : 'Browse PDFs'}
        </Button>
      </form>
      <small>Newest uploads first · Import up to 8 MB</small>
      {files && <>
        <div className={s.results} key={JSON.stringify([files.filters,files.tokens.length])}
          role="region" aria-label="Drive results" tabIndex={0}>
          {!files.files.length && <p role="status">No PDFs here. Check the filename or connected account.</p>}
          {files.files.map(file => <div className={s.row} key={file.id}>
            <FileText size={18} aria-hidden="true"/>
            <div>
              <div className={s.filename} title={file.name}>{file.name}</div>
              <small>{file.ownedByMe === false ? 'Shared' : 'PDF'}
                {file.size && ' · ' + (Number(file.size) < 1048576
                  ? Math.ceil(file.size / 1024) + ' KB'
                  : (file.size / 1048576).toFixed(1) + ' MB')}</small>
            </div>
            {Number(file.size)>8388608 ? <small>Over 8 MB</small> :
              <Button variant="outline" disabled={!!busy} busy={busy===file.id}
                onClick={()=>importFile(file)}><FileDown size={15}/>Import</Button>}
          </div>)}
        </div>
        <div className="between">
          <small role="status">Page {files.tokens.length+1} · {files.files.length} PDFs
            {files.filters.prefix && ' · ' + files.filters.prefix}</small>
          <div className="actions">
            {!!files.tokens.length && <Button variant="outline" disabled={!!busy}
              onClick={()=>browse(files.tokens.slice(0,-1),files.filters)}>Previous</Button>}
            {files.nextPageToken && <Button variant="outline" disabled={!!busy}
              onClick={()=>browse([...files.tokens,files.nextPageToken],files.filters)}>Next</Button>}
          </div>
        </div>
      </>}
    </div>}
    {status?.configured && scopes.includes('calendar') && <form className="stack" onSubmit={schedule}>
      <h3>Schedule revision</h3>
      <label>Session title<input name="title" maxLength={150} required/></label>
      <label>Start in local time<input type="datetime-local" name="start" required/></label>
      <label>Minutes<input type="number" name="minutes" min="5" max="240" defaultValue="30" required/></label>
      <div><Button disabled={!!busy} busy={busy==='schedule'}><CalendarPlus size={16}/>Preview event</Button></div>
    </form>}
    </div>
    <hr/>
  </section>;
}
