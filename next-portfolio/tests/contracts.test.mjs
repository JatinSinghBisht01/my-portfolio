import test from 'node:test';
import assert from 'node:assert/strict';
import {visible,canonical} from '../lib/contracts.ts';
import {backend} from '../lib/config.ts';

test('no draft, hidden or archived leakage and stable order',()=>{
 const base={id:'a',is_visible:true,display_order:3,draft:{data:'secret'},published:{data:'A'}};
 const rows=[base,{...base,is_visible:false},{...base,archived_at:'today'},
  {...base,published:null},{...base,id:'b',display_order:1,published:{data:'B'}}];
 assert.deepEqual(visible(rows),['B','A']);
 assert.equal(rows[0],base);
});
test('canonical names and unknown fallback',()=>{
 assert.deepEqual(['ReactJS',' Node ','Node.js','postgres','Unknown'].map(canonical),['React','Node.js','Node.js','PostgreSQL','Unknown']);
});
test('settings never authorize access',()=>{
 assert.equal(backend({}),'Unconfigured');
 assert.equal(backend({SUPABASE_URL:'http://example.invalid'}),'Invalid configuration');
 const fixture={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',PORTFOLIO_OWNER_UUID:'00000000-0000-0000-0000-000000000001'};
 assert.match(backend(fixture),/disconnected/);
 assert.equal(backend({...fixture,SUPABASE_PUBLISHABLE_KEY:'sb_secret_example'}),'Invalid configuration');
});
