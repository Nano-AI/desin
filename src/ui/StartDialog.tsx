import type { RefObject } from 'react';
import { TEMPLATES } from '../model/templates';
import { DEMO_CREDIT, DEMO_CREDIT_URL, newProject, openRecent } from './actions';
import { baseName, folderOf, isDesktop } from './desktop';
import { useApp } from './store';

// The starting points New offers, in a native modal dialog: it keeps focus inside while open, and Escape or a click on
// the backdrop closes it without changes. onClose hands focus back to New, which a click does not focus in every browser.
// The desktop app lists its recent projects first (the web has none).
export function StartDialog({ ref, onClose }: { ref: RefObject<HTMLDialogElement | null>; onClose(): void }) {
  const recent = useApp((s) => s.recent);
  const close = () => ref.current?.close();
  return (
    // its content fills it, so a click on the dialog element itself is a click on the backdrop
    <dialog ref={ref} className="start" aria-labelledby="start-title" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div>
        <h2 id="start-title">Start from</h2>
        {recent.length > 0 && <div className="templates recent">
          {recent.map((path) => (
            <button key={path} onClick={() => { openRecent(path); close(); }}><span>{baseName(path)}</span><span>{folderOf(path)}</span></button>
          ))}
        </div>}
        <div className="templates">
          {TEMPLATES.map((t) => (
            <button key={t.id} onClick={() => { newProject(t.id); close(); }}><span>{t.name}</span><span>{t.hint}</span></button>
          ))}
        </div>
        <button className="cancel" onClick={close}>Cancel</button>
        {/* the app opens no other windows, so there the credit is plain text (an anchor with no link) */}
        {isDesktop ? <a>{DEMO_CREDIT}</a> : <a href={DEMO_CREDIT_URL} target="_blank" rel="noreferrer">{DEMO_CREDIT}</a>}
      </div>
    </dialog>
  );
}
