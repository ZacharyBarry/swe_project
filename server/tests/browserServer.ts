// Explicit test-only server: never used by dev:server or start:server.
// Records live in memory across browser refreshes, not in Supabase.
import { createApp } from '../src/app.js';
import { fixtureStore, SHEET_A, SHEET_B } from './stampFixtures.js';
import { testPdf } from './testPdf.js';
import { TEST_PROJECT_ID, type Sheet, type DrawingStore } from '../src/drawings.js';
const bytes=await testPdf();
const sheet=(id:string,name:string):Sheet=>({id,project_id:TEST_PROJECT_ID,filename:name,storage_path:'test-only',created_at:new Date().toISOString(),page_count:2});
const sheets=[sheet(SHEET_A,'TEST FIXTURE - two page drawing.pdf'),sheet(SHEET_B,'TEST FIXTURE - other drawing.pdf')];
const drawings:DrawingStore={async list(){return sheets;},async save(){throw new Error('Use the listed fixture drawings.');},async open(id){const s=sheets.find(s=>s.id===id);return s?{filename:s.filename,bytes:Uint8Array.from(bytes).buffer}:null;}};
const f=fixtureStore();
createApp(drawings,f.store).listen(3001,'127.0.0.1',()=>console.log('TEST ONLY: memory-backed API at 127.0.0.1:3001; this does not verify Supabase persistence.'));
