type Pointer = { pointerId: number; pointerType: string; clientX: number; clientY: number; buttons: number };
type ScrollPosition = { scrollLeft: number; scrollTop: number };

export class DrawingGesture {
  private active: { pointerId: number; x: number; y: number; left: number; top: number; dragged: boolean; pan: boolean } | null = null;
  private suppressClick = false;

  start(pointer: Pointer, scroll: ScrollPosition, pan: boolean) {
    this.suppressClick = false;
    this.active = { pointerId: pointer.pointerId, x: pointer.clientX, y: pointer.clientY,
      left: scroll.scrollLeft, top: scroll.scrollTop, dragged: false, pan };
  }

  move(pointer: Pointer): { left: number; top: number } | null {
    const gesture = this.active;
    if (!gesture || gesture.pointerId !== pointer.pointerId) return null;
    // Recover even if the release happened outside the browser and no up event arrived.
    if (pointer.pointerType === 'mouse' && (pointer.buttons & 1) === 0) {
      this.cancel(pointer.pointerId);
      return null;
    }
    if (Math.hypot(pointer.clientX - gesture.x, pointer.clientY - gesture.y) > 5) gesture.dragged = true;
    if (!gesture.pan || pointer.pointerType !== 'mouse' || !gesture.dragged) return null;
    return { left: gesture.left - (pointer.clientX - gesture.x), top: gesture.top - (pointer.clientY - gesture.y) };
  }

  end(pointerId: number) {
    if (!this.active || this.active.pointerId !== pointerId) return;
    this.suppressClick = this.active.dragged;
    this.active = null;
  }

  cancel(pointerId?: number) {
    if (!this.active || (pointerId !== undefined && this.active.pointerId !== pointerId)) return;
    this.suppressClick = true;
    this.active = null;
  }

  allowClick() {
    const allowed = !this.suppressClick;
    this.suppressClick = false;
    return allowed;
  }
}
