import { Router, json } from 'express';
import { COORDINATE_SPACE, type StampStore } from './stamps.js';
import { HttpError } from './httpError.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(400, 'Invalid drawing, stamp, or type ID.');
  return value.toLowerCase();
}
function integer(value: unknown, name: string, min = 1): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value >= Number.MAX_SAFE_INTEGER) {
    throw new HttpError(400, `Invalid ${name}.`);
  }
  return value;
}
function coordinate(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new HttpError(400, 'Stamp coordinates must be numbers between 0 and 1.');
  }
  return Math.round(value * 1e8) / 1e8;
}
function body(value: unknown, fields: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !fields.includes(key)) || fields.some(key => !(key in value))) {
    throw new HttpError(400, 'The stamp request has missing or unsupported fields.');
  }
  return value as Record<string, unknown>;
}
async function allowedSheet(store: StampStore, sheetId: string): Promise<number> {
  const count = await store.pageCount(sheetId);
  if (count === null) throw new HttpError(404, 'Drawing not found in this project.');
  return count;
}
async function allowedType(store: StampStore, typeId: string) {
  if (!(await store.types()).some(type => type.id === typeId)) throw new HttpError(400, 'Stamp type not found.');
}
const conflict = () => new HttpError(409, 'The stamp was changed or removed. Reload stamps before editing it.');

export function stampRoutes(getStore: () => StampStore) {
  const router = Router();
  router.use(json({ limit: '16kb' }));
  router.get('/stamp-types', async (_req, res) => { res.json(await getStore().types()); });
  router.get('/sheets/:sheetId/stamps', async (req, res) => {
    const sheetId = id(req.params.sheetId);
    const page = integer(Number(req.query.page_number), 'page number');
    const offset = integer(req.query.offset === undefined ? 0 : Number(req.query.offset), 'offset', 0);
    const limit = integer(req.query.limit === undefined ? 100 : Number(req.query.limit), 'limit');
    if (limit > 200) throw new HttpError(400, 'The maximum stamp page size is 200.');
    const store = getStore();
    if (page > await allowedSheet(store, sheetId)) throw new HttpError(400, 'The PDF does not contain that page.');
    const rows = await store.list(sheetId, page, offset, limit + 1);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ stamps: rows.slice(0, limit), next_offset: rows.length > limit ? offset + limit : null });
  });
  router.post('/sheets/:sheetId/stamps', async (req, res) => {
    const sheetId = id(req.params.sheetId);
    const data = body(req.body, ['id', 'stamp_type_id', 'page_number', 'x_coordinate', 'y_coordinate', 'coordinate_space']);
    if (data.coordinate_space !== COORDINATE_SPACE) throw new HttpError(400, 'Unsupported stamp coordinate system.');
    const input = { id: id(data.id), stamp_type_id: id(data.stamp_type_id),
      page_number: integer(data.page_number, 'page number'), x_coordinate: coordinate(data.x_coordinate),
      y_coordinate: coordinate(data.y_coordinate), coordinate_space: COORDINATE_SPACE };
    const store = getStore();
    if (input.page_number > await allowedSheet(store, sheetId)) throw new HttpError(400, 'The PDF does not contain that page.');
    await allowedType(store, input.stamp_type_id);
    const result = await store.create(sheetId, input);
    res.status(result.created ? 201 : 200).json(result.stamp);
  });
  router.patch('/sheets/:sheetId/stamps/:stampId', async (req, res) => {
    const sheetId = id(req.params.sheetId), stampId = id(req.params.stampId);
    const data = body(req.body, ['version', 'stamp_type_id', 'x_coordinate', 'y_coordinate']);
    const version = integer(data.version, 'version');
    if (version >= 2147483647) throw new HttpError(400, 'The stamp version cannot be incremented.');
    const input = { stamp_type_id: id(data.stamp_type_id), x_coordinate: coordinate(data.x_coordinate), y_coordinate: coordinate(data.y_coordinate) };
    const store = getStore();
    await allowedSheet(store, sheetId);
    await allowedType(store, input.stamp_type_id);
    const stamp = await store.update(sheetId, stampId, version, input);
    if (!stamp) throw conflict();
    res.json(stamp);
  });
  router.delete('/sheets/:sheetId/stamps/:stampId', async (req, res) => {
    const sheetId = id(req.params.sheetId), stampId = id(req.params.stampId);
    const version = integer(body(req.body, ['version']).version, 'version');
    if (version > 2147483647) throw new HttpError(400, 'Invalid stamp version.');
    const store = getStore();
    await allowedSheet(store, sheetId);
    if (!await store.remove(sheetId, stampId, version)) throw conflict();
    res.status(204).end();
  });
  return router;
}
