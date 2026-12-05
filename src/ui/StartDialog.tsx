import { useState, type RefObject } from 'react';
import { TEMPLATES } from '../model/templates';
import { choose, chooseProjectsFolder, DEMO_CREDIT, DEMO_CREDIT_URL, newFolderProject, newProject, openRecent } from './actions';
import { baseName, folderOf, isDesktop } from './desktop';
import type { NameProblem } from './folders';
import { Icon } from './icons';
import { useApp } from './store';
import { PROJECTS } from './words';

// The starting points New offers, in a native modal dialog: it keeps focus inside while open, and Escape or a click on
// the backdrop closes it without changes. onClose hands focus back to New, which a click does not focus in every browser.
// The desktop app's is its start screen, shown as it starts: the projects folder's projects, newest first, and its
// actions (with no folder yet, only choosing one); then the recent project files that are not in it. New project asks
// for a name over the starting points; one that cannot be used says why under the box, and Enter takes the first.
export function StartDialog({ ref, onClose }: { ref: RefObject<HTMLDialogElement | null>; onClose(): void }) {
  const recent = useApp((s) => s.recent), folder = useApp((s) => s.projectsFolder), projects = useApp((s) => s.projects);
  const [naming, setNaming] = useState(false), [name, setName] = useState(''), [problem, setProblem] = useState<NameProblem | null>(null);
  const close = () => ref.current?.close();
  const lone = recent.filter((path) => !projects.some((p) => p.path === path));
  return (
    // its content fills it, so a click on the dialog element itself is a click on the backdrop
    <dialog ref={ref} className="start" aria-labelledby="start-title" onClose={() => { setNaming(false); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div>
        {!isDesktop ? <>
          <h2 id="start-title">Start from</h2>
          <div className="templates">
            {TEMPLATES.map((t) => (
              <button key={t.id} onClick={() => { newProject(t.id); close(); }}><span>{t.name}</span><span>{t.hint}</span></button>
            ))}
          </div>
        </> : naming ? (
          <form onSubmit={async (e) => {
            e.preventDefault();
            const template = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? TEMPLATES[0].id;
            const why = await newFolderProject(name, template);
            if (why) setProblem(why); else close();
          }}>
            <h2 id="start-title">{PROJECTS.create}</h2>
            <label>{PROJECTS.name}
              <input className="name" autoFocus value={name} aria-invalid={problem !== null} aria-describedby={problem ? 'name-problem' : undefined}
                onChange={(e) => { setName(e.target.value); setProblem(null); }} />
            </label>
            {problem && <p id="name-problem" className="problem" role="alert">{PROJECTS.problem[problem]}</p>}
            <div className="templates">
              {TEMPLATES.map((t) => <button key={t.id} value={t.id}><span>{t.name}</span><span>{t.hint}</span></button>)}
            </div>
          </form>
        ) : <>
          <h2 id="start-title">{PROJECTS.title}</h2>
          {folder && projects.length > 0 && <div className="templates recent">
            {projects.map((p) => (
              <button key={p.path} onClick={() => { openRecent(p.path); close(); }}>
                <span>{p.name}</span><span>{new Date(p.changed).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </button>
            ))}
          </div>}
          <div className="actions">
            {folder ? <>
              <button onClick={() => { setName(''); setProblem(null); setNaming(true); }}><Icon name="plus" /><span>{PROJECTS.create}</span></button>
              <button onClick={() => { choose('project'); close(); }}><Icon name="open" /><span>{PROJECTS.other}</span></button>
              <button onClick={chooseProjectsFolder}>{PROJECTS.change}</button>
            </> : <button onClick={chooseProjectsFolder}><Icon name="open" /><span>{PROJECTS.choose}</span></button>}
          </div>
          {folder && lone.length > 0 && <div className="templates recent">
            {lone.map((path) => (
              <button key={path} onClick={() => { openRecent(path); close(); }}><span>{baseName(path)}</span><span>{folderOf(path)}</span></button>
            ))}
          </div>}
        </>}
        <button className="cancel" onClick={close}>Cancel</button>
        {/* the app opens no other windows, so there the credit is plain text (an anchor with no link) */}
        {isDesktop ? <a>{DEMO_CREDIT}</a> : <a href={DEMO_CREDIT_URL} target="_blank" rel="noreferrer">{DEMO_CREDIT}</a>}
      </div>
    </dialog>
  );
}
