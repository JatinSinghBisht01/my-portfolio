// Manual Cloud setup only. Never run this as part of build or startup.
import {readFileSync, writeFileSync, lstatSync, renameSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export function updateConfig(current, key) {
  if (!/^sb_publishable_[A-Za-z0-9_-]{16,160}$/.test(key ?? '')) {
    throw Error('Expected a Supabase publishable key in the Cloud runtime binding.');
  }
  const lines = current.trimEnd().split('\n');
  const fields = ['SUPABASE_URL','PORTFOLIO_OWNER_UUID','PORTFOLIO_ORIGIN'];
  if (fields.some(name=>lines.filter(line=>line.startsWith(name+'=')).length!==1) ||
      lines.some(line=>!fields.some(name=>line.startsWith(name+'=')) &&
        !/^SUPABASE_PUBLISHABLE_KEY=sb_publishable_[A-Za-z0-9_-]{16,160}$/.test(line))) {
    throw Error('Unexpected configuration. No changes made.');
  }
  return [...lines.filter(line=>!line.startsWith('SUPABASE_PUBLISHABLE_KEY=')),
    'SUPABASE_PUBLISHABLE_KEY='+key].join('\n')+'\n';
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  try {
    const key=process.env.SUPABASE_PUBLISHABLE_KEY;
    if(!key) throw Error('Missing runtime binding.');
    const path=fileURLToPath(new URL('../.env.local',import.meta.url));
    const stat=lstatSync(path);
    if(!stat.isFile() || (stat.mode & 0o077) || stat.uid!==process.getuid()) throw Error('Expected private config.');
    const before=readFileSync(path,'utf8');
    const after=updateConfig(before,key);
    if(before!==after){
      const temp=path+'.'+randomUUID();
      writeFileSync(temp,after,{mode:0o600,flag:'wx'});
      renameSync(temp,path);
    }
    console.log('Publishable configuration installed. Restart Next.js to load changes.');
  } catch {
    console.error('Not imported. Check the single publishable runtime binding and protected app file.');
    process.exitCode=1;
  }
}
