import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const base='77621e58ffbb0975cdc2dd8d5f834b385c471a8a';
export function releaseVersion(distance){
  if(!Number.isSafeInteger(distance)||distance<0||distance>9000)throw Error('Distancia de publicación inválida');
  return {version:'1.0.'+(5+distance),code:198+distance};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  execFileSync('git',['merge-base','--is-ancestor',base,'HEAD']);
  const distance=Number(execFileSync('git',['rev-list','--count','--first-parent',base+'..HEAD'],{encoding:'utf8'}).trim());
  const {version,code}=releaseVersion(distance);
  appendFileSync(process.env.GITHUB_OUTPUT,`version=${version}\ncode=${code}\n`);
}
