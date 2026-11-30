export function zoomFromWheel(zoom: number, deltaY: number, deltaMode: number, pageHeight: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return zoom;
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1);
  const next = zoom * Math.exp(-Math.max(-240, Math.min(240, pixels)) * .002);
  return Math.max(.5, Math.min(3, Math.round(next * 10000) / 10000));
}

export type ZoomAnchor = { x: number; y: number; clientX: number; clientY: number };
type Bounds = { left: number; top: number; width: number; height: number };

export function scrollToZoomAnchor(anchor: ZoomAnchor, bounds: Bounds, left: number, top: number) {
  return { left: left + bounds.left + anchor.x * bounds.width - anchor.clientX,
    top: top + bounds.top + anchor.y * bounds.height - anchor.clientY };
}
