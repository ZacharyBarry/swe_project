import { PDFDocument, degrees, rgb } from 'pdf-lib';

export async function testPdf() {
  const doc = await PDFDocument.create();
  const first = doc.addPage([600, 800]);
  first.drawText('TEST FIXTURE - Page 1', { x: 35, y: 760, size: 18 });
  first.drawText('Grid intersections provide visible position references.', { x: 35, y: 730, size: 11 });
  for (const x of [150,300,450]) first.drawLine({ start:{x,y:80},end:{x,y:680},color:rgb(.6,.65,.7),thickness:1 });
  for (const y of [200,400,600]) first.drawLine({ start:{x:40,y},end:{x:560,y},color:rgb(.6,.65,.7),thickness:1 });
  const second = doc.addPage([800, 600]);
  second.setCropBox(50, 40, 700, 500);
  second.setRotation(degrees(90));
  second.drawText('TEST FIXTURE - Rotated, cropped page 2', {x:80,y:490,size:16});
  second.drawRectangle({x:100,y:100,width:560,height:300,borderColor:rgb(.3,.4,.5),borderWidth:2});
  return Buffer.from(await doc.save());
}
