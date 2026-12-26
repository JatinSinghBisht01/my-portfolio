import test from 'node:test';
import assert from 'node:assert/strict';
import {visible,canonical} from '../lib/contracts.ts';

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
