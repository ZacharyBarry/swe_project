import type { Stamp, StampInput, StampStore } from '../src/stamps.js';
import { HttpError } from '../src/httpError.js';
export const SHEET_A='00000000-0000-4000-8000-000000000002';
export const SHEET_B='00000000-0000-4000-8000-000000000003';
export const FOREIGN_SHEET='00000000-0000-4000-8000-000000000004';
export const TYPE='00000000-0000-4000-8000-000000000101';
export const STAMP='00000000-0000-4000-8000-000000000201';
export const input = (id=STAMP): StampInput => ({id,stamp_type_id:TYPE,page_number:1,x_coordinate:.375,y_coordinate:.625,coordinate_space:'pdf-page-top-left-v1'});
export function fixtureStore() {
  const records=new Map<string,Stamp>();
  const store: StampStore={
    async types(){return [{id:TYPE,name:'Issue',icon:'issue'}];},
    async pageCount(id){return id===SHEET_A?2:id===SHEET_B?1:null;},
    async list(sheet,page,offset,limit){return [...records.values()].filter(s=>s.sheet_id===sheet&&s.page_number===page).sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id)).slice(offset,offset+limit);},
    async create(sheet,data){
      const prior=records.get(data.id);
      if(prior){
        if(prior.sheet_id===sheet&&prior.version===1&&Object.entries(data).every(([k,v])=>prior[k as keyof Stamp]===v))return {stamp:prior,created:false};
        throw new HttpError(409,'Stamp ID conflict.');
      }
      const stamp={...data,sheet_id:sheet,version:1,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};records.set(stamp.id,stamp);return {stamp,created:true};
    },
    async update(sheet,id,version,data){const s=records.get(id);if(!s||s.sheet_id!==sheet||s.version!==version)return null;const updated={...s,...data,version:version+1};records.set(id,updated);return updated;},
    async remove(sheet,id,version){const s=records.get(id);if(!s||s.sheet_id!==sheet||s.version!==version)return false;return records.delete(id);},
  };
  return {store,records};
}
