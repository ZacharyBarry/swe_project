import { Router, json } from 'express';
import { createClient } from '@supabase/supabase-js';

export const projectsRouter = Router();
projectsRouter.use(json({ limit: '8kb' }));
const client = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
projectsRouter.get('/', async (_req, res, next) => {
  try {
    const { data, error } = await client().from('projects').select('*').order('created_at');
    if (error) throw error;
    res.json(data);
  } catch (error) { next(error); }
});
projectsRouter.use('/:id', (req, res, next) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) { res.status(400).json({ error: 'Invalid project ID.' }); return; }
  next();
});
for (const method of ['post', 'patch'] as const) {
  projectsRouter[method](method === 'post' ? '/' : '/:id', async (req, res, next) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 100) { res.status(400).json({ error: 'Enter a project name of 1 to 100 characters.' }); return; }
    try {
      const table = client().from('projects');
      const query = method === 'post' ? table.insert({ name }) : table.update({ name }).eq('id', (req.params as { id: string }).id);
      const { data, error } = await query.select().maybeSingle();
      if (error) throw error;
      if (!data) { res.status(404).json({ error: 'Project not found.' }); return; }
      res.status(method === 'post' ? 201 : 200).json(data);
    } catch (error) { next(error); }
  });
}
projectsRouter.delete('/:id', async (req, res, next) => {
  try {
    const { data, error } = await client().from('projects').delete().eq('id', req.params.id).select('id');
    if (error?.code === '23503') { res.status(409).json({ error: 'This project has saved drawings and cannot be deleted.' }); return; }
    if (error) throw error;
    if (!data?.length) { res.status(404).json({ error: 'Project not found.' }); return; }
    res.status(204).end();
  } catch (error) { next(error); }
});
