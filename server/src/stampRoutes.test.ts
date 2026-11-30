import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';
import { fixtureStore, input, SHEET_A, SHEET_B, FOREIGN_SHEET, TYPE, STAMP } from '../tests/stampFixtures.js';
async function fixture(run:(base:string,f:ReturnType<typeof fixtureStore>)=>Promise<void>) {
  const f=fixtureStore(), server=createApp(undefined,f.store).listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const address=server.address();assert.ok(address&&typeof address==='object');
  try{await run(`http://127.0.0.1:${address.port}`,f);}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
}
const json=(method:string,body:unknown)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('stamps survive separate requests, stay on their own sheet/page, and paginate',async()=>fixture(async(base)=>{
  const url=`${base}/api/sheets/${SHEET_A}/stamps`;
  for(let i=1;i<=5;i++)assert.equal((await fetch(url,json('POST',{...input(`00000000-0000-4000-8000-00000000020${i}`),page_number:i===5?2:1}))).status,201);
  const first=await (await fetch(url+'?page_number=1&limit=2')).json();assert.equal(first.stamps.length,2);assert.equal(first.next_offset,2);
  const second=await (await fetch(url+'?page_number=1&offset=2&limit=2')).json();assert.equal(second.stamps.length,2);assert.equal(second.next_offset,null);
  assert.equal((await (await fetch(url+'?page_number=2')).json()).stamps.length,1);
  assert.equal((await (await fetch(`${base}/api/sheets/${SHEET_B}/stamps?page_number=1`)).json()).stamps.length,0);
}));
test('creation retries do not duplicate stamps and conflicting reuse is rejected',async()=>fixture(async(base,f)=>{
  const url=`${base}/api/sheets/${SHEET_A}/stamps`;
  assert.equal((await fetch(url,json('POST',input()))).status,201);
  assert.equal((await fetch(url,json('POST',input()))).status,200);
  assert.equal(f.records.size,1);
  assert.equal((await fetch(url,json('POST',{...input(),x_coordinate:.9}))).status,409);
}));
test('move and delete use record versions and cannot mutate a stamp through another drawing',async()=>fixture(async(base,f)=>{
  const url=`${base}/api/sheets/${SHEET_A}/stamps`;await fetch(url,json('POST',input()));
  const update={version:1,stamp_type_id:TYPE,x_coordinate:.1,y_coordinate:.2};
  assert.equal((await fetch(`${base}/api/sheets/${SHEET_B}/stamps/${STAMP}`,json('PATCH',update))).status,409);
  const moved=await fetch(`${url}/${STAMP}`,json('PATCH',update));assert.equal(moved.status,200);assert.equal((await moved.json()).version,2);
  const reloaded=await (await fetch(url+'?page_number=1')).json();assert.equal(reloaded.stamps[0].x_coordinate,.1);assert.equal(reloaded.stamps[0].y_coordinate,.2);
  assert.equal((await fetch(`${url}/${STAMP}`,json('PATCH',update))).status,409);
  assert.equal((await fetch(`${url}/${STAMP}`,json('DELETE',{version:1}))).status,409);
  assert.equal((await fetch(`${url}/${STAMP}`,json('DELETE',{version:2}))).status,204);assert.equal(f.records.size,0);
}));
test('invalid fields, wrong projects/pages/types and cross-site calls cannot create stamps',async()=>fixture(async(base,f)=>{
  const url=`${base}/api/sheets/${SHEET_A}/stamps`;
  const bad=[{...input(),page_number:0},{...input(),page_number:3},{...input(),page_number:1.5},{...input(),x_coordinate:-.1},{...input(),y_coordinate:1.1},{...input(),x_coordinate:'0.5'},{...input(),id:'bad'},{...input(),stamp_type_id:STAMP},{...input(),coordinate_space:'screen-pixels'},{...input(),sheet_id:SHEET_B}];
  for(const data of bad)assert.equal((await fetch(url,json('POST',data))).status,400,JSON.stringify(data));
  assert.equal((await fetch(`${base}/api/sheets/${FOREIGN_SHEET}/stamps`,json('POST',input()))).status,404);
  assert.equal((await fetch(url+'?page_number=1',{headers:{Origin:'https://untrusted.example'}})).status,403);
  assert.equal((await fetch(url+'?page_number=1&limit=201')).status,400);
  assert.equal((await fetch(url+'?page_number=1&offset=-1')).status,400);
  assert.equal((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{bad'})).status,400);
  assert.equal(f.records.size,0);
}));
test('storage errors do not report a stamp as saved',async()=>{
  const f=fixtureStore();f.store.create=async()=>{throw new Error('fixture unavailable');};
  const server=createApp(undefined,f.store).listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const address=server.address();assert.ok(address&&typeof address==='object');
  try{assert.equal((await fetch(`http://127.0.0.1:${address.port}/api/sheets/${SHEET_A}/stamps`,json('POST',input()))).status,502);}
  finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
