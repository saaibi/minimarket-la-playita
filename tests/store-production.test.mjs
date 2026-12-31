import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseVersion} from '../scripts/ci/version.mjs';
import {existingBuild,submitApple} from '../scripts/ci/apple-production.mjs';
import {productionAction,publishProduction} from '../scripts/ci/play-production.mjs';

const app={id:'6850850413'};
const build={id:'build',attributes:{processingState:'VALID',usesNonExemptEncryption:false}};
const version={id:'version',attributes:{versionString:'1.0.6',appStoreState:'PREPARE_FOR_SUBMISSION'}};
const input={version:'1.0.6',code:199,pause:async()=>{},attempts:1,publishReport:()=>{}};
function appleFixture(overrides={}){
  const writes=[];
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
  return {writes,api:async(path,method='GET',data)=>{
    if(method!=='GET'){writes.push({path,method,data});return path==='reviewSubmissions'?{id:'review'}:path==='appStoreVersions'?version:null;}
    assert.ok(path in values,'Unexpected Apple read: '+path);return values[path];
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
test('Apple producción: no sustituye otra versión en revisión',async()=>{
  const fixture=appleFixture({'apps/6850850413/appStoreVersions?filter[platform]=IOS&limit=200':[version,{id:'pending',attributes:{versionString:'1.0.5',appStoreState:'IN_REVIEW'}}]});
  await assert.rejects(submitApple({...input,api:fixture.api}),/otra versión/);assert.equal(fixture.writes.length,0);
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
