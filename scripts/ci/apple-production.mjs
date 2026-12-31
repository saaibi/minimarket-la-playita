import {pathToFileURL} from 'node:url';
import {appendFileSync} from 'node:fs';
import {apple,appId,bundle,ref,required,report,wait,validateRelease} from './stores.mjs';
const editable=new Set(['PREPARE_FOR_SUBMISSION','DEVELOPER_REJECTED','REJECTED','READY_FOR_REVIEW']);
const pending=new Set(['WAITING_FOR_REVIEW','IN_REVIEW','PENDING_DEVELOPER_RELEASE','PROCESSING_FOR_DISTRIBUTION','PENDING_APPLE_RELEASE']);
const published=new Set(['READY_FOR_SALE','READY_FOR_DISTRIBUTION']);
export async function existingBuild({version,code,api=apple}){
  validateRelease(version,Number(code));
  const [app]=await api('apps?filter[bundleId]='+bundle);
  if(app?.id!==appId)throw Error('La credencial no corresponde a La Playita');
  const rows=await api('builds?filter[app]='+appId+'&filter[version]='+code+'&filter[preReleaseVersion.version]='+version);
  const build=rows[0];
  if(build&&['INVALID','FAILED'].includes(build.attributes.processingState))throw Error('Apple rechazó el procesamiento de esta compilación; se necesita una entrega nueva');
  return build;
}
export async function publicationPlan({version,code,api=apple}){
  validateRelease(version,Number(code));
  const [app]=await api('apps?filter[bundleId]='+bundle);
  if(app?.id!==appId)throw Error('La credencial no corresponde a La Playita');
  const versions=await api('apps/'+appId+'/appStoreVersions?filter[platform]=IOS&limit=200');
  const current=versions.find(v=>v.attributes.versionString===version);
  const blocker=versions.find(v=>v.id!==current?.id&&(pending.has(v.attributes.appStoreState)||v.attributes.appStoreState==='READY_FOR_REVIEW'));
  return {versions,current,blocker,deferred:!!blocker};
}
export class PublicationDeferredError extends Error {
  constructor(message,blockedBy,state){
    super(message);this.name='PublicationDeferredError';this.blockedBy=blockedBy;this.state=state;
  }
}
export function publicationFailure(error,emit=console.log){
  if(!(error instanceof PublicationDeferredError))throw error;
  const message=error.message.replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A');
  emit('::warning title=Publicación iPhone no ejecutada::'+message);
  return 1; // Actions supports warning annotations, but not a warning job conclusion.
}
function deferredResult(plan,version,publishReport){
  const blockedBy=plan.blocker.attributes.versionString,state=plan.blocker.attributes.appStoreState;
  const message='Publicación iPhone '+version+' no ejecutada: '+blockedBy+' está en '+state+'. Se conserva la revisión activa y el IPA generado. Cuando esa versión termine su revisión y publicación, ejecutar Run workflow en Compilaciones móviles para enviar la última compilación.';
  publishReport('⚠️ '+message+' El job termina en error porque GitHub Actions no tiene un estado final warning.');
  throw new PublicationDeferredError(message,blockedBy,state);
}
export async function submitApple({version,code,api=apple,pause=wait,attempts=45,notes='Mejoras de estabilidad y actualización de La Playita.',publishReport=report}){
  validateRelease(version,Number(code));
  let plan=await publicationPlan({version,code,api});
  if(plan.deferred)return deferredResult(plan,version,publishReport);
  let build;
  for(let n=0;n<attempts;n++){
    build=await existingBuild({version,code,api});
    if(build?.attributes.processingState==='VALID')break;
    await pause(40);
  }
  if(build?.attributes.processingState!=='VALID')throw Error('Apple sigue procesando el IPA. Reintentar conserva la misma compilación');
  // Refresh after processing: a human may have submitted another version meanwhile.
  plan=await publicationPlan({version,code,api});
  if(plan.deferred)return deferredResult(plan,version,publishReport);
  let {current}=plan;
  if(current&&(published.has(current.attributes.appStoreState)||pending.has(current.attributes.appStoreState))){
    const linked=await api('appStoreVersions/'+current.id+'/build');
    if(linked?.id!==build.id)throw Error('Ya hay otra compilación publicada o enviada en esta versión; se conserva');
    publishReport('La Playita '+version+' ya está publicada o enviada a revisión ('+current.attributes.appStoreState+').');return current;
  }
  if(current&&!editable.has(current.attributes.appStoreState))throw Error('La ficha no está en un estado editable');
  if(build.attributes.usesNonExemptEncryption!==false){
    const declaration=await api('builds/'+build.id+'/appEncryptionDeclaration');
    if(!declaration||!['APPROVED','IN_COMPLIANCE'].includes(declaration.attributes?.appEncryptionDeclarationState))throw Error('Completar la declaración de cifrado de esta compilación en App Store Connect y reintentar. No se modificó ni se inventó una declaración');
  }
  if(!current)current=await api('appStoreVersions','POST',{type:'appStoreVersions',attributes:{platform:'IOS',versionString:version,releaseType:'AFTER_APPROVAL'},relationships:{app:ref('apps',appId)}});
  const locales=await api('appStoreVersions/'+current.id+'/appStoreVersionLocalizations');
  if(!locales.length||locales.some(l=>!l.attributes.description||!l.attributes.supportUrl))throw Error('Completar los metadatos de la nueva versión en App Store Connect');
  let screenshots=0;
  for(const locale of locales){
    const sets=await api('appStoreVersionLocalizations/'+locale.id+'/appScreenshotSets');
    for(const set of sets)screenshots+=(await api('appScreenshotSets/'+set.id+'/appScreenshots')).length;
  }
  if(!screenshots)throw Error('Faltan capturas de la nueva versión; se conserva la ficha sin enviar');
  const linked=await api('appStoreVersions/'+current.id+'/build');
  if(linked&&linked.id!==build.id)throw Error('La ficha tiene otra compilación asociada; se conserva');
  const reviews=await api('apps/'+appId+'/reviewSubmissions?filter[platform]=IOS');
  let draft=reviews.find(r=>r.attributes.state==='READY_FOR_REVIEW');
  const items=draft?await api('reviewSubmissions/'+draft.id+'/items?include=appStoreVersion'):[];
  if(items.some(i=>i.relationships?.appStoreVersion?.data?.id!==current.id))throw Error('Existe un borrador de revisión con otros elementos; se conserva');
  for(const locale of locales)await api('appStoreVersionLocalizations/'+locale.id,'PATCH',{type:'appStoreVersionLocalizations',id:locale.id,attributes:{whatsNew:notes}});
  if(!linked)await api('appStoreVersions/'+current.id+'/relationships/build','PATCH',{type:'builds',id:build.id});
  await api('appStoreVersions/'+current.id,'PATCH',{type:'appStoreVersions',id:current.id,attributes:{releaseType:'AFTER_APPROVAL'}});
  if(!draft)draft=await api('reviewSubmissions','POST',{type:'reviewSubmissions',attributes:{platform:'IOS'},relationships:{app:ref('apps',appId)}});
  if(!items.length)await api('reviewSubmissionItems','POST',{type:'reviewSubmissionItems',relationships:{reviewSubmission:ref('reviewSubmissions',draft.id),appStoreVersion:ref('appStoreVersions',current.id)}});
  await api('reviewSubmissions/'+draft.id,'PATCH',{type:'reviewSubmissions',id:draft.id,attributes:{submitted:true}});
  publishReport('La Playita '+version+' ('+code+') enviada a revisión de producción. Apple la publicará después de aprobarla.');return current;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const input={version:required('VERSION'),code:required('BUILD_CODE')};
  try {
  if(process.argv[2]==='check'){
    const plan=await publicationPlan(input);
    const exists=plan.deferred?false:Boolean(await existingBuild(input));
    const outputs=`deferred=${plan.deferred}\nexists=${exists}\n`;
    if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,outputs);
    else console.log(outputs.trim());
    if(plan.deferred)deferredResult(plan,input.version,report);
  }
  else if(process.argv[2]==='submit')await submitApple(input);
  else throw Error('Usar check o submit');
  } catch(error) { process.exitCode=publicationFailure(error); }
}
