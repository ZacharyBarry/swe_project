import test from 'node:test';
import assert from 'node:assert/strict';
import { createHostedApp, type DB } from './hosted.js';

test('hosted API requires a confirmed email account and enforces project and report membership', async () => {
  const email = 'team@example.com';
  const userId = '00000000-0000-4000-8000-000000000021';
  let role: string | null = null;
  let lookups=0;
  let accountCreates=0;
  let generatedLinks=0;
  let passwordUpdates=0;
  const linkToken='a'.repeat(56);
  let granted: object | undefined;
  const db={
    auth:{
    verifyOtp:async ({token_hash}:{token_hash:string})=>({data:{user:token_hash===linkToken ? {id:userId} : null},error:token_hash===linkToken ? null : {code:'otp_expired',status:403}}),
    admin:{
      generateLink:async ({type,email}:{type:string;email:string})=>{
        assert.equal(type,'invite'); assert.equal(email,'teammate@example.com');
        generatedLinks++;
        return {data:{properties:{hashed_token:linkToken}},error:null};
      },
      updateUserById:async (target:string,data:{password:string;app_metadata:object})=>{
        assert.equal(target,userId);
        assert.equal(data.password,'chosen-new-password');
        assert.deepEqual(data.app_metadata,{punch_list_password_reset:false});
        passwordUpdates++;
        return {error:null};
      },
      createUser:async (data:{email:string;password:string;email_confirm:boolean}) => {
      assert.equal(data.email,'teammate@example.com');
      assert.equal(data.email_confirm,true);
      accountCreates++;
      return {data:{user:{id:userId}},error:null};
    }},getUser:async (token:string) => ({data:{user:token!=='invalid' ? {
      id:userId,email,email_confirmed_at:token==='unconfirmed' ? undefined : '2026-12-08',
      identities:[{provider:token==='social' ? 'google' : 'email'}],
      app_metadata:{punch_list_password_reset:token==='reset-required'},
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
    assert.equal((await fetch(root+project,{headers:{Authorization:'Bearer reset-required'}})).status,428);
    assert.equal(lookups,0);
    assert.equal((await fetch(root+project,authorized)).status,403);
    role='contractor';
    assert.equal((await fetch(root+project+'?report=1',authorized)).status,403);
    assert.equal((await fetch(root+'/api/unknown',authorized)).status,404);
    const create=()=>fetch(root+project.replace('/workspace','/accounts'),{
      method:'POST',headers:{...authorized.headers,'Content-Type':'application/json'},
      body:JSON.stringify({email:'Teammate@example.com',password:'strong-initial-password',role:'architect'}),
    });
    const invite=()=>fetch(root+project.replace('/workspace','/invitations'),{
      method:'POST',headers:{...authorized.headers,'Content-Type':'application/json'},
      body:JSON.stringify({email:'Teammate@example.com',role:'architect'}),
    });
    const setup=(token:string)=>fetch(root+'/api/account-link',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({type:'invite',token,password:'chosen-new-password'}),
    });
    assert.equal((await invite()).status,403);
    assert.equal(generatedLinks,0);
    const invalidFormat=await setup('b'.repeat(64));
    assert.equal(invalidFormat.status,400);
    assert.match((await invalidFormat.json()).error,/link is invalid/);
    assert.equal((await setup('b'.repeat(56))).status,400);
    assert.equal(passwordUpdates,0);
    assert.equal((await setup(linkToken)).status,204);
    assert.equal(passwordUpdates,1);
    assert.equal((await create()).status,403);
    assert.equal(accountCreates,0);
    role='owner';
    const invitation=await invite();
    assert.equal(invitation.status,201);
    assert.equal((await invitation.json()).token,linkToken);
    assert.equal(generatedLinks,1);
    assert.deepEqual(granted,{email:'teammate@example.com',role:'architect'});
    assert.equal((await create()).status,201);
    assert.equal(accountCreates,1);
    assert.deepEqual(granted,{email:'teammate@example.com',role:'architect',verifiedUserId:userId});
  } finally { server.close(); }
});

test('registered-account listing and deactivation are restricted to workspace administrators', async () => {
  const admin='00000000-0000-4000-8000-000000000021';
  const target='00000000-0000-4000-8000-000000000022';
  let targetOwnsProject=true;
  let changed=false;
  let restoreRole='contractor';
  let restoreWrites=0;
  let restored=false;
  let ownerRole='owner';
  const client={
    auth:{
      getUser:async (token:string)=>({data:{user:{
        id:token==='admin' ? admin : target,email:'test@example.com',email_confirmed_at:'2026-12-08',
        identities:[{provider:'email'}],app_metadata:{punch_list_account_disabled:token==='disabled'},
      }},error:null}),
      admin:{
        listUsers:async ()=>({data:{users:[{id:target,email:'teammate@example.com',email_confirmed_at:'2026-12-08',secret:'hidden'}]},error:null}),
        getUserById:async (id:string)=>{
          assert.equal(id,target);
          return {data:{user:{id,email:'teammate@example.com',email_confirmed_at:'2026-12-08',
            app_metadata:{punch_list_account_disabled:true}}},error:null};
        },
        updateUserById:async (id:string,update:{ban_duration:string})=>{
          assert.equal(id,target);
          if (update.ban_duration==='none') {
            assert.ok(restoreWrites>0);
            assert.deepEqual(update,{app_metadata:{punch_list_account_disabled:false},ban_duration:'none'});
            restored=true;
          } else {
            assert.deepEqual(update,{app_metadata:{punch_list_account_disabled:true},ban_duration:'876000h'});
            changed=true;
          }
          return {error:null};
        },
      },
    },
    rpc(action:string,args:{payload:object}) {
      assert.equal(action,'workspace_write');
      assert.deepEqual(args.payload,{email:'teammate@example.com',role:'contractor',verifiedUserId:target});
      restoreWrites++;
      return {data:{role:restoreRole,pending:false},error:null};
    },
    from(table:string) {
      let targetId='';
      const query={
        select:()=>query,
        eq:(key:string,value:string)=>{if(key==='user_id')targetId=value;return query;},
        maybeSingle:async()=>({data:targetId===admin ? {user_id:admin,role:ownerRole} : null,error:null}),
        limit:async()=>({data:targetOwnsProject ? [{project_id:'project'}] : [],error:null}),
      };
      assert.ok(['workspace_admins','project_members'].includes(table));
      return query;
    },
  };
  const server=createHostedApp(()=>client as unknown as DB).listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();
    assert.ok(address && typeof address!=='string');
    const url='http://127.0.0.1:'+address.port+'/api/workspace/accounts';
    const request=(token:string)=>fetch(url,{headers:{Authorization:'Bearer '+token}});
    const deactivate=(token:string,id:string)=>fetch(url+'/'+id,{
      method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({disabled:true}),
    });
    assert.equal((await request('member')).status,403);
    assert.equal((await request('disabled')).status,403);
    const directory=await request('admin');
    assert.deepEqual(await directory.json(),[{id:target,email:'teammate@example.com',confirmed:true,disabled:false}]);
    assert.equal((await deactivate('member',target)).status,403);
    assert.equal((await deactivate('admin',admin)).status,403);
    assert.equal((await deactivate('admin',target)).status,409);
    assert.equal(changed,false);
    targetOwnsProject=false;
    assert.equal((await deactivate('admin',target)).status,204);
    assert.equal(changed,true);
    const restore=(token:string)=>fetch('http://127.0.0.1:'+address.port+'/api/projects/00000000-0000-4000-8000-000000000031/members/'+target+'/restore',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({role:'contractor'}),
    });
    assert.equal((await restore('member')).status,403);
    ownerRole='architect';
    assert.equal((await restore('admin')).status,403);
    assert.equal(restoreWrites,0);
    ownerRole='owner';
    restoreRole='owner';
    assert.equal((await restore('admin')).status,409);
    assert.equal(restored,false);
    restoreRole='contractor';
    const response=await restore('admin');
    assert.equal(response.status,200);
    assert.equal((await response.json()).restored,true);
    assert.equal(restored,true);
  } finally {server.close();}
});

test('a password policy rejection can be retried without consuming the one-time link again', async () => {
  const token='a'.repeat(56);
  const user={id:'00000000-0000-4000-8000-000000000021',updated_at:'before-password-update',app_metadata:{}};
  let verifications=0;
  let writes=0;
  const verifier={auth:{verifyOtp:async ()=>{
    assert.equal(++verifications,1);
    return {data:{user,session:null},error:null};
  }}};
  const database={auth:{admin:{
    getUserById:async ()=>({data:{user},error:null}),
    updateUserById:async (_id:string,{password}:{password:string})=>{
      writes++;
      if (password==='a-rejected-password') return {error:{code:'weak_password'}};
      user.updated_at='after-password-update';
      return {error:null};
    },
  }}};
  const server=createHostedApp(()=>database as unknown as DB,()=>verifier as unknown as DB,'test-only-signing-key').listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();
    assert.ok(address && typeof address!=='string');
    const url='http://127.0.0.1:'+address.port+'/api/account-link';
    const submit=(password:string,cookie='')=>fetch(url,{
      method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},
      body:JSON.stringify({type:'invite',token,password}),
    });
    const first=await submit('a-rejected-password');
    assert.equal(first.status,400);
    const header=first.headers.get('set-cookie');
    assert.match(header ?? '',/HttpOnly/);
    assert.match(header ?? '',/SameSite=Strict/);
    const cookie=header?.split(';')[0];
    assert.equal((await submit('a-stronger-password',cookie)).status,204);
    assert.equal((await submit('a-third-distinct-password',cookie)).status,409);
    assert.equal(writes,2);
  } finally {server.close();}
});
