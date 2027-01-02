const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { Schema } = mongoose;
const owner = { type: Schema.Types.ObjectId, required: true, unique: true };
const expiry = { type: Date, expires: 0, required: true };
const Connection = mongoose.model('GoogleConnection', new Schema({
  owner, scopes: [String], secret: String, version: String
}));
const Login = mongoose.model('GoogleLogin', new Schema({
  owner, scopes: [String], digest: String, code: String, expiresAt: expiry
}));
const Preview = mongoose.model('GooglePreview', new Schema({
  owner: Schema.Types.ObjectId, version: String, event: String, expiresAt: expiry
}));
const permissions = {
  drive: 'https://www.googleapis.com/auth/drive.readonly',
  calendar: 'https://www.googleapis.com/auth/calendar.events.owned'
};
const digest = value => crypto.createHash('sha256').update(value).digest('base64url');
const random = () => crypto.randomBytes(32).toString('base64url');

function settings() {
  const { EDUTRACE_GOOGLE_CLIENT_ID: client_id, EDUTRACE_GOOGLE_CLIENT_SECRET: client_secret,
    EDUTRACE_GOOGLE_REDIRECT_URI: redirect_uri, EDUTRACE_GOOGLE_TOKEN_KEY: key } = process.env;
  if (!client_id || !client_secret || !redirect_uri || !/^[a-f0-9]{64}$/i.test(key || '')) return null;
  return { client_id, client_secret, redirect_uri, key: Buffer.from(key,'hex') };
}
function seal(value, context) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm',settings().key,iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');
}
function open(value, context) {
  const data = Buffer.from(value,'base64');
  const cipher = crypto.createDecipheriv('aes-256-gcm',settings().key,data.subarray(0,12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(data.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString());
}

async function begin(user, scopes) {
  const {client_id,redirect_uri} = settings();
  const state = random();
  const verifier = random();
  await Login.findOneAndUpdate({owner:user}, { $set: { scopes, digest:digest(state),
    expiresAt:new Date(Date.now()+600000) }, $unset:{code:1} }, {upsert:true});
  const query = new URLSearchParams({client_id,redirect_uri,state,response_type:'code',
    access_type:'offline',prompt:'select_account consent',code_challenge:digest(verifier),code_challenge_method:'S256',
    scope:scopes.map(k=>permissions[k]).join(' ')});
  return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+query,verifier};
}
async function callback(state,code) {
  if (typeof state !== 'string' || typeof code !== 'string' || !code || code.length>4096) return false;
  const result = await Login.updateOne({digest:digest(state),expiresAt:{$gt:new Date()},code:{$exists:false}},
    {$set:{code:seal(code,'oauth:'+state)}});
  return result.modifiedCount === 1;
}
async function post(path,fields) {
  return fetch('https://oauth2.googleapis.com/'+path,{method:'POST',body:new URLSearchParams(fields),
    redirect:'error',signal:AbortSignal.timeout(15000)});
}
async function tokens(fields) {
  const {client_id,client_secret} = settings();
  const response = await post('token',{client_id,client_secret,...fields});
  if (!response.ok) throw Error('Authorization failed');
  const result = await response.json();
  if (!result.access_token) throw Error('Missing access');
  return result;
}
async function finish(user,state,verifier) {
  const login = await Login.findOneAndDelete({owner:user,digest:digest(state),
    code:{$exists:true},expiresAt:{$gt:new Date()}});
  if (!login) return false;
  const result = await tokens({grant_type:'authorization_code',code:open(login.code,'oauth:'+state),
    code_verifier:verifier,redirect_uri:settings().redirect_uri});
  const scopes = login.scopes.filter(s=>result.scope?.split(' ').includes(permissions[s]));
  if (!scopes.length || !result.refresh_token) return false;
  await Connection.findOneAndUpdate({owner:user},{scopes,version:random(),
    secret:seal(result.refresh_token,'refresh:'+user)},{upsert:true});
  return true;
}
async function authorize(user,scope,version) {
  const grant = await Connection.findOne({owner:user,scopes:scope,...(version && {version})});
  if (!grant) return null;
  const result = await tokens({grant_type:'refresh_token',refresh_token:open(grant.secret,'refresh:'+user)});
  if (result.scope && !result.scope.split(' ').includes(permissions[scope])) return null;
  if (!await Connection.exists({_id:grant._id,version:grant.version})) return null;
  return result.access_token;
}
async function disconnect(user) {
  await Login.deleteOne({owner:user});
  const grant = await Connection.findOneAndDelete({owner:user});
  await Preview.deleteMany({owner:user});
  if (!grant) return true;
  try {
    return (await post('revoke',{token:open(grant.secret,'refresh:'+user)})).ok;
  } catch { return false; }
}
module.exports = {Connection,Preview,settings,seal,open,begin,callback,finish,authorize,disconnect};
