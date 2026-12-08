import { Router } from 'express';
import { actor, db, id, member, unwrap, write, type DB } from './hosted.js';
import { HttpError } from './httpError.js';
import { readPageCount } from './pdfMetadata.js';

const bucket = (kind: string) => kind === 'drawing' ? 'drawings' : 'workspace-media';
const maxBytes = (kind: string) => (kind === 'drawing' ? 10 : 2) * 1024 * 1024;

async function cleanup(client: DB) {
  const expires = new Date(Date.now() - 3 * 3600_000).toISOString();
  const old = unwrap(await client.from('workspace_uploads').select('id,kind,storage_path')
    .in('state',['pending','discarded']).lt('created_at',expires).limit(12));
  for (const row of old) {
    const result = await client.storage.from(bucket(row.kind)).remove([row.storage_path]);
    if (!result.error) {
      const {error} = await client.from('workspace_uploads').delete().eq('id',row.id).in('state',['pending','discarded']);
      if (error) throw error;
    }
  }
}

export function uploadRoutes() {
  const router=Router();
  router.post('/uploads', async (req,res) => {
    const client=db(res), who=actor(res);
    const {kind,filename,bytes,mime}=req.body ?? {};
    const allowed = kind==='drawing' ? ['application/pdf'] : kind==='avatar' ? ['image/jpeg','image/png','image/webp'] : ['image/jpeg','image/png'];
    if (!['drawing','attachment','avatar'].includes(kind) || typeof filename!=='string' || !filename.trim() || filename.length>255 ||
        !Number.isInteger(bytes) || bytes<1 || bytes>maxBytes(kind) || !allowed.includes(mime) ||
        (kind==='drawing' && !filename.toLowerCase().endsWith('.pdf'))) throw new HttpError(400,'Choose a supported file within the upload size limit.');
    const pid=kind==='avatar' ? null : id(req.body.projectId);
    const issueId=kind==='attachment' ? id(req.body.itemId) : null;
    if (pid) {
      const role=await member(client,who,pid,kind==='drawing' ? ['owner'] : undefined);
      if (issueId) {
        const item=unwrap(await client.from('punch_items').select('assignee_id,status').eq('id',issueId).eq('project_id',pid).maybeSingle());
        if (role==='contractor' && (item.assignee_id!==who.id || item.status==='Completed')) throw new HttpError(403,'This item is read-only.');
      }
    }
    await cleanup(client);
    const upload=crypto.randomUUID(), path=(pid ?? who.id)+'/'+upload;
    const {error}=await client.rpc('reserve_workspace_upload',{actor:who.id,project:pid,upload,category:kind,item:issueId,filename,object_path:path,byte_count:bytes});
    if (error) throw error;
    const signed=unwrap(await client.storage.from(bucket(kind)).createSignedUploadUrl(path));
    res.status(201).json({id:upload,path,token:signed.token,bucket:bucket(kind)});
  });
  router.post('/uploads/:upload/finish', async (req,res) => {
    const client=db(res), who=actor(res);
    const upload=unwrap(await client.from('workspace_uploads').select('*').eq('id',id(req.params.upload)).eq('user_id',who.id).maybeSingle());
    if (upload.state==='discarded' || (upload.state==='pending' && Date.now()-Date.parse(upload.created_at)>2*3600_000)) throw new HttpError(409,'This upload expired. Select the file again.');
    if (upload.project_id) await member(client,who,upload.project_id,upload.kind==='drawing' ? ['owner'] : undefined);
    if (upload.state==='ready') {
      res.json(upload.kind==='drawing' ? unwrap(await client.from('sheets').select('id,filename,created_at').eq('id',upload.id).maybeSingle()) : {});
      return;
    }
    const file=unwrap(await client.storage.from(bucket(upload.kind)).download(upload.storage_path));
    if (file.size!==upload.bytes) throw new HttpError(400,'Uploaded size did not match the selected file.');
    const data=Buffer.from(await file.arrayBuffer());
    if (upload.kind==='drawing') {
      const pages=await readPageCount(data);
      res.json(await write(client,who,upload.project_id,'finish-drawing',{uploadId:upload.id,pages}));
      return;
    }
    const jpeg=data.subarray(0,3).equals(Buffer.from([255,216,255]));
    const png=data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const webp=data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP';
    if (!jpeg && !png && !(webp && upload.kind==='avatar')) throw new HttpError(400,'Choose a valid supported image.');
    if (upload.kind==='attachment') {
      res.json(await write(client,who,upload.project_id,'finish-attachment',{uploadId:upload.id,itemId:upload.item_id,version:req.body?.version}));
    } else {
      const {error}=await client.rpc('set_workspace_avatar',{actor:who.id,upload:upload.id});
      if (error) throw error;
      res.json({});
    }
  });
  router.delete('/me/avatar', async (_req,res) => {
    const {error}=await db(res).rpc('set_workspace_avatar',{actor:actor(res).id,upload:null});
    if (error) throw error;
    res.status(204).end();
  });
  return router;
}
