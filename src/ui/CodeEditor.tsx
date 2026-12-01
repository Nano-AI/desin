import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { compile, MAX_CODE, WORDS } from '../model/expr';
import type { GraphNode } from '../model/types';
import { insertWord, setCodeText } from './actions';

const GROUPS = [...new Set(WORDS.map((w) => w.group))];

// A code node's formula, and under it every word a formula may use; its inputs a to d are the node's sliders, shown by
// the panel below this.
export function CodeEditor({ node }: { node: GraphNode }) {
  const code = node.code ?? '';
  const c = compile(code);
  const box = useRef<HTMLTextAreaElement>(null);
  // a pressed word goes in at the caret as one edit; the new text is on screen before the caret is put back in the box
  const put = (insert: string) => {
    const ta = box.current;
    if (!ta) return;
    const r = insertWord(ta.value, ta.selectionStart, ta.selectionEnd, insert);
    flushSync(() => setCodeText(node.id, r.code));
    ta.focus();
    ta.setSelectionRange(r.caret, r.caret);
  };
  return (
    <div className="code">
      <textarea ref={box} aria-label="formula" spellCheck={false} rows={3} maxLength={MAX_CODE} value={code}
        onChange={(e) => setCodeText(node.id, e.target.value)} />
      {!c.ok && <span className="error">{c.error}</span>}
      <div className="words">
        {GROUPS.map((group) => (
          <div key={group} role="group" aria-label={group}>
            <span aria-hidden="true">{group}</span>
            {WORDS.filter((w) => w.group === group).map((w) => <button key={w.word} onClick={() => put(w.insert)}>{w.word}</button>)}
          </div>
        ))}
      </div>
    </div>
  );
}
