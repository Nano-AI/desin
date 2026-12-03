import type { Ref, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { compile, MAX_CODE, WORDS, wordsFor } from '../model/expr';
import type { GraphNode } from '../model/types';
import { insertWord, setCodeText } from './actions';

const GROUPS = [...new Set(WORDS.map((w) => w.group))];

// A code node's formula; the names it reads besides the built-in ones are the node's variables, shown above it.
export function CodeEditor({ node, ref }: { node: GraphNode; ref: Ref<HTMLTextAreaElement> }) {
  const code = node.code ?? '';
  const c = compile(code, node.vars);
  return (
    <div className="code">
      <textarea ref={ref} aria-label="formula" spellCheck={false} rows={3} maxLength={MAX_CODE} value={code}
        onChange={(e) => setCodeText(node.id, e.target.value)} />
      {!c.ok && <span className="error">{c.error}</span>}
    </div>
  );
}

// Every word a formula may use, the node's variables first, a row of buttons per group. A pressed word goes into the
// formula box at its caret as one edit; the new text is on screen before focus and the caret go back to the box.
export function WordList({ node, formula }: { node: GraphNode; formula: RefObject<HTMLTextAreaElement | null> }) {
  const words = wordsFor(node.vars ?? []);
  const put = (insert: string) => {
    const box = formula.current;
    if (!box) return;
    const r = insertWord(box.value, box.selectionStart, box.selectionEnd, insert);
    flushSync(() => setCodeText(node.id, r.code));
    box.focus();
    box.setSelectionRange(r.caret, r.caret);
  };
  return (
    <div className="words">
      {GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group}>
          <span aria-hidden="true">{group}</span>
          {words.filter((w) => w.group === group).map((w) => <button key={w.word} onClick={() => put(w.insert)}>{w.word}</button>)}
        </div>
      ))}
    </div>
  );
}
