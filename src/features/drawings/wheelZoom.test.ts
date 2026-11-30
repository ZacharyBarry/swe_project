import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zoomFromWheel, scrollToZoomAnchor } from './wheelZoom';

test('wheel up zooms in, wheel down zooms out, and limits match the toolbar', () => {
  assert.ok(zoomFromWheel(1,-100,0,500) > 1);
  assert.ok(zoomFromWheel(1,100,0,500) < 1);
  assert.equal(zoomFromWheel(3,-100,0,500), 3);
  assert.equal(zoomFromWheel(.5,100,0,500), .5);
  assert.equal(zoomFromWheel(1,0,0,500), 1);
  assert.equal(zoomFromWheel(1,NaN,0,500), 1);
});

test('wheel pixel, line, and page units produce equivalent zoom changes', () => {
  assert.equal(zoomFromWheel(1,-16,0,500), zoomFromWheel(1,-1,1,500));
  assert.equal(zoomFromWheel(1,100,0,500), zoomFromWheel(1,.2,2,500));
});

test('zoom scroll adjustment keeps the same drawing point under the cursor', () => {
  const anchor = { x:.25,y:.75,clientX:300,clientY:400 };
  // Old page at (100,-200), size 800x800: the anchor is at (300,400).
  // Doubling the page makes that point (500,1000), requiring +200,+600 scroll.
  assert.deepEqual(scrollToZoomAnchor(anchor,{left:100,top:-200,width:1600,height:1600},50,300),
    {left:250,top:900});
  // Zooming out reverses the correction, with no change to saved stamp coordinates.
  assert.deepEqual(scrollToZoomAnchor(anchor,{left:-100,top:-800,width:800,height:800},250,900),
    {left:50,top:300});
});
