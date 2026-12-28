import test from 'node:test';
import assert from 'node:assert/strict';
import {settings} from '../lib/config.ts';
test('Vercel Studio settings require an explicit Preview deployment and exact HTTPS origin',()=>{
 const env={VERCEL:'1',SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',PORTFOLIO_OWNER_UUID:crypto.randomUUID(),PORTFOLIO_ORIGIN:'https://branch.example.org'};
 for(const VERCEL_ENV of [undefined,'development','production']) assert.equal(settings({...env,VERCEL_ENV}),null);
 env.VERCEL_ENV='preview';
 assert.equal(settings(env)?.origin,env.PORTFOLIO_ORIGIN);
 assert.equal(settings({...env,PORTFOLIO_ORIGIN:'https://*.example.org'}),null);
});
