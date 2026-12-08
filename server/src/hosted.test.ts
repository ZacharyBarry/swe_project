import test from 'node:test';
import assert from 'node:assert/strict';
import { createHostedApp, type DB } from './hosted.js';

test('hosted API requires a confirmed email account and enforces project and report membership', async () => {
  const email = 'team@example.com';
  const userId = '00000000-0000-4000-8000-000000000021';
  let role: string | null = null;
  let lookups=0;
  let accountCreates=0;
  let granted: object | undefined;
  const db={
    auth:{admin:{createUser:async (data:{email:string;password:string;email_confirm:boolean}) => {
      assert.equal(data.email,'teammate@example.com');
      assert.equal(data.email_confirm,true);
      accountCreates++;
      return {data:{user:{id:userId}},error:null};
    }},getUser:async (token:string) => ({data:{user:token!=='invalid' ? {
      id:userId,email,email_confirmed_at:token==='unconfirmed' ? undefined : '2026-12-08',
      identities:[{provider:token==='social' ? 'google' : 'email'}],
    } : null},error:null})},
    rpc(action:string,args:{payload:object}) {
      assert.equal(action,'workspace_write');
      granted=args.payload;
      return {data:{},error:null};
    },
    from(table:string) {
      assert.equal(table,'project_members');
      lookups++;
      const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:role ? {role} : null,error:null})};
      return query;
    },
  };
  const app=createHostedApp(()=> db as unknown as DB);
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{ server.once('listening',resolve); server.once('error',reject); });
    const address=server.address();
    assert.ok(address && typeof address!=='string');
    const root='http://127.0.0.1:'+address.port;
    const authorized={headers:{Authorization:'Bearer allowed'}};
    const project='/api/projects/00000000-0000-4000-8000-000000000031/workspace';
    assert.equal((await fetch(root+'/api/health')).status,200);
    assert.equal((await fetch(root+project)).status,401);
    assert.equal((await fetch(root+project,{headers:{Authorization:'Bearer invalid'}})).status,401);
    assert.equal((await fetch(root+project,{headers:{Authorization:'Bearer unconfirmed'}})).status,401);
    assert.equal((await fetch(root+project,{headers:{Authorization:'Bearer social'}})).status,401);
    assert.equal(lookups,0);
    assert.equal((await fetch(root+project,authorized)).status,403);
    role='contractor';
    assert.equal((await fetch(root+project+'?report=1',authorized)).status,403);
    assert.equal((await fetch(root+'/api/unknown',authorized)).status,404);
    const create=()=>fetch(root+project.replace('/workspace','/accounts'),{
      method:'POST',headers:{...authorized.headers,'Content-Type':'application/json'},
      body:JSON.stringify({email:'Teammate@example.com',password:'strong-initial-password',role:'architect'}),
    });
    assert.equal((await create()).status,403);
    assert.equal(accountCreates,0);
    role='owner';
    assert.equal((await create()).status,201);
    assert.equal(accountCreates,1);
    assert.deepEqual(granted,{email:'teammate@example.com',role:'architect',verifiedUserId:userId});
  } finally { server.close(); }
});
