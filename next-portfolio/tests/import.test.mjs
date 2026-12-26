import {test} from 'node:test';
import assert from 'node:assert/strict';
import {updateConfig} from '../scripts/import-public-key.mjs';
const old='SUPABASE_URL=https://example.invalid\nPORTFOLIO_OWNER_UUID=fixture\nPORTFOLIO_ORIGIN=https://example.invalid\n';
test('only the expected public format can be imported, once',()=>{
 const k='sb_publishable_'+'x'.repeat(32);
 const next=updateConfig(old,k);
 assert.equal(next,old+'SUPABASE_PUBLISHABLE_KEY='+k+'\n');
 assert.equal(updateConfig(next,k),next);
 assert.throws(()=>updateConfig(old+'UNEXPECTED=fixture\n',k));
 for(const bad of [undefined,'sb_secret_fixture','service_role','abc.def.ghi',k+'\nEXTRA=yes',k+' '])
   assert.throws(()=>updateConfig(old,bad));
});
