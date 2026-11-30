import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointFromClient, pointToDisplay, type Viewport } from './stampCoordinates';

// Independent affine fixtures for a cropped page [50,40,750,540].
function viewport(rotation: number, scale: number): Viewport {
  const width = (rotation % 180 ? 500 : 700) * scale;
  const height = (rotation % 180 ? 700 : 500) * scale;
  return { width, height, viewBox: [50,40,750,540],
    convertToViewportPoint(x, y) {
      const a = x - 50, b = y - 40;
      const xy = rotation === 0 ? [a,500-b] : rotation === 90 ? [b,a] : rotation === 180 ? [700-a,b] : [500-b,700-a];
      return xy.map(n => n * scale);
    },
    convertToPdfPoint(x, y) {
      x /= scale; y /= scale;
      return rotation === 0 ? [50+x,540-y] : rotation === 90 ? [50+y,40+x] : rotation === 180 ? [750-x,40+y] : [750-y,540-x];
    },
  };
}
test('normalized PDF positions have independently known rotated display locations', () => {
  const expected = [[25,75],[25,25],[75,25],[75,75]];
  [0,90,180,270].forEach((rotation, i) => {
    assert.deepEqual(pointToDisplay({x_coordinate:.25,y_coordinate:.75}, viewport(rotation,2)), {left:expected[i][0],top:expected[i][1]});
  });
});
test('cropped-page positions round-trip across rotation, zoom, scroll offsets and bitmap scales', () => {
  for (const rotation of [0,90,180,270]) for (const scale of [.5,1,2,3]) for (const width of [280,800,1800]) {
    const view = viewport(rotation,scale), rect = {left:-120,top:270,width,height:width*view.height/view.width};
    for (const [x,y] of [[0,0],[1,1],[.375,.625],[.5,.5]]) {
      const display=pointToDisplay({x_coordinate:x,y_coordinate:y},view);
      const restored=pointFromClient(rect.left+display.left/100*rect.width,rect.top+display.top/100*rect.height,rect,view)!;
      assert.ok(Math.abs(restored.x_coordinate-x)<1e-10);
      assert.ok(Math.abs(restored.y_coordinate-y)<1e-10);
    }
  }
});
test('placement ignores background padding, invalid geometry, and nonfinite pointer coordinates', () => {
  const rect={left:20,top:40,width:700,height:500}, view=viewport(0,1);
  for (const [x,y] of [[19,40],[721,40],[20,39],[20,541],[NaN,45],[Infinity,50]]) assert.equal(pointFromClient(x,y,rect,view),null);
  assert.equal(pointFromClient(20,40,{...rect,width:0},view),null);
  assert.deepEqual(pointFromClient(20,40,rect,view),{x_coordinate:0,y_coordinate:0});
});
