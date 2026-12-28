// Private Cloud preview only. Load two network settings before Node initializes TLS.
import {readFileSync,existsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {spawn} from 'node:child_process';
import {isAbsolute} from 'node:path';
const config=parseEnv(readFileSync(new URL('../.env.cloud.local',import.meta.url),'utf8'));
let proxy;
try{proxy=new URL(config.HTTPS_PROXY)}catch{throw Error('Missing Cloud proxy configuration')}
const ca=config.NODE_EXTRA_CA_CERTS;
if(!['http:','https:'].includes(proxy.protocol)||proxy.username||proxy.password||proxy.search||proxy.hash||proxy.pathname!=='/'||!ca||!isAbsolute(ca)||!existsSync(ca))throw Error('Check Cloud network configuration');
const port=process.env.PORT||'3001';
const child=spawn(process.execPath,['--use-env-proxy','node_modules/next/dist/bin/next','start','-H',port==='3001'?'0.0.0.0':'127.0.0.1','-p',port],{
 stdio:'inherit',env:{STUDIO_DIRECT_REVIEW:port==="3001"?"enabled":"disabled",PATH:process.env.PATH,HOME:process.env.HOME,LANG:process.env.LANG,PORT:port,HTTPS_PROXY:proxy.origin,NODE_EXTRA_CA_CERTS:ca}
});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
child.once('exit',code=>{process.exitCode=code??1});
