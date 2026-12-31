import {sign} from 'node:crypto';
import {appendFileSync} from 'node:fs';
export const bundle='co.laplayita.minimarket';
export const appId='6850850413';
export const ref=(type,id)=>({data:{type,id}});
export function required(name){if(!process.env[name])throw Error('Falta configurar '+name);return process.env[name];}
export function report(message){console.log(message);if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n\n');}
export async function request(url,method='GET',data,headers={}){
  const response=await fetch(url,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...headers},body:Buffer.isBuffer(data)?data:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(600000)});
  const text=await response.text();
  if(!response.ok){
    let detail=response.statusText;
    try{const body=JSON.parse(text);detail=body.errors?.map(e=>e.detail||e.title).join('; ')||body.error?.message||detail;}catch{}
    // Never print authorization headers or signed URLs.
    const error=Error(new URL(url).pathname+' ('+response.status+'): '+detail.slice(0,1000));error.status=response.status;throw error;
  }
  return text?JSON.parse(text):null;
}
function jwt(){
  const now=Math.floor(Date.now()/1000),encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const body=encode({alg:'ES256',kid:required('APPLE_KEY_ID'),typ:'JWT'})+'.'+encode({iss:required('APPLE_ISSUER_ID'),iat:now-20,exp:now+600,aud:'appstoreconnect-v1'});
  return body+'.'+sign('sha256',Buffer.from(body),{key:required('APPLE_API_KEY'),dsaEncoding:'ieee-p1363'}).toString('base64url');
}
export async function apple(path,method='GET',data){
  const result=await request('https://api.appstoreconnect.apple.com/v1/'+path,method,data===undefined?undefined:{data},{Authorization:'Bearer '+jwt()});
  return result?.data;
}
export const wait=seconds=>new Promise(resolve=>setTimeout(resolve,seconds*1000));
export function validateRelease(version,code){if(!/^1\.0\.[1-9]\d*$/.test(version)||!Number.isSafeInteger(code)||code<198||code>2100000000)throw Error('Versión o número de compilación inválido');}
