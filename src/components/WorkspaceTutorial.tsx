import {useEffect,useRef,useState} from 'react';
import type {DemoRole} from '../features/demo/demoAuth';
import type {Page} from '../navigation';

type Step = {heading:string;detail:string;page?:Page;target:string};
const dashboard:Step={heading:'Start at your dashboard',detail:'Open Dashboard to see drawing availability, issue counts, and work that needs attention.',page:'overview',target:'dashboard'};
const drawings:Step={heading:'Find the right drawing',detail:'Open Drawings and pick a saved sheet. Use the page and zoom controls to find the exact location.',page:'drawings',target:'drawing-picker'};
const placement:Step={heading:'Place an issue',detail:'With a sheet open, select Place issue and tap a location. Add the title, description, and evidence, then save the issue to place the pin.',page:'drawings',target:'place-issue'};
const punch:Step={heading:'Find and open a ticket',detail:'Open Punch List and narrow the results by words, status, room, category, or assignee. Select a row to open its ticket.',page:'punch-list',target:'issue-search'};
const evidence:Step={heading:'Document an assigned ticket',detail:'In your ticket, add photos or a progress comment. Use Show on drawing when the issue has a pin.',page:'punch-list',target:'ticket-detail'};
const submit:Step={heading:'Send work for review',detail:'Set a ticket to Ready for Review and save the status when the work is ready for the owner to inspect.',page:'punch-list',target:'ticket-status'};
const reports:Step={heading:'Download the project report',detail:'Open Reports and choose Generate PDF. The report covers the whole project, including issues outside your current filters.',page:'reports',target:'make-report'};
const profile:Step={heading:'Return to the tutorial anytime',detail:'Open your account menu to change your password or choose Start tutorial again.',target:'profile'};
const steps:Record<DemoRole,Step[]>={
  owner:[dashboard,{heading:'Invite or add teammates',detail:'Open Users. Invite teammate creates a setup link for a new user. Registered accounts lets a workspace administrator choose an existing account and add it to the project.',page:'users',target:'invite'},drawings,placement,punch,
    {heading:'Approve completed work',detail:'Open an issue marked Ready for Review. Verify its evidence and select Approve completion when the work meets your requirements.',page:'punch-list',target:'approve-issue'},reports,profile],
  architect:[dashboard,drawings,placement,punch,{heading:'Assign the ticket',detail:'Open a ticket, choose its contractor in Assignment, and save the assignment so it appears on that person’s dashboard.',page:'punch-list',target:'ticket-assignment'},submit,reports,profile],
  contractor:[dashboard,{heading:'Find your active work',detail:'Assigned to me puts tickets you can work on first. Choose Update progress on an active issue or open the full filtered list.',page:'overview',target:'assigned-work'},punch,evidence,submit,drawings,profile],
};
function targetElement(key:string) {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-tutorial="'+key+'"]')).find(element=>element.getClientRects().length);
}

export function WorkspaceTutorial({page,role,offer,hasProject,onStart,onClose}:{
  page:Page;role:DemoRole;offer:boolean;hasProject:boolean;onStart:()=>void;onClose:()=>void;
}) {
  const [index,setIndex]=useState(0);
  const [position,setPosition]=useState<{top:number;left:number}>();
  const card=useRef<HTMLElement>(null);
  const sequence=hasProject ? steps[role] : [profile];
  const step=sequence[Math.min(index,sequence.length-1)];
  const pageMatches=!step.page || page===step.page;
  useEffect(()=>{
    let anchor:HTMLElement|undefined;
    let frame=0;
    const update=()=>{
      const next=offer ? targetElement('profile') : (pageMatches ? targetElement(step.target) : undefined)
        ?? (step.page ? targetElement('nav-'+step.page) : undefined) ?? targetElement('mobile-menu') ?? targetElement('profile');
      if (next!==anchor) {
        anchor?.classList.remove('tutorial-highlight');
        anchor=next;
        anchor?.classList.add('tutorial-highlight');
        anchor?.scrollIntoView({block:'nearest',inline:'nearest'});
      }
      const rect=anchor?.getBoundingClientRect();
      if (!rect || !card.current) {setPosition(undefined);return;}
      const {height,width}=card.current.getBoundingClientRect();
      const gap=12;
      const top=rect.bottom+gap+height <= window.innerHeight ? rect.bottom+gap : Math.max(gap,rect.top-height-gap);
      const left=Math.max(gap,Math.min(rect.left,window.innerWidth-width-gap));
      setPosition(previous=>previous?.top===top && previous.left===left ? previous : {top,left});
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    const observer=new MutationObserver(schedule);
    observer.observe(document.body,{subtree:true,childList:true});
    window.addEventListener('resize',schedule);
    window.addEventListener('scroll',schedule,true);
    schedule();
    return ()=>{
      observer.disconnect();cancelAnimationFrame(frame);anchor?.classList.remove('tutorial-highlight');
      window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);
    };
  },[step,pageMatches,offer]);
  useEffect(()=>{card.current?.focus({preventScroll:true});},[index,offer]);
  return <aside className="tutorial-card panel stack" ref={card} tabIndex={-1} style={position}
    aria-label="Guided tutorial" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();onClose();}}}>
    <h2>{offer ? 'Learn your workspace' : step.heading}</h2>
    {!offer && <small>Step {index+1} of {sequence.length}</small>}
    <p aria-live="polite">{offer ? 'Take a guided tutorial for your project role.' : step.detail}</p>
    {!offer && !pageMatches && step.page && <a className="button" href={'#'+step.page}>Open this page</a>}
    <div className="actions">
      {!offer && index>0 && <button type="button" onClick={()=>setIndex(value=>value-1)}>Back</button>}
      <button type="button" className="primary" onClick={()=>offer ? onStart() : index>=sequence.length-1 ? onClose() : setIndex(value=>value+1)}>
        {offer ? 'Start tutorial' : index>=sequence.length-1 ? 'Done' : 'Next'}
      </button>
      <button type="button" onClick={onClose}>{offer ? 'Skip' : 'Exit tutorial'}</button>
    </div>
  </aside>;
}
