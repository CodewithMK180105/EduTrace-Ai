const router = require('express').Router();
const { randomBytes, createHash } = require('node:crypto');
const mongoose = require('mongoose');
const { z } = require('zod');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const studyServer = require('../services/mcp');

const Grant = mongoose.model('AssistantGrant', new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required:true,index:true },
  digest: { type:String, required:true, unique:true,select:false },
  name:String, scopes:[String], expiresAt:{type:Date,expires:0,required:true}
}));
const digest = token => createHash('sha256').update(token).digest('hex');
const settings = z.object({name:z.string().trim().min(1).max(60),
  scopes:z.array(z.enum(['materials','progress','create'])).min(1).max(3)});
router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
router.use('/grants',protect,(req,res,next)=>req.user.role==='student'?next():res.sendStatus(403));
router.get('/grants',async(req,res)=>{
  const grants = await Grant.find({owner:req.user.id,expiresAt:{$gt:new Date()}}).select('name scopes expiresAt').sort({_id:-1});
  res.json({grants});
});
router.post('/grants',async(req,res)=>{
  const input = settings.safeParse(req.body);
  if (!input.success) return res.sendStatus(400);
  const token = 'edut_'+randomBytes(32).toString('hex');
  const { _id,name,scopes,expiresAt } = await Grant.create({...input.data,owner:req.user.id,digest:digest(token),
    expiresAt:new Date(Date.now()+30*86400000)});
  res.status(201).json({token,grant:{_id,name,scopes,expiresAt}});
});
router.delete('/grants/:id',async(req,res)=>{
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
  const result = await Grant.deleteOne({_id:req.params.id,owner:req.user.id});
  res.sendStatus(result.deletedCount?204:404);
});

router.post('/',async(req,res)=>{
  const token = /^Bearer (edut_[0-9a-f]{64})$/.exec(req.get('authorization') || '')?.[1];
  const grant = token && await Grant.findOne({digest:digest(token),expiresAt:{$gt:new Date()}});
  if (!grant || !await User.exists({_id:grant.owner,role:'student'}))
    return res.set('WWW-Authenticate','Bearer').sendStatus(401);
  const server = studyServer(String(grant.owner),grant.scopes);
  const transport = new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.once('close',()=>server.close().catch(()=>{}));
  await server.connect(transport);
  await transport.handleRequest(req,res,req.body);
});
router.all('/',(_req,res)=>res.set('Allow','POST').sendStatus(405));
module.exports = router;
