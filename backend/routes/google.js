const router = require('express').Router();
const { z } = require('zod');
const { protect } = require('../middleware/auth');
const access = require('../services/googleAccess');
const workspace = require('../services/googleMcp');
const documents = require('../controllers/documents');

router.use((_req,res,next)=>{
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  next();
});
router.get('/callback',async(req,res)=>{
  const origin = process.env.EDUTRACE_FRONTEND_URL || 'http://localhost:3000';
  const {state,code} = req.query;
  const ok = await access.callback(state,code).catch(()=>false);
  res.redirect(303,new URL('/connections#google='+(ok?encodeURIComponent(state):'failed'),origin).href);
});
router.use(protect,(req,res,next)=>req.user.role==='student'?next():res.sendStatus(403));
router.get('/',async(req,res)=>{
  const grant = await access.Connection.findOne({owner:req.user.id}).select('scopes');
  res.json({configured:!!access.settings(),scopes:grant?.scopes || []});
});
router.delete('/',async(req,res)=>res.json({revoked:await access.disconnect(req.user.id)}));
router.use((_req,res,next)=>access.settings()?next():res.sendStatus(503));
router.post('/connect',async(req,res)=>{
  const parsed = z.array(z.enum(['drive','calendar'])).min(1).max(2).safeParse(req.body?.scopes);
  if (!parsed.success) return res.sendStatus(400);
  res.json(await access.begin(req.user.id,[...new Set(parsed.data)]));
});
router.post('/finish',async(req,res)=>{
  const key = z.string().regex(/^[\w-]{43}$/);
  const input = z.object({state:key,verifier:key}).safeParse(req.body);
  if (!input.success || !await access.finish(req.user.id,input.data.state,input.data.verifier))
    return res.sendStatus(400);
  res.sendStatus(204);
});
router.get('/files',async(req,res)=>{
  const parsed = workspace.filters.safeParse(req.query);
  if (!parsed.success) return res.sendStatus(400);
  const result = await workspace.call(req.user.id,'list_pdfs',parsed.data);
  if (!result) return res.sendStatus(403);
  res.json(result);
});
router.post('/import',async(req,res)=>{
  const id = workspace.fileId.safeParse(req.body?.id);
  if (!id.success) return res.sendStatus(400);
  const file = await workspace.call(req.user.id,'download_pdf',{id:id.data});
  if (!file) return res.sendStatus(403);
  return documents.upload({user:req.user,query:{title:file.name},body:Buffer.from(file.bytes,'base64')},res);
});
router.post('/preview',async(req,res)=>{
  const parsed = workspace.event.strict().safeParse(req.body);
  if (!parsed.success || Date.parse(parsed.data.start)<=Date.now()) return res.sendStatus(400);
  const grant = await access.Connection.findOne({owner:req.user.id,scopes:'calendar'});
  if (!grant) return res.sendStatus(403);
  const preview = await access.Preview.create({owner:req.user.id,version:grant.version,
    event:access.seal(parsed.data,'event:'+req.user.id),expiresAt:new Date(Date.now()+300000)});
  res.json({id:preview.id,...parsed.data});
});
router.post('/confirm',async(req,res)=>{
  const parsed = z.object({id:z.string().regex(/^[a-f0-9]{24}$/),confirmed:z.literal(true)}).strict().safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  const preview = await access.Preview.findOneAndDelete({_id:parsed.data.id,owner:req.user.id,expiresAt:{$gt:new Date()}});
  if (!preview) return res.sendStatus(409);
  const event = access.open(preview.event,'event:'+req.user.id);
  if (Date.parse(event.start)<=Date.now()) return res.sendStatus(409);
  const result = await workspace.call(req.user.id,'schedule_revision',{id:preview.id,...event},preview.version);
  if (!result) return res.sendStatus(403);
  res.status(201).json(result);
});
router.use((_error,_req,res,_next)=>res.status(502).json({message:'Google request failed. Check permissions or reconnect your account.'}));
module.exports = router;
