const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport} = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

module.exports = async (base,user,other,videoId,privateId) => {
  const url = base+'/mcp';
  const control = (method,who=user,path='',body)=>fetch(url+'/grants'+path,{
    method, headers:{Authorization:'Bearer '+jwt.sign({id:who.id},process.env.EDUTRACE_JWT_SECRET),'Content-Type':'application/json'},
    body:JSON.stringify(body)
  });
  const scopes = privateId ? ['materials'] : ['materials','progress','create'];
  const response = await control('POST',user,'',{name:'Test',scopes});
  assert.equal(response.status,201);
  const {grant,token} = await response.json();
  const listing = await (await control('GET')).json();
  assert.deepEqual(Object.keys(listing.grants[0]).sort(),['_id','expiresAt','name','scopes']);
  assert.equal((await control('DELETE',other,'/'+grant._id)).status,404);
  const client = new Client({name:'fixture',version:'1.0.0'});
  await client.connect(new StreamableHTTPClientTransport(new URL(url),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
  const call = (name,args={})=>client.callTool({name,arguments:args});
  async function read(name,args){
    const result = await call(name,args);
    assert.ok(!result.isError,name+' failed');
    return JSON.parse(result.content[0].text);
  }
  assert.equal((await client.listTools()).tools.length,privateId?3:9);
  assert.ok((await read('list_sources')).some(s=>s._id===videoId));
  await read('get_summary',{videoId});
  async function revoke(){
    assert.equal((await control('DELETE',user,'/'+grant._id)).status,204);
    await assert.rejects(client.listTools(),/401|Unauthorized/i);
    await client.close();
  }
  if (privateId) {
    assert.ok((await call('get_summary',{videoId:privateId})).isError);
    assert.ok((await call('get_progress')).isError);
    return async()=>{
      assert.ok((await call('get_summary',{videoId})).isError);
      assert.ok(!(await read('list_sources')).some(s=>s._id===videoId));
      await revoke();
    };
  }
  assert.ok((await read('search_material',{videoId,query:'sorting'})).length);
  assert.ok((await read('get_results')).length);
  for(const name of ['get_progress','weak_topics','generate_flashcards']) await read(name);
  const plan = {videoId,count:1,goal:'Practice sorting',requestId:'fixture-plan'};
  assert.deepEqual(await read('create_study_plan',plan),await read('create_study_plan',plan));
  const quiz = await read('generate_assessment',{videoId,count:1});
  assert.equal(quiz.totalMCQs,1);
  assert.ok(!quiz.mcqs);
  await revoke();
  console.log('MCP tools, scopes, classroom isolation and revocation passed');
};
