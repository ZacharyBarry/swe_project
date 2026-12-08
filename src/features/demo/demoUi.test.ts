import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DemoLogin, DemoUserBar } from './DemoLogin';
import { createDemoSession, DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoAuth';
import { canDemoAction, demoActor } from './demoPermissions';
import { PunchItemDetails } from '../punch-list/PunchItemDetails';
import { demoApprover, demoContractors } from '../punch-list/punchWorkflow';
import { createPunchItem, type PunchItem } from '../punch-list/punchItems';
import { WorkspaceShell } from '../../components/WorkspaceShell';
import { StampItemLink } from '../drawings/StampItemLink';
import { ProjectsPage } from '../projects/ProjectsPage';

const projectId = 'local-demo-ui';
const callbacks = { onEditItem: () => {}, onAttachImage: () => {}, onRemoveImage: () => {}, onStatusChange: () => {} };

function details(email: string, item: PunchItem) {
  const user = createDemoSession(true).login(email, DEMO_PASSWORD);
  return renderToStaticMarkup(createElement(PunchItemDetails, {
    item, ...callbacks, demoAccess: { user, projectId }, workflow: {
      contractors: demoContractors(projectId), activeAuthor: demoActor(user, projectId), approver: demoApprover(projectId)!,
      onAssign: () => {}, onComment: () => {}, onApprove: () => {},
      canAssign: canDemoAction(user, 'assign-item', projectId),
      canComment: item => canDemoAction(user, 'document-item', projectId, item),
      canApprove: item => canDemoAction(user, 'approve-item', projectId, item),
    },
  }));
}

test('login screen documents every public test account and the simulated-security boundary', () => {
  const html = renderToStaticMarkup(createElement(DemoLogin));
  assert.match(html, /Simulated authentication/);
  assert.match(html, /not Supabase users/);
  assert.ok(html.includes(DEMO_PASSWORD));
  for (const account of DEMO_ACCOUNTS) assert.ok(html.includes(account.email));
  const user = createDemoSession(true).login('owner@demo.test', DEMO_PASSWORD);
  const bar = renderToStaticMarkup(createElement(DemoUserBar, { user, onLogout: () => {} }));
  assert.match(bar, /Admin\/Owner/);
  assert.match(bar, /Log out/);
});

test('contractors get read-only unassigned items and their own comment identity on assigned work', () => {
  const item = createPunchItem('a', { title: 'Door', description: 'Repair', roomLocation: '', category: '' });
  const unassigned = details('doors@demo.test', item);
  assert.doesNotMatch(unassigned, />Edit item</);
  assert.doesNotMatch(unassigned, />Add comment</);
  assert.match(unassigned, /read-only for your demo account/);
  assert.match(unassigned, /disabled="">Approve completion/);
  const assigned = details('doors@demo.test', { ...item, assignee: demoContractors(projectId)[0] });
  assert.match(assigned, />Add comment</);
  assert.match(assigned, /Progress comment/);
  assert.doesNotMatch(assigned, /Comment as/);
  assert.doesNotMatch(assigned, />Edit item</);
});

test('approval control is enabled only for an owner reviewing a ready item', () => {
  const item = { ...createPunchItem('a', { title: 'Door', description: 'Repair', roomLocation: '', category: '' }), status: 'Ready for Review' as const };
  assert.doesNotMatch(details('owner@demo.test', item), /disabled="">Approve completion/);
  assert.match(details('architect@demo.test', item), /disabled="">Approve completion/);
  assert.match(details('doors@demo.test', item), /disabled="">Approve completion/);
  assert.match(details('owner@demo.test', { ...item, status: 'Open' }), /disabled="">Approve completion/);
});

test('read-only users can view linked items but cannot change links, manage projects or see report navigation', () => {
  const html = renderToStaticMarkup(createElement(StampItemLink, { stampId: 's', disabled: false, readOnly: true, links: {
    items: [{ id: 'i', title: 'Door' }], getLink: () => 'i', setLink: () => {}, onViewItem: () => {},
  } }));
  assert.match(html, /disabled="">Remove link/);
  assert.doesNotMatch(html, /disabled="">View item/);
  assert.match(html, />View item</);
  const sidebar = renderToStaticMarkup(createElement(WorkspaceShell, {page: 'punch-list', project: {id: projectId, name: 'Demo'}, projects: [], onSwitchProject: () => {}, canExport: false, onLogout: () => {}, children: null}));
  assert.doesNotMatch(sidebar, /href="#(?:reports|users)"/);
  const projects = renderToStaticMarkup(createElement(ProjectsPage, { onOpen: () => {}, canManage: false, projects: [], setProjects: () => {} }));
  assert.doesNotMatch(projects, />Create project</);
  assert.match(projects, /Only Admin\/Owner can create/);
});
