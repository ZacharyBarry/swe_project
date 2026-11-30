import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStamps, saveStamp, COORDINATE_SPACE } from './stampApi';

test('client follows stamp pagination and retries the same create ID/payload after a lost response',async()=>{
  const original=globalThis.fetch;
  const bodies:string[]=[];let get=0,post=0;
  globalThis.fetch=async(url,options)=>{
    if(options?.method==='POST'){
      bodies.push(String(options.body));post++;
      if(post===1)throw new Error('Simulated lost response');
      return new Response(JSON.stringify({id:'kept-id'}),{status:200});
    }
    get++;
    assert.match(String(url),get===1?/offset=0/:/offset=100/);
    return new Response(JSON.stringify({stamps:[{id:`stamp-${get}`}],next_offset:get===1?100:null}));
  };
  try{
    assert.equal((await loadStamps('sheet',2,new AbortController().signal)).length,2);
    const draft={id:'kept-id',stamp_type_id:'type',x_coordinate:.2,y_coordinate:.3};
    await assert.rejects(()=>saveStamp('sheet',2,draft),/lost response/);
    await saveStamp('sheet',2,draft);
    assert.equal(bodies[0],bodies[1]);assert.equal(JSON.parse(bodies[0]).coordinate_space,COORDINATE_SPACE);
  }finally{globalThis.fetch=original;}
});
