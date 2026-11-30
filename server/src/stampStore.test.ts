import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { createStampStore } from './stamps.js';
import { TEST_PROJECT_ID } from './drawings.js';
import { input, SHEET_A, TYPE } from '../tests/stampFixtures.js';

test('production Supabase store scopes sheets, retries duplicate creates, and applies atomic version filters',async()=>{
  let duplicate=false;
  let patchSeen=false,deleteSeen=false;
  const data={...input(),sheet_id:SHEET_A,version:1,created_at:'2026-11-23T00:00:00Z',updated_at:'2026-11-23T00:00:00Z'};
  const client=createClient('http://127.0.0.1:1','test-key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(url,options)=>{
    const u=new URL(String(url)), method=options?.method??'GET';
    const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
    if(u.pathname.endsWith('/sheets')){
      assert.equal(u.searchParams.get('id'),`eq.${SHEET_A}`);assert.equal(u.searchParams.get('project_id'),`eq.${TEST_PROJECT_ID}`);
      return response([{id:SHEET_A,page_count:2,storage_path:'fixture.pdf'}]);
    }
    assert.ok(u.pathname.endsWith('/stamps'));
    if(method==='POST'){
      assert.equal(JSON.parse(String(options?.body)).sheet_id,SHEET_A);
      if(duplicate)return response({code:'23505',message:'duplicate'},409);
      duplicate=true;return response(data,201);
    }
    assert.equal(u.searchParams.get('sheet_id'),`eq.${SHEET_A}`);
    if(method==='PATCH'){
      assert.equal(u.searchParams.get('version'),'eq.1');
      const body=JSON.parse(String(options?.body));assert.equal(body.version,2);assert.equal(body.x_coordinate,.4);patchSeen=true;
      return response({...data,...body});
    }
    if(method==='DELETE'){assert.equal(u.searchParams.get('version'),'eq.2');deleteSeen=true;return response([{id:data.id}]);}
    return response([data]);
  }}});
  const store=createStampStore(client);
  assert.equal(await store.pageCount(SHEET_A),2);
  assert.equal((await store.create(SHEET_A,input())).created,true);
  assert.equal((await store.create(SHEET_A,input())).created,false);
  await assert.rejects(()=>store.create(SHEET_A,{...input(),x_coordinate:.6}),/already in use/);
  assert.equal((await store.update(SHEET_A,data.id,1,{stamp_type_id:TYPE,x_coordinate:.4,y_coordinate:.5}))?.version,2);
  assert.equal(await store.remove(SHEET_A,data.id,2),true);
  assert.ok(patchSeen&&deleteSeen);
});
