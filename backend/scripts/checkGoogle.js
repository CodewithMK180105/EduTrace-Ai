const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Connection } = require('../services/googleAccess');

module.exports = async ({request,owner,peer,raw,server}) => {
  const root = '/integrations/google';
  const base = 'http://127.0.0.1:'+server.address().port;
  const original = global.fetch;
  const env = {EDUTRACE_GOOGLE_CLIENT_ID:'fixture',EDUTRACE_GOOGLE_CLIENT_SECRET:'fixture',
    EDUTRACE_GOOGLE_REDIRECT_URI:base+root+'/callback',EDUTRACE_GOOGLE_TOKEN_KEY:randomBytes(32).toString('hex')};
  const previous = {...process.env};
  Object.assign(process.env,env);
  let writes = 0, revoked = false, scope;
  global.fetch = async (url,options)=>{
    const target = new URL(url);
    if (target.origin===base) return original(url,options);
    if (target.hostname==='oauth2.googleapis.com') {
      if(target.pathname==='/revoke'){
        revoked = options.body.get('token')==='fixture-refresh';
        return new Response('');
      }
      if (options.body.has('refresh_token')) assert.equal(options.body.get('refresh_token'),'fixture-refresh');
      return Response.json({scope,refresh_token:'fixture-refresh',access_token:'test'});
    }
    assert.equal(target.hostname,'www.googleapis.com');
    assert.equal(options.headers.Authorization,'Bearer test');
    if (target.pathname.endsWith('/events')) {
      const event = JSON.parse(options.body);
      assert.equal(event.summary,'Practice SQL');
      assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),1800000);
      writes++;
      return Response.json({id:event.id});
    }
    const meta = {id:'document',mimeType:'application/pdf',name:'Practice.pdf',size:String(raw.length)};
    if (target.pathname.endsWith('/files')) {
      assert.equal(target.searchParams.get('orderBy'),'createdTime desc');
      if (target.searchParams.get('q').includes('CoursePresentation')) {
        assert.ok(target.searchParams.get('q').includes("'me' in owners"));
        return Response.json({files:[{...meta,name:'CoursePresentation.pdf'}]});
      }
      return Response.json({files:[meta]});
    }
    return target.searchParams.has('alt')?new Response(raw):Response.json(meta);
  };
  async function connect(scopes) {
    const {url,verifier} = await (await request(root+'/connect',{scopes})).json();
    const params = new URL(url).searchParams;
    scope = params.get('scope');
    const state = params.get('state');
    const callback = base+root+'/callback?code=fixture&state='+state;
    const redirect = await fetch(callback,{redirect:'manual'});
    assert.ok(redirect.headers.get('location').endsWith('#google='+state));
    assert.equal((await request(root+'/finish',{state,verifier},peer)).status,400);
    assert.equal((await request(root+'/finish',{state,verifier})).status,204);
    assert.equal((await request(root+'/finish',{state,verifier})).status,400);
    assert.ok(!(await Connection.findOne({owner:owner.id})).secret.includes('fixture-refresh'));
  }
  try {
    const event = {title:'Practice SQL',start:new Date(Date.now()+3600000).toISOString(),minutes:30};
    await connect(['drive']);
    assert.equal((await request(root+'/preview',event)).status,403);
    assert.equal((await request(root+'/files',undefined,peer)).status,403);
    assert.equal((await (await request(root+'/files')).json()).files.length,1);
    const found = await request(root+'/files?prefix=CoursePresentation&mine=yes');
    assert.equal((await found.json()).files[0].name,'CoursePresentation.pdf');
    const imported = await request(root+'/import',{id:'document'});
    assert.equal(imported.status,201);
    const {source} = await imported.json();
    assert.equal(source.pageCount,2);
    await connect(['calendar']);
    assert.equal((await request(root+'/files')).status,403);
    const {id} = await (await request(root+'/preview',event)).json();
    const confirm = root+'/confirm';
    const body = {id,confirmed:true};
    assert.equal((await request(confirm,{...body,title:'changed'})).status,400);
    assert.equal((await request(confirm,body,peer)).status,409);
    assert.equal(writes,0);
    const responses = await Promise.all([request(confirm,body),request(confirm,body)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
    assert.equal(writes,1);
    await request(root,undefined,owner,'DELETE');
    assert.ok(revoked);
    assert.equal((await request(root+'/preview',event)).status,403);
    await request('/personal/video/'+source._id,undefined,owner,'DELETE');
    console.log('Google OAuth, scope isolation, MCP PDF import, confirmation replay and revocation passed');
  } finally {
    global.fetch = original;
    for (const key of Object.keys(env)) {
      if (previous[key]===undefined) delete process.env[key];
      else process.env[key]=previous[key];
    }
  }
};
