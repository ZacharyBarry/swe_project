import express, { type Request, type Response } from 'express';
import { backendSupabase, passwordLinkSupabase } from './supabase.js';
import {clearPasswordLink,readPasswordLink,rememberPasswordLink} from './passwordLinkRetry.js';
import { stampRoutes } from './stampRoutes.js';
import { createStampStore } from './stamps.js';
import { uploadRoutes } from './hostedUploads.js';
import { HttpError } from './httpError.js';

export type DB = ReturnType<typeof backendSupabase>;
export type Actor = {id: string; email: string};
const roles = ['owner','architect','contractor'];

export function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, 'Invalid record ID.');
  }
  return value.toLowerCase();
}
function name(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) throw new HttpError(400, 'Enter a name of 1 to 100 characters.');
  return value.trim();
}
export function unwrap<T>(result: {data: T; error: unknown}): NonNullable<T> {
  if (result.error) throw result.error;
  if (result.data == null) throw new HttpError(404, 'Record unavailable.');
  return result.data;
}

export const db = (res: Response): DB => res.locals.db;
export const actor = (res: Response): Actor => res.locals.actor;
const project = (req: Request) => id(req.params.project ?? req.query.projectId);

export async function member(client: DB, who: Actor, pid: string, allowed = roles) {
  const result = await client.from('project_members').select('role').eq('project_id', pid).eq('user_id', who.id).maybeSingle();
  if (result.error) throw result.error;
  if (!result.data || !allowed.includes(result.data.role)) throw new HttpError(403, 'Project access required.');
  return result.data.role as string;
}

export async function write(client: DB, who: Actor, pid: string | null, action: string, payload: object) {
  return unwrap(await client.rpc('workspace_write', {actor:who.id, project:pid, action, payload}));
}

async function rows<T>(query: (first: number, last: number) => PromiseLike<{data: T[] | null; error: unknown}>) {
  const all: T[] = [];
  for (let start = 0; ; start += 200) {
    const page = unwrap(await query(start, start + 199));
    all.push(...page);
    if (page.length < 200) return all;
  }
}
export async function signedRead(client: DB, bucket: string, path: string) {
  return unwrap(await client.storage.from(bucket).createSignedUrl(path, 60)).signedUrl;
}

function passwordInput(value:unknown): string {
  if (typeof value!=='string' || value.length<12 || Buffer.byteLength(value,'utf8')>72) {
    throw new HttpError(400,'Use a password of at least 12 characters and at most 72 bytes.');
  }
  return value;
}

async function saveNewPassword(client:DB,userId:string,password:string) {
  const {error}=await client.auth.admin.updateUserById(userId,{password,app_metadata:{punch_list_password_reset:false}});
  if (error?.code==='weak_password' || error?.code==='same_password') throw new HttpError(400,'Choose a different, stronger password.');
  if (error) throw error;
}

export function createHostedApp(getDb = backendSupabase,getVerificationClient=getDb,retryKey=process.env.SUPABASE_SECRET_KEY) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (_req,res,next) => { res.setHeader('Cache-Control','private, no-store'); next(); });
  app.get('/api/health', (_req,res) => res.json({status:'ok',service:'punch-list-api'}));
  app.post('/api/account-link',express.json({limit:'4kb'}),async (req,res) => {
    const {type,token}=req.body ?? {};
    const password=passwordInput(req.body?.password);
    if ((type!=='invite' && type!=='recovery') || typeof token!=='string' || !/^[a-f0-9]{56}$/i.test(token)) {
      throw new HttpError(400,'This link is invalid. Ask for a fresh link.');
    }
    const client=getDb();
    const retry=retryKey ? readPasswordLink(req,retryKey,token) : undefined;
    if (retry) {
      const current=await client.auth.admin.getUserById(retry.userId);
      if (current.error) throw current.error;
      const user=current.data.user;
      if (!user || user.updated_at!==retry.updatedAt) {
        clearPasswordLink(res);
        throw new HttpError(409,'This link was already verified and the account changed. Try signing in with the password you chose.');
      }
      if (user.app_metadata?.punch_list_account_disabled===true) throw new HttpError(403,'This account is deactivated. Ask your administrator to restore access.');
      await saveNewPassword(client,retry.userId,password);
    } else {
      const verified=await getVerificationClient().auth.verifyOtp({type,token_hash:token});
      const user=verified.data.user;
      if (verified.error || !user) {
        const code=verified.error?.code;
        console.warn('Password link verification failed', {type,code,status:verified.error?.status});
        if (code==='user_banned') throw new HttpError(403,'This account is deactivated. Ask your administrator to restore access before trying again.');
        if (code==='otp_expired') throw new HttpError(400,'This link is invalid, used, or was replaced. Try signing in if you already saved a password. Otherwise ask for the newest link.');
        if (verified.error?.status===429) throw new HttpError(429,'Too many attempts. Wait a minute and retry this link.');
        throw new HttpError(503,'Password link verification is temporarily unavailable. Try the same link again shortly.');
      }
      if (user.app_metadata?.punch_list_account_disabled===true) throw new HttpError(403,'This account is deactivated. Ask your administrator to restore access.');
      if (retryKey && user.updated_at) rememberPasswordLink(res,retryKey,token,user.id,user.updated_at);
      if (verified.data.session) await client.auth.admin.signOut(verified.data.session.access_token,'global');
      await saveNewPassword(client,user.id,password);
    }
    clearPasswordLink(res);
    res.status(204).end();
  });
  app.use('/api', async (req,res,next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '')?.[1];
    if (!token) throw new HttpError(401,'Sign in to continue.');
    const client = getDb();
    const {data,error} = await client.auth.getUser(token);
    const user = data.user;
    if (error || !user?.email || !user.email_confirmed_at ||
      !user.identities?.some(identity => identity.provider === 'email')) {
      throw new HttpError(401,'Sign in with your confirmed email account.');
    }
    if (user.app_metadata?.punch_list_account_disabled===true) throw new HttpError(403,'This account has been deactivated. Contact your workspace administrator.');
    if (user.app_metadata?.punch_list_password_reset===true && !(req.method==='POST' && req.path==='/me/complete-password-reset')) {
      throw new HttpError(428,'Set a new password before continuing.');
    }
    res.locals.actor = {id:user.id,email:user.email.toLowerCase()} satisfies Actor;
    res.locals.db = client;
    next();
  });
  app.use('/api', express.json({limit:'32kb'}));

  app.post('/api/me/complete-password-reset', async (req,res) => {
    const who=actor(res);
    const password=passwordInput(req.body?.password);
    const current=req.body?.current;
    if (typeof current!=='string' || current===password) throw new HttpError(400,'Enter your current password and choose a different new password.');
    const verified=await getDb().auth.signInWithPassword({email:who.email,password:current});
    if (verified.error || verified.data.user?.id!==who.id) throw new HttpError(400,'The current password is incorrect.');
    await saveNewPassword(db(res),who.id,password);
    if (verified.data.session) await db(res).auth.admin.signOut(verified.data.session.access_token,'global');
    res.status(204).end();
  });
  async function workspaceAdmin(client:DB,userId:string) {
    const result=await client.from('workspace_admins').select('user_id').eq('user_id',userId).maybeSingle();
    if (result.error) throw result.error;
    return Boolean(result.data);
  }

  app.get('/api/workspace/accounts',async (_req,res)=>{
    const client=db(res);
    if (!await workspaceAdmin(client,actor(res).id)) throw new HttpError(403,'Workspace administrator access required.');
    const accounts=[];
    for (let page=1;;page++) {
      const result=await client.auth.admin.listUsers({page,perPage:100});
      if (result.error) throw result.error;
      accounts.push(...result.data.users.filter(user=>user.email).map(user=>({
        id:user.id,email:user.email,confirmed:Boolean(user.email_confirmed_at),
        disabled:user.app_metadata?.punch_list_account_disabled===true,
      })));
      if (result.data.users.length<100) break;
    }
    res.json(accounts);
  });

  app.patch('/api/workspace/accounts/:user',async (req,res)=>{
    const client=db(res), target=id(req.params.user);
    if (!await workspaceAdmin(client,actor(res).id)) throw new HttpError(403,'Workspace administrator access required.');
    const {disabled}=req.body ?? {};
    if (typeof disabled!=='boolean') throw new HttpError(400,'Choose whether to deactivate the account.');
    if (target===actor(res).id || await workspaceAdmin(client,target)) {
      throw new HttpError(403,'Workspace administrator accounts are managed separately.');
    }
    if (disabled) {
      const ownership=unwrap(await client.from('project_members').select('project_id').eq('user_id',target).eq('role','owner').limit(1));
      if (ownership.length) throw new HttpError(409,'Transfer or change this person’s project owner roles before deactivating their account.');
    }
    const result=await client.auth.admin.updateUserById(target,{
      app_metadata:{punch_list_account_disabled:disabled},
      ban_duration:disabled ? '876000h' : 'none',
    });
    if (result.error) throw result.error;
    res.status(204).end();
  });

  app.get('/api/me', async (_req,res) => {
    const client = db(res), who = actor(res);
    const {error} = await client.rpc('bind_workspace_user',{actor:who.id,address:who.email});
    if (error) throw error;
    const profile = unwrap(await client.from('profiles').select('name,avatar_path,walkthrough_version').eq('user_id',who.id).single());
    const admin = unwrap(await client.from('workspace_admins').select('user_id').eq('user_id',who.id));
    res.json({...who,name:profile.name,tourVersion:profile.walkthrough_version,canCreate:admin.length>0,avatar:profile.avatar_path ? await signedRead(client,'workspace-media',profile.avatar_path) : undefined});
  });
  app.post('/api/me/walkthrough', async (_req,res) => {
    const {error}=await db(res).from('profiles').update({walkthrough_version:2}).eq('user_id',actor(res).id);
    if (error) throw error;
    res.status(204).end();
  });
  app.patch('/api/me', async (req,res) => {
    const {error}=await db(res).from('profiles').update({name:name(req.body?.name)}).eq('user_id',actor(res).id);
    if (error) throw error;
    res.status(204).end();
  });
  function projectFields(body:Record<string,unknown> = {}) {
    const title=typeof body.name==='string' ? body.name.trim() : '';
    if (!title || title.length>150) throw new HttpError(400,'Enter a project name of 1 to 150 characters.');
    if ((typeof body.description==='string' && body.description.length>2000) ||
        (typeof body.location==='string' && body.location.length>150)) throw new HttpError(400,'Shorten the project description or location.');
    return {name:title,description:typeof body.description==='string' ? body.description.trim() : undefined,
      location:typeof body.location==='string' ? body.location.trim() : undefined};
  }

  app.get('/api/projects', async (_req,res) => {
    const projects = await rows((from,to) => db(res).from('project_members')
      .select('role,projects(id,name,description,location)').eq('user_id',actor(res).id).order('project_id').range(from,to));
    res.json(projects.map(row => ({...row.projects,role:row.role})));
  });
  app.post('/api/projects', async (req,res) => res.status(201).json(await write(db(res),actor(res),null,'create-project',projectFields(req.body))));
  app.patch('/api/projects/:project', async (req,res) => res.json(await write(db(res),actor(res),project(req),'rename-project',projectFields(req.body))));
  app.delete('/api/projects/:project', async (req,res) => {
    await write(db(res),actor(res),project(req),'delete-project',{});
    res.status(204).end();
  });

  app.get('/api/projects/:project/workspace', async (req,res) => {
    const client=db(res), pid=project(req);
    const role=await member(client,actor(res),pid,req.query.report==='1' ? ['owner','architect'] : undefined);
    const [items, memberships, links, comments, files] = await Promise.all([
      rows((from,to) => client.from('punch_items').select('*').eq('project_id',pid).order('id').range(from,to)),
      rows((from,to) => client.from('project_members').select('user_id,email,role,display_name,profiles(name,avatar_path)').eq('project_id',pid).order('email').range(from,to)),
      rows((from,to) => client.from('stamp_links').select('stamp_id,item_id,stamps!inner(sheet_id,page_number,sheets!inner(project_id,filename,sheet_number))')
        .eq('stamps.sheets.project_id',pid).order('stamp_id').range(from,to)),
      rows((from,to) => client.from('issue_comments').select('*,punch_items!inner(project_id)').eq('punch_items.project_id',pid).order('created_at').order('id').range(from,to)),
      rows((from,to) => client.from('issue_files').select('id,item_id,filename,punch_items!inner(project_id)').eq('punch_items.project_id',pid).order('id').range(from,to)),
    ]);
    const identities = await Promise.all(memberships.map(async entry => {
      const profile = entry.profiles as unknown as {name:string;avatar_path:string|null} | null;
      return {id:entry.user_id,role:entry.role,name:entry.display_name ?? profile?.name ?? (role==='owner' ? entry.email : 'Contractor'),
        email:role==='owner' ? entry.email : undefined,
        avatar:role==='owner' && profile?.avatar_path ? await signedRead(client,'workspace-media',profile.avatar_path) : undefined};
    }));
    const roster = new Map(identities.map(entry => [entry.id,entry.name]));
    res.json({role,members:role==='owner' ? identities : identities.filter(entry => entry.id && entry.role==='contractor'),
      items:items.map(item => ({
        id:item.id,version:item.version,title:item.title,description:item.description,category:item.category,roomLocation:item.room_location,
        status:item.status,approval:item.approval,assignee:item.assignee_id ? {id:item.assignee_id,name:roster.get(item.assignee_id) ?? 'Contractor'} : null,
        comments:comments.filter(comment => comment.item_id===item.id).map(comment => ({
          id:comment.id,author:{id:comment.author_id,name:comment.author_name},text:comment.body,createdAt:comment.created_at,simulated:false,
          parentId:comment.parent_id,version:comment.version,removed:comment.removed,changedBy:comment.changed_by,
        })),
        attachments:files.filter(file => file.item_id===item.id).map(file => ({id:file.id,filename:file.filename})),
      })),
      links:Object.fromEntries(links.map(link => {
        const stamp=link.stamps as unknown as {sheet_id:string;page_number:number;sheets:{filename:string;sheet_number:number}};
        return [link.stamp_id,{stampId:link.stamp_id,itemId:link.item_id,sheetId:stamp.sheet_id,page:stamp.page_number,filename:'Sheet '+stamp.sheets.sheet_number+' · '+stamp.sheets.filename}];
      })),
    });
  });

  app.post('/api/projects/:project/invitations', async (req,res) => {
    const client=db(res), who=actor(res), pid=project(req);
    await member(client,who,pid,['owner']);
    const {email,role}=req.body ?? {};
    if (typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !roles.includes(role)) {
      throw new HttpError(400,'Enter a valid email and project role.');
    }
    const address=email.trim().toLowerCase();
    const existing=await client.from('project_members').select('role,user_id').eq('project_id',pid).eq('email',address).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data?.user_id) throw new HttpError(409,'That account already exists. Choose Grant access to check their project access.');
    const invite=await client.auth.admin.generateLink({type:'invite',email:address});
    if (invite.error) {
      if (['email_exists','user_already_exists'].includes(invite.error.code ?? '')) {
        throw new HttpError(409,'That account already exists. Choose Grant access to add them to this project.');
      }
      throw invite.error;
    }
    const access=await write(client,who,pid,'grant',{email:address,role});
    res.status(201).json({...access,email:address,token:invite.data.properties.hashed_token});
  });

  app.post('/api/projects/:project/members/:user/restore', async (req,res) => {
    const client=db(res), who=actor(res), pid=project(req), target=id(req.params.user);
    if (!await workspaceAdmin(client,who.id)) throw new HttpError(403,'Workspace administrator access required.');
    await member(client,who,pid,['owner']);
    const {role}=req.body ?? {};
    if (!roles.includes(role)) throw new HttpError(400,'Choose a project role.');
    if (target===who.id || await workspaceAdmin(client,target)) {
      throw new HttpError(403,'Workspace administrator accounts are managed separately.');
    }
    const {data,error}=await client.auth.admin.getUserById(target);
    if (error) throw error;
    const account=data.user;
    if (!account?.email || !account.email_confirmed_at) throw new HttpError(409,'This account must finish its invitation first.');
    const access=await write(client,who,pid,'grant',{email:account.email,role,verifiedUserId:target});
    if (access.pending || access.role!==role) {
      throw new HttpError(409,'Check the existing membership and save the correct project role before restoring sign-in.');
    }
    if (account.app_metadata?.punch_list_account_disabled===true) {
      const update=await client.auth.admin.updateUserById(target,{
        app_metadata:{punch_list_account_disabled:false},ban_duration:'none',
      });
      if (update.error) throw new HttpError(503,'Project role saved. Reactivation did not complete. Retry to restore sign-in.');
    }
    res.json({...access,restored:true});
  });

  app.post('/api/projects/:project/members/:user/password-reset', async (req,res) => {
    const client=db(res), who=actor(res), pid=project(req), target=id(req.params.user);
    const admin=await client.from('workspace_admins').select('user_id').eq('user_id',who.id).maybeSingle();
    if (admin.error) throw admin.error;
    if (!admin.data) throw new HttpError(403,'Workspace administrator access required.');
    await member(client,who,pid,['owner']);
    await member(client,{id:target,email:''},pid);
    if (target===who.id) throw new HttpError(400,'Use Change password for your own account.');
    const result=await client.auth.admin.getUserById(target);
    if (result.error) throw result.error;
    if (result.data.user?.app_metadata?.punch_list_account_disabled===true) {
      throw new HttpError(409,'Restore this account before sending a password reset link.');
    }
    const address=result.data.user?.email;
    if (!address || !result.data.user?.email_confirmed_at) throw new HttpError(400,'The member must finish setting up their account first.');
    const reset=await client.auth.admin.generateLink({type:'recovery',email:address});
    if (reset.error) throw reset.error;
    if (reset.data.user?.id!==target) throw new HttpError(409,'Account email changed. Reload the project and try again.');
    const updated=await client.auth.admin.updateUserById(target,{app_metadata:{punch_list_password_reset:true}});
    if (updated.error) throw updated.error;
    res.json({email:address,token:reset.data.properties.hashed_token});
  });

  app.post('/api/projects/:project/accounts', async (req,res) => {
    const client=db(res), who=actor(res), pid=project(req);
    await member(client,who,pid,['owner']);
    const {email,password,role}=req.body ?? {};
    if (typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof role!=='string' || !roles.includes(role) ||
      typeof password!=='string' || password.length<12 || Buffer.byteLength(password,'utf8')>72) {
      throw new HttpError(400,'Enter a valid email and role, and a password of at least 12 characters and at most 72 bytes.');
    }
    const address=email.trim().toLowerCase();
    const result=await client.auth.admin.createUser({email:address,password,email_confirm:true});
    if (result.error) {
      if (['email_exists','user_already_exists'].includes(result.error.code ?? '')) {
        throw new HttpError(409,'That account already exists. Choose Grant access to add them to this project.');
      }
      if (result.error.code==='weak_password') throw new HttpError(400,'Choose a stronger initial password.');
      throw result.error;
    }
    try {
      const access = await write(client,who,pid,'grant',{email:address,role,verifiedUserId:result.data.user?.id});
      res.status(201).json({...access,email:address});
    } catch {
      res.status(202).json({email:address,role,needsGrant:true});
    }
  });

  app.post('/api/projects/:project/actions/:action', async (req,res) => {
    const action=req.params.action;
    if (!['create','edit','assign','status','comment','edit-comment','remove-comment','approve','place','link','grant','change-role','remove','rename-member','remove-file'].includes(action)) {
      throw new HttpError(404,'Action unavailable.');
    }
    const data=req.body ?? {};
    if (['grant','change-role'].includes(action) && (typeof data.email!=='string' || data.email.length>254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()) || !roles.includes(data.role))) throw new HttpError(400,'Enter an email and project role.');
    if (action==='rename-member') data.name=name(data.name);
    const payload = action==='grant' ? {email:data.email,role:data.role} : data;
    res.json(await write(db(res),actor(res),project(req),action,payload));
  });

  app.get('/api/projects/:project/items/:item/activity', async (req,res) => {
    const client=db(res), pid=project(req), item=id(req.params.item);
    await member(client,actor(res),pid);
    unwrap(await client.from('punch_items').select('id').eq('project_id',pid).eq('id',item).maybeSingle());
    const events=await rows((from,to)=>client.from('item_activity')
      .select('id,actor_id,occurred_at,kind,previous_value,next_value').eq('item_id',item).order('id',{ascending:false}).range(from,to));
    const ids=[...new Set(events.flatMap(event=>[event.actor_id,...(event.kind==='assignment' ? [event.previous_value,event.next_value] : [])])
      .filter((value):value is string=>typeof value==='string'))];
    const names=new Map<string,string>();
    for(let offset=0;offset<ids.length;offset+=100) {
      const profiles=unwrap(await client.from('profiles').select('user_id,name').in('user_id',ids.slice(offset,offset+100)));
      for(const profile of profiles) names.set(profile.user_id,profile.name);
    }
    const assignee=(value:string|null)=>value ? names.get(value) ?? 'Former member' : 'Unassigned';
    res.json(events.map(event=>({id:event.id,kind:event.kind,at:event.occurred_at,who:names.get(event.actor_id),
      from:event.kind==='assignment' ? assignee(event.previous_value) : event.kind==='status' ? event.previous_value : null,
      to:event.kind==='assignment' ? assignee(event.next_value) : event.kind==='status' ? event.next_value :
        event.kind==='approval' ? (event.next_value ? 'Approved' : 'Approval cleared') : 'Imported state'})));
  });

  app.get('/api/projects/:project/items/:item/comments/:comment/history', async (req,res) => {
    const client=db(res), pid=project(req);
    await member(client,actor(res),pid,['owner']);
    const item=id(req.params.item), comment=id(req.params.comment);
    unwrap(await client.from('punch_items').select('id').eq('project_id',pid).eq('id',item).maybeSingle());
    unwrap(await client.from('issue_comments').select('id').eq('item_id',item).eq('id',comment).maybeSingle());
    res.json(await rows((from,to)=>client.from('comment_revisions')
      .select('version,body,actor_name,occurred_at,operation,reason').eq('comment_id',comment)
      .order('version').range(from,to)));
  });

  app.get('/api/sheets', async (req,res) => {
    const pid=project(req);
    await member(db(res),actor(res),pid);
    res.json(await rows((from,to) => db(res).from('sheets').select('id,filename,created_at').eq('project_id',pid).order('created_at',{ascending:false}).order('id').range(from,to)));
  });
  app.delete('/api/sheets/:sheetId', async (req,res) => {
    await write(db(res),actor(res),project(req),'delete-sheet',{sheetId:id(req.params.sheetId)});
    res.status(204).end();
  });

  app.get('/api/sheets/:sheetId/file', async (req,res) => {
    const pid=project(req);
    await member(db(res),actor(res),pid);
    const sheet=unwrap(await db(res).from('sheets').select('storage_path').eq('id',id(req.params.sheetId)).eq('project_id',pid).maybeSingle());
    res.json({url:await signedRead(db(res),'drawings',sheet.storage_path)});
  });
  app.get('/api/projects/:project/photos/:file', async (req,res) => {
    const pid=project(req);
    await member(db(res),actor(res),pid);
    const file=unwrap(await db(res).from('issue_files').select('storage_path,punch_items!inner(project_id)')
      .eq('id',id(req.params.file)).eq('punch_items.project_id',pid).maybeSingle());
    res.json({url:await signedRead(db(res),'workspace-media',file.storage_path)});
  });
  app.use('/api', uploadRoutes());
  app.use('/api/sheets/:sheetId/stamps', async (req,res,next) => {
    const sheet=unwrap(await db(res).from('sheets').select('project_id').eq('id',id(req.params.sheetId)).maybeSingle());
    await member(db(res),actor(res),sheet.project_id,req.method==='GET' ? roles : ['owner','architect']);
    next();
  });
  app.use('/api', stampRoutes(() => createStampStore()));
  app.use('/api', (_req,res) => res.status(404).json({error:'API route unavailable.'}));
  const errors: express.ErrorRequestHandler = (error,_req,res,_next) => {
    if (error instanceof HttpError) { res.status(error.status).json({error:error.message}); return; }
    if (error.type==='entity.too.large' || error.type==='entity.parse.failed') { res.status(error.status).json({error:'Invalid API request body.'}); return; }
    const status: Record<string,number> = {'42501':403,'P0002':404,'23505':409,'23503':409,'40001':409,'23514':400,'22P02':400,'22023':400,'23502':400};
    if (status[error.code]) {
      const show = ['40001','42501','P0002'].includes(error.code) ||
        (error.code==='23514' && /^(Upload quota|The project must retain|Choose a contractor)/.test(error.message));
      res.status(status[error.code]).json({error: show ? error.message : 'The requested change is invalid or conflicts with saved data.'});
      return;
    }
    console.error('Hosted API failure', error.code ?? error.name);
    res.status(503).json({error:'The service could not complete this request. Try again shortly.'});
  };
  app.use(errors);
  return app;
}

export const hostedApp = createHostedApp(backendSupabase,passwordLinkSupabase);
