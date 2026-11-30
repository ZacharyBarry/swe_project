export type Position = { x_coordinate: number; y_coordinate: number };
export type Viewport = {
  width: number; height: number; viewBox: number[];
  convertToPdfPoint(x: number, y: number): number[];
  convertToViewportPoint(x: number, y: number): number[];
};
type Rect = { left: number; top: number; width: number; height: number };
function bounds(view: Viewport) {
  const [x1, y1, x2, y2] = view.viewBox;
  const left = Math.min(x1, x2), top = Math.max(y1, y2);
  const width = Math.abs(x2 - x1), height = Math.abs(y2 - y1);
  if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('Invalid PDF page bounds.');
  return { left, top, width, height };
}
export function pointFromClient(clientX: number, clientY: number, rect: Rect, view: Viewport): Position | null {
  if (![clientX, clientY, rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) return null;
  const rx = (clientX - rect.left) / rect.width, ry = (clientY - rect.top) / rect.height;
  if (rx < 0 || rx > 1 || ry < 0 || ry > 1) return null;
  const [px, py] = view.convertToPdfPoint(rx * view.width, ry * view.height);
  const b = bounds(view), x = (px - b.left) / b.width, y = (b.top - py) / b.height;
  if (![x, y].every(Number.isFinite) || x < -1e-8 || x > 1 + 1e-8 || y < -1e-8 || y > 1 + 1e-8) return null;
  return { x_coordinate: Math.max(0, Math.min(1, x)), y_coordinate: Math.max(0, Math.min(1, y)) };
}
export function pointToDisplay(point: Position, view: Viewport) {
  const b = bounds(view);
  const [x, y] = view.convertToViewportPoint(b.left + point.x_coordinate * b.width, b.top - point.y_coordinate * b.height);
  return { left: 100 * x / view.width, top: 100 * y / view.height };
}
