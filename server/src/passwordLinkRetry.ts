import {createHmac,timingSafeEqual} from 'node:crypto';
import type {Request,Response} from 'express';

const cookieName='punch_list_password_retry';
const path='/api/account-link';
const lifetime=5*60*1000;
type VerifiedLink={userId:string;updatedAt:string;expires:number};

export function rememberPasswordLink(res:Response,key:string,token:string,userId:string,updatedAt:string) {
  const data=Buffer.from(JSON.stringify({userId,updatedAt,expires:Date.now()+lifetime})).toString('base64url');
  const signature=createHmac('sha256',key).update(token+'.'+data).digest('base64url');
  res.cookie(cookieName,data+'.'+signature,{path,httpOnly:true,sameSite:'strict',secure:Boolean(process.env.VERCEL),maxAge:lifetime});
}

export function readPasswordLink(req:Request,key:string,token:string):VerifiedLink|undefined {
  const cookie=req.get('cookie')?.split(';').map(value=>value.trim()).find(value=>value.startsWith(cookieName+'='));
  const [data,signature]=cookie?.slice(cookieName.length+1).split('.') ?? [];
  if (!data || !signature || !/^[A-Za-z0-9_-]+$/.test(data) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return;
  const expected=createHmac('sha256',key).update(token+'.'+data).digest();
  const supplied=Buffer.from(signature,'base64url');
  if (supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) return;
  const saved=JSON.parse(Buffer.from(data,'base64url').toString('utf8')) as VerifiedLink;
  return saved.expires>Date.now() ? saved : undefined;
}

export function clearPasswordLink(res:Response) {
  res.clearCookie(cookieName,{path,httpOnly:true,sameSite:'strict',secure:Boolean(process.env.VERCEL)});
}
