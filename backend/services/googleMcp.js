const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { z } = require('zod');
const access = require('./googleAccess');

const drive = 'https://www.googleapis.com/drive/v3/files';
const calendar = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const limit = 8 * 1024 * 1024;
const pdf = 'application/pdf';
const fileId = z.string().regex(/^[\w-]{1,256}$/);
const page = z.string().max(4096).optional();
const event = z.object({
  title:z.string().trim().min(1).max(150),
  start:z.string().datetime(),
  minutes:z.number().int().min(5).max(240)
});

async function google(url,token,body) {
  const response = await fetch(url,{
    method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Bearer '+token,...(body && {'Content-Type':'application/json'})},
    body:body && JSON.stringify(body)
  });
  if (!response.ok) throw Error('Google request failed');
  return response;
}

const filters = z.object({
  pageToken: page,
  prefix: z.string().trim().max(150).optional(),
  mine: z.enum(['yes','no']).optional()
});
async function list(token,{pageToken,prefix,mine}) {
  const conditions = ["trashed = false", "mimeType = 'application/pdf'"];
  if (mine === 'yes') conditions.push("'me' in owners");
  if (prefix) {
    const escaped = prefix.replaceAll('\\','\\\\').replaceAll("'", "\\'");
    conditions.push("name contains '" + escaped + "'");
  }
  const params = new URLSearchParams({q:conditions.join(' and '),
    fields:'nextPageToken,files(id,name,size,ownedByMe)',orderBy:'createdTime desc',pageSize:'25',
    ...(pageToken && {pageToken})});
  const {files,nextPageToken} = await (await google(drive+'?'+params,token)).json();
  return {files,nextPageToken};
}
async function download(token,{id}) {
  const url = drive+'/'+id;
  const meta = await (await google(url+'?fields=name,mimeType,size,trashed',token)).json();
  if (meta.trashed || meta.mimeType!==pdf || !(Number(meta.size)<=limit)) throw Error('Invalid PDF');
  const response = await google(url+'?alt=media',token);
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length>limit) throw Error('File too large');
    chunks.push(chunk);
  }
  return {name:meta.name,bytes:Buffer.concat(chunks).toString('base64')};
}
async function insert(token,{id,title,start,minutes}) {
  const end = new Date(Date.parse(start)+minutes*60000).toISOString();
  const result = await google(calendar,token,{id,summary:title,start:{dateTime:start},end:{dateTime:end}});
  return {eventId:(await result.json()).id};
}

// Only the local authenticated router can call this adapter. No MCP grant exposes Google.
async function call(user,name,args,version) {
  const tools = {
    list_pdfs:['drive',filters.shape,list],
    download_pdf:['drive',{id:fileId},download],
    schedule_revision:['calendar',{...event.shape,id:z.string().regex(/^[a-f0-9]{24}$/)},insert]
  };
  const [scope,inputSchema,run] = tools[name];
  const token = await access.authorize(user,scope,version);
  if (!token) return null;
  const server = new McpServer({name:'edutrace-google',version:'1.0.0'});
  server.registerTool(name,{inputSchema,annotations:{readOnlyHint:scope==='drive'}},async input=>{
    const value = await run(token,input);
    return {content:[{type:'text',text:JSON.stringify(value)}]};
  });
  const client = new Client({name:'edutrace',version:'1.0.0'});
  const [left,right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(left);
    await client.connect(right);
    const result = await client.callTool({name,arguments:args});
    if (result.isError) throw Error('Google tool failed');
    return JSON.parse(result.content[0].text);
  } finally {
    await Promise.allSettled([client.close(),server.close()]);
  }
}
module.exports = {call,event,filters,fileId};
