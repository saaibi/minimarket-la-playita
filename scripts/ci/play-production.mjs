import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {bundle,request,report,required,validateRelease} from './stores.mjs';
export function countryScope(value){
  if(!Array.isArray(value?.countries)||!value.countries.length)throw Error('No se pudo comprobar la disponibilidad geográfica de producción');
  return JSON.stringify({countries:[...new Set(value.countries.map(c=>c.countryCode))].sort(),restOfWorld:!!value.restOfWorld,syncWithProduction:!!value.syncWithProduction});
}
export function productionAction(track,code){
  if(track.track!=='production')throw Error('Solo se permite producción');
  const releases=track.releases||[];
  if(releases.some(r=>r.versionCodes?.some(v=>Number(v)>code)))return 'newer';
  if(releases.some(r=>r.status==='completed'&&r.versionCodes?.includes(String(code))))return 'done';
  if(releases.some(r=>r.status!=='completed'))throw Error('Hay otra entrega activa o en borrador en producción; se conserva');
  if(!releases.some(r=>r.status==='completed'))throw Error('Google Play aún no tiene una versión de producción. Completar primero el acceso a producción en Play Console');
  return 'publish';
}
export async function publishProduction({code,version,file,token,send=request,notes='Mejoras de estabilidad y actualización de La Playita.',publishReport=report}){
  validateRelease(version,code);
  const root=`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${bundle}/edits`;
  const api=(url,method,data)=>send(url,method,data,{Authorization:'Bearer '+token});
  const {id}=await api(root,'POST',{}),edit=root+'/'+id;let committed=false;
  try{
    const action=productionAction(await api(edit+'/tracks/production'),code);
    if(action!=='publish'){publishReport('Google Play producción: '+action+' ('+code+')');return;}
    const countries=countryScope(await api(edit+'/countryAvailability/production'));
    const existing=await api(edit+'/bundles');
    if(!existing.bundles?.some(b=>Number(b.versionCode)===code)){
      const upload=edit.replace('/androidpublisher/v3/','/upload/androidpublisher/v3/')+'/bundles?uploadType=media';
      const uploaded=await send(upload,'POST',readFileSync(file),{Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'});
      if(Number(uploaded.versionCode)!==code)throw Error('Google devolvió un código de bundle inesperado');
    }
    await api(edit+'/tracks/production','PUT',{track:'production',releases:[{name:version,versionCodes:[String(code)],status:'completed',releaseNotes:[{language:'es-419',text:notes}]}]});
    if(countryScope(await api(edit+'/countryAvailability/production'))!==countries)throw Error('Google cambió los países de producción; se descarta la edición');
    await api(edit+':validate','POST');await api(edit+':commit','POST');committed=true;
    publishReport('La Playita '+version+' ('+code+') enviada a producción de Google Play. Google puede requerir revisión.');
  }finally{if(!committed)await api(edit,'DELETE').catch(()=>{});}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)await publishProduction({code:Number(required('BUILD_CODE')),version:required('VERSION'),file:required('AAB_PATH'),token:required('PLAY_TOKEN')});
