import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

export function request(origin,route,options={}){
 const {ca,headers,body,timeout=5000}=options;
 return new Promise((resolve,reject)=>{
 const started=performance.now();
 const req=https.request(origin+route,{ca,headers,method:body?'POST':'GET',signal:AbortSignal.timeout(timeout)},res=>{
 const chunks=[];
 res.on('data',chunk=>chunks.push(chunk));
 res.on('error',reject);
 res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks),ms:Math.round(performance.now()-started)}));
 });
 req.on('error',reject);
 req.end(body);
 });
}

export async function probe(origin,ca){
 const url=new URL(origin);
 assert(url.protocol==='https:'&&url.origin===origin,'Gunakan origin HTTPS');
 const [web,live,ready]=await Promise.all(['/login','/health','/health/ready'].map(route=>request(origin,route,{ca})));
 for(const result of [web,live,ready]) assert.equal(result.status,200);
 assert.match(web.bytes.toString(),/SIPENA/);
 assert.match(web.headers['content-security-policy']||'',/frame-ancestors 'none'/);
 for (const res of [live,ready])assert.deepEqual(JSON.parse(res.bytes),{status:'ok'});
 assert.equal(ready.headers['cache-control'],'no-store');
 assert(ready.headers['x-request-id']);
 const ms=Math.max(web.ms,live.ms,ready.ms);
 return {status:ms>2000?'slow':'ok',ms};
}
if(path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=process.env.SIPENA_STAGE;
 const ca=dir?fs.readFileSync(path.join(dir,'cert.pem')):undefined;
 try {
 const result=await probe(dir?'https://127.0.0.1:56486':process.env.SIPENA_ORIGIN,ca);
 console.log(JSON.stringify({at:new Date(),...result}));
 if(result.status!=='ok')process.exitCode=1;
 }catch(error){console.error(JSON.stringify({at:new Date(),status:'down',code:error.code||error.name}));process.exitCode=1}
}
