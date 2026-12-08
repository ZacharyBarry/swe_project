import { localProjects } from './localDemoProjects';
import type { ItemLink } from '../drawings/issuePlacement';
import { demoApprover, demoContractors, simulateCompletionApproval } from '../punch-list/punchWorkflow';
import { createPunchItem, type PunchItemStatus } from '../punch-list/punchItems';

export const sampleDrawingUrl = '/samples/campus-renovation.pdf';
export const sampleProject = { id: 'local-demo-campus-renovation', name: 'Campus renovation' };

async function loadExample() {
  const { localDrawingStore } = await import('../drawings/localDemoDrawings');
  const drawings = localDrawingStore.forProject(sampleProject.id);
  const response = await fetch(sampleDrawingUrl);
  if (!response.ok) throw new Error('Could not load the sample drawing.');
  const sheet = await drawings.save(new File([await response.blob()], 'Campus renovation.pdf', { type: 'application/pdf' }));
  const contractors = demoContractors(sampleProject.id);
  const examples: [string, string, string, PunchItemStatus, number | null][] = [
    ['Adjust door closer', 'Level 1 · Lobby', 'Doors', 'Ready for Review', 0],
    ['Verify exit sign wiring', 'Level 1 · East corridor', 'Electrical', 'Ready for Review', 1],
    ['Touch up wall finish', 'Level 1 · Lobby', 'Finishes', 'In Progress', 2],
    ['Check door sweep clearance', 'Level 2 · Stair landing', 'Doors', 'In Progress', 0],
    ['Replace cracked floor tile', 'Level 2 · Corridor', 'Finishes', 'Open', 2],
    ['Label lighting circuit', 'Level 2 · Electrical room', 'Electrical', 'Open', 1],
    ['Install threshold trim', 'Level 1 · Entrance', 'Doors', 'Completed', 0],
    ['Seal conduit penetration', 'Level 2 · Service corridor', 'Electrical', 'Open', null],
    ['Repaint patched ceiling', 'Level 2 · Reading room', 'Finishes', 'Open', 2],
  ];
  const items = examples.map(([title, roomLocation, category, status, assignee], index) => ({
    ...createPunchItem('sample-issue-' + (index + 1), {title, roomLocation, category, description: title + ' at ' + roomLocation + '.'}),
    status: status === 'Completed' ? 'Ready for Review' as const : status,
    assignee: assignee === null ? null : contractors[assignee],
  }));
  const approver = demoApprover(sampleProject.id);
  const approved = approver ? simulateCompletionApproval(items, items[6].id, approver) : items;
  const links: Record<string, ItemLink> = {};
  for (const [index, item] of approved.entries()) {
    const page = index < 3 || index === 6 ? 1 : 2;
    const stamp = await drawings.stamps.saveStamp(sheet.id, page, {
      id: crypto.randomUUID(), stamp_type_id: 'local-demo-issue',
      x_coordinate: .26 + (index % 3) * .19, y_coordinate: index === 6 ? .78 : index > 6 ? .23 : .40 + (index % 3) * .12,
    });
    links[stamp.id] = {stampId: stamp.id, itemId: item.id, sheetId: sheet.id, page};
  }
  localProjects.addExample(sampleProject);
  return {items: approved, links};
}

let example: ReturnType<typeof loadExample> | undefined;
export function seedExample() {
  example ??= loadExample().catch(error => { example = undefined; throw error; });
  return example;
}
