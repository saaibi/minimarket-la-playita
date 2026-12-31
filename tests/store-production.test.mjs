import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseVersion} from '../scripts/ci/version.mjs';
import {existingBuild,submitApple,publicationPlan,PublicationDeferredError,publicationFailure} from '../scripts/ci/apple-production.mjs';
import {productionAction,publishProduction} from '../scripts/ci/play-production.mjs';

const app={id:'6850850413'};
const build={id:'build',attributes:{processingState:'VALID',usesNonExemptEncryption:false}};
const version={id:'version',attributes:{versionString:'1.0.6',appStoreState:'PREPARE_FOR_SUBMISSION'}};
const input={version:'1.0.6',code:199,pause:async()=>{},attempts:1,publishReport:()=>{}};
function appleFixture(overrides={}){
  const writes=[],reads=[];
  const values={
    'apps?filter[bundleId]=co.laplayita.minimarket':[app],
    'builds?filter[app]=6850850413&filter[version]=199&filter[preReleaseVersion.version]=1.0.6':[build],
    'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[version],
    'appStoreVersions/version/appStoreVersionLocalizations':[{id:'es',attributes:{description:'La Playita',supportUrl:'https://playita-api.onrender.com/support'}}],
    'appStoreVersionLocalizations/es/appScreenshotSets':[{id:'screens'}],
    'appScreenshotSets/screens/appScreenshots':[{id:'image'}],
    'appStoreVersions/version/build':null,
    'apps/6850850413/reviewSubmissions?filter[platform]=IOS':[],
    ...overrides,
  };
  return {writes,reads,api:async(path,method='GET',data)=>{
    if(method!=='GET'){writes.push({path,method,data});return path==='reviewSubmissions'?{id:'review'}:path==='appStoreVersions'?version:null;}
    reads.push(path);assert.ok(path in values,'Unexpected Apple read: '+path);return values[path];
  }};
}
test('Publicaciones: versión estable por commit y mayor que las compilaciones existentes',()=>{
  assert.deepEqual(releaseVersion(0),{version:'1.0.5',code:198});
  assert.deepEqual(releaseVersion(1),{version:'1.0.6',code:199});
  assert.throws(()=>releaseVersion(-1));assert.throws(()=>releaseVersion(1.5));
});
test('Apple producción: rechaza otra app antes de escribir o cargar su build',async()=>{
  const fixture=appleFixture({'apps?filter[bundleId]=co.laplayita.minimarket':[{id:'another-app'}]});
  await assert.rejects(existingBuild({...input,api:fixture.api}),/no corresponde/);assert.equal(fixture.writes.length,0);
});
test('Apple producción: marca la publicación no ejecutada sin esperar procesamiento ni modificar la revisión',async()=>{
  const fixture=appleFixture({'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[version,{id:'pending',attributes:{versionString:'1.0.5',appStoreState:'IN_REVIEW'}}]});
  await assert.rejects(submitApple({...input,api:fixture.api}),error=>{
    assert.ok(error instanceof PublicationDeferredError);
    assert.equal(error.blockedBy,'1.0.5');assert.equal(error.state,'IN_REVIEW');return true;
  });
  assert.equal(fixture.writes.length,0);
  assert.ok(!fixture.reads.some(path=>path.startsWith('builds?')));
});
test('Apple producción: reintento de una versión ya enviada no duplica el envío',async()=>{
  const fixture=appleFixture({'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[{...version,attributes:{...version.attributes,appStoreState:'WAITING_FOR_REVIEW'}}],'appStoreVersions/version/build':build});
  await submitApple({...input,api:fixture.api});assert.equal(fixture.writes.length,0);
});
test('Apple producción: no omite ni inventa la declaración de cifrado',async()=>{
  const fixture=appleFixture({'builds?filter[app]=6850850413&filter[version]=199&filter[preReleaseVersion.version]=1.0.6':[{...build,attributes:{...build.attributes,usesNonExemptEncryption:null}}],'builds/build/appEncryptionDeclaration':null});
  await assert.rejects(submitApple({...input,api:fixture.api}),/declaración de cifrado/);assert.equal(fixture.writes.length,0);
});
test('Apple producción: conserva otro build y un borrador con otros elementos',async()=>{
  let fixture=appleFixture({'appStoreVersions/version/build':{id:'another-build'}});
  await assert.rejects(submitApple({...input,api:fixture.api}),/otra compilación/);assert.equal(fixture.writes.length,0);
  fixture=appleFixture({'apps/6850850413/reviewSubmissions?filter[platform]=IOS':[{id:'review',attributes:{state:'READY_FOR_REVIEW'}}],'reviewSubmissions/review/items?include=appStoreVersion':[{relationships:{appStoreVersion:{data:{id:'another-version'}}}}]});
  await assert.rejects(submitApple({...input,api:fixture.api}),/otros elementos/);assert.equal(fixture.writes.length,0);
});
test('Apple producción: envía a revisión y selecciona publicación tras aprobación',async()=>{
  const fixture=appleFixture();await submitApple({...input,api:fixture.api});
  assert.ok(fixture.writes.some(w=>w.path==='appStoreVersions/version'&&w.data.attributes.releaseType==='AFTER_APPROVAL'));
  assert.deepEqual(fixture.writes.at(-1),{path:'reviewSubmissions/review',method:'PATCH',data:{type:'reviewSubmissions',id:'review',attributes:{submitted:true}}});
});
test('Google producción: no sustituye una entrega activa y no simula acceso inicial',()=>{
  assert.throws(()=>productionAction({track:'alpha'},199),/Solo se permite/);
  assert.throws(()=>productionAction({track:'production',releases:[]},199),/aún no tiene/);
  assert.throws(()=>productionAction({track:'production',releases:[{status:'inProgress',versionCodes:['198']}]},199),/otra entrega/);
  assert.equal(productionAction({track:'production',releases:[{status:'completed',versionCodes:['199']}]},199),'done');
  assert.equal(productionAction({track:'production',releases:[{status:'completed',versionCodes:['200']}]},199),'newer');
});
test('Google producción: un cambio de países descarta la edición sin publicar',async()=>{
  const writes=[];let reads=0;
  const send=async(url,method='GET',data)=>{
    if(method!=='GET'){writes.push({url,method,data});return method==='POST'&&url.endsWith('/edits')?{id:'edit'}:{};}
    if(url.endsWith('/tracks/production'))return {track:'production',releases:[{status:'completed',versionCodes:['37']}]};
    if(url.endsWith('/countryAvailability/production'))return {countries:[{countryCode:++reads===1?'CO':'US'}]};
    if(url.endsWith('/bundles'))return {bundles:[{versionCode:199}]};
    throw Error('Unexpected Google read');
  };
  await assert.rejects(publishProduction({...input,code:199,token:'fixture',send}),/cambió los países/);
  assert.ok(writes.some(w=>w.method==='DELETE'));
  assert.ok(!writes.some(w=>w.url.endsWith(':commit')));
});

test('Apple producción: un borrador listo para revisión aún debe enviarse',async()=>{
  const fixture=appleFixture({
    'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[{...version,attributes:{...version.attributes,appStoreState:'READY_FOR_REVIEW'}}],
    'appStoreVersions/version/build':build,
    'apps/6850850413/reviewSubmissions?filter[platform]=IOS':[{id:'review',attributes:{state:'READY_FOR_REVIEW'}}],
    'reviewSubmissions/review/items?include=appStoreVersion':[{relationships:{appStoreVersion:{data:{id:'version'}}}}],
  });
  await submitApple({...input,api:fixture.api});
  assert.ok(fixture.writes.some(w=>w.path==='reviewSubmissions/review'&&w.data.attributes.submitted===true));
  assert.ok(!fixture.writes.some(w=>w.path==='reviewSubmissionItems'));
});

test('Apple producción: aplaza todos los estados ocupados y deja publicar tras quedar libre',async()=>{
  for(const state of ['WAITING_FOR_REVIEW','IN_REVIEW','PENDING_DEVELOPER_RELEASE','PROCESSING_FOR_DISTRIBUTION','PENDING_APPLE_RELEASE','READY_FOR_REVIEW']){
    const fixture=appleFixture({'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[version,{id:'other',attributes:{versionString:'1.0.5',appStoreState:state}}]});
    const plan=await publicationPlan({...input,api:fixture.api});
    assert.equal(plan.deferred,true,state);assert.equal(fixture.writes.length,0);
  }
  const fixture=appleFixture({'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[version,{id:'other',attributes:{versionString:'1.0.5',appStoreState:'READY_FOR_SALE'}}]});
  assert.equal((await publicationPlan({...input,api:fixture.api})).deferred,false);
  await submitApple({...input,api:fixture.api});
  assert.ok(fixture.writes.some(w=>w.path==='reviewSubmissions/review'&&w.data.attributes.submitted));
});
test('Apple producción: vuelve a comprobar la revisión después del procesamiento',async()=>{
  const fixture=appleFixture();let lookups=0;
  const api=async(path,method='GET',data)=>{
    if(path==='apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200'&&++lookups===2)return [version,{id:'other',attributes:{versionString:'1.0.5',appStoreState:'WAITING_FOR_REVIEW'}}];
    return fixture.api(path,method,data);
  };
  await assert.rejects(submitApple({...input,api}),PublicationDeferredError);assert.equal(fixture.writes.length,0);
});
test('Apple producción: un fallo de autenticación sigue siendo un error real',async()=>{
  const api=async()=>{throw Error('Unauthorized');};
  await assert.rejects(publicationPlan({...input,api}),/Unauthorized/);
  await assert.rejects(submitApple({...input,api}),/Unauthorized/);
});

test('Apple producción: aplazada emite warning y devuelve salida de error, nunca éxito',()=>{
  const warnings=[];
  const code=publicationFailure(new PublicationDeferredError('Publicación no ejecutada: revisión activa','1.0.7','WAITING_FOR_REVIEW'),line=>warnings.push(line));
  assert.equal(code,1);
  assert.deepEqual(warnings,['::warning title=Publicación iPhone no ejecutada::Publicación no ejecutada: revisión activa']);
  assert.throws(()=>publicationFailure(Error('Unauthorized'),line=>warnings.push(line)),/Unauthorized/);
  assert.equal(warnings.length,1);
});
test('Apple producción: el texto de la advertencia no puede inyectar otro comando',()=>{
  const warnings=[];
  publicationFailure(new PublicationDeferredError('50%\n::error::otro\r','1.0.7','IN_REVIEW'),line=>warnings.push(line));
  assert.equal(warnings[0],'::warning title=Publicación iPhone no ejecutada::50%25%0A::error::otro%0D');
});
