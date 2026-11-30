import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DrawingGesture } from './drawingGesture';

const mouse = (clientX: number, clientY: number, buttons = 1, pointerId = 1) => ({ pointerId, pointerType: 'mouse', clientX, clientY, buttons });
const scroll = { scrollLeft: 100, scrollTop: 200 };

test('panning stops on release and starts again only with a new press', () => {
  const gesture = new DrawingGesture();
  gesture.start(mouse(100,100), scroll, true);
  assert.deepEqual(gesture.move(mouse(70,60)), { left:130, top:240 });
  gesture.end(1);
  assert.equal(gesture.move(mouse(40,20,0)), null);
  assert.equal(gesture.move(mouse(20,10,1)), null);
  assert.equal(gesture.allowClick(), false);
  gesture.start(mouse(40,20), {scrollLeft:130,scrollTop:240}, true);
  assert.deepEqual(gesture.move(mouse(30,10)), {left:140,top:250});
});

test('lost capture, cancellation, focus loss, and a missing mouseup stop panning', () => {
  for (const cancel of [(g: DrawingGesture) => g.cancel(1), (g: DrawingGesture) => g.cancel(),
    (g: DrawingGesture) => { assert.equal(g.move(mouse(60,60,0)), null); }]) {
    const gesture = new DrawingGesture();
    gesture.start(mouse(100,100), scroll, true);
    gesture.move(mouse(80,80));
    cancel(gesture);
    assert.equal(gesture.move(mouse(20,20)), null);
    assert.equal(gesture.allowClick(), false);
  }
});

test('a placement tap is allowed, while dragging or cancelled touch does not place a stamp', () => {
  const gesture = new DrawingGesture();
  gesture.start(mouse(100,100), scroll, false);
  gesture.end(1);
  assert.equal(gesture.allowClick(), true);
  gesture.start(mouse(100,100), scroll, false);
  assert.equal(gesture.move(mouse(80,80)), null);
  gesture.end(1);
  assert.equal(gesture.allowClick(), false);
  const touch = {...mouse(100,100),pointerType:'touch'};
  gesture.start(touch, scroll, true);
  assert.equal(gesture.move({...touch,clientX:60}), null);
  gesture.cancel(1);
  assert.equal(gesture.allowClick(), false);
  gesture.start(touch, scroll, false);
  gesture.end(1);
  assert.equal(gesture.allowClick(), true);
});

test('another pointer cannot move or end the active gesture', () => {
  const gesture = new DrawingGesture();
  gesture.start(mouse(100,100), scroll, true);
  gesture.end(2);
  gesture.cancel(2);
  assert.equal(gesture.move(mouse(50,50,1,2)), null);
  assert.deepEqual(gesture.move(mouse(80,80)), {left:120,top:220});
});
