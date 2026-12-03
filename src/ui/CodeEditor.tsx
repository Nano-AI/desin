import { useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { compile, localsIn, MAX_CODE, nameKind, tokens, WORDS, wordsFor } from '../model/expr';
import type { GraphNode, NodeId } from '../model/types';
import { insertWord, setCodeText } from './actions';

// The script's own words, each put in exactly as written, with the caret where typing goes on: after `= ` and `// `,
// and on the empty line inside the loop.
export const SCRIPT_WORDS = [
  { group: 'script', word: '=', insert: ' = ', caret: 3 },
  { group: 'script', word: 'loop', insert: 'for i in 1..8 {\n  \n}', caret: 18 },
  { group: 'script', word: '//', insert: '// ', caret: 3 },
];
const GROUPS = ['script', ...new Set(WORDS.map((w) => w.group))];

// Text put into the formula box at its caret as one edit; the new text is on screen before focus and the caret go
// back to the box.
function put(node: NodeId, box: HTMLTextAreaElement, insert: string, caret?: number) {
  const r = insertWord(box.value, box.selectionStart, box.selectionEnd, insert, caret);
  flushSync(() => setCodeText(node, r.code));
  box.focus();
  box.setSelectionRange(r.caret, r.caret);
}

// A code node's formula: a textarea whose own text is clear, over a copy of it in colour that scrolls with it. In the
// copy the node's variables and the names the script sets are pink, built-in values blue, comments and what follows an
// error on its line grey, and a name the language does not know underlined. Tab puts in two spaces; Escape, then Tab,
// leaves the box.
export function CodeEditor({ node, ref }: { node: GraphNode; ref: RefObject<HTMLTextAreaElement | null> }) {
  const code = node.code ?? '';
  const c = compile(code, node.vars);
  const copy = useRef<HTMLPreElement>(null), escaped = useRef(false);
  const follow = () => { if (copy.current && ref.current) copy.current.scrollTop = ref.current.scrollTop; };
  useLayoutEffect(follow);
  const toks = tokens(code), own = new Set([...(node.vars ?? []), ...localsIn(toks)]);
  let line = 1;
  const painted = toks.map((t) => {
    const quiet = t.kind === 'comment' || (!c.ok && line === c.line && t.start >= c.at);
    if (t.text === '\n') line++;
    const name = t.kind === 'name' && (own.has(t.text) ? 'own' : nameKind(t.text) ?? 'unknown');
    return quiet || name ? <span key={t.start} className={[quiet && 'quiet', name].filter(Boolean).join(' ')}>{t.text}</span> : t.text;
  });
  return (
    <div className="code">
      <div className="box">
        {/* a last line break, so a last empty line has its height, as it has in the textarea */}
        <pre ref={copy} aria-hidden="true">{painted}{'\n'}</pre>
        <textarea ref={ref} aria-label="formula" spellCheck={false} rows={Math.min(12, Math.max(4, code.split('\n').length))}
          maxLength={MAX_CODE} value={code} onChange={(e) => setCodeText(node.id, e.target.value)} onScroll={follow}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !escaped.current && !(e.shiftKey || e.altKey || e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              put(node.id, e.currentTarget, '  ', 2);
            }
            escaped.current = e.key === 'Escape';
          }} />
      </div>
      {!c.ok && <span className="error">line {c.line}: {c.error}</span>}
    </div>
  );
}

// Every word a formula may use, the script's first, then the node's variables, a row of buttons per group. A pressed
// word goes into the formula box at its caret as one edit.
export function WordList({ node, formula }: { node: GraphNode; formula: RefObject<HTMLTextAreaElement | null> }) {
  const words: { group: string; word: string; insert: string; caret?: number }[] = [...SCRIPT_WORDS, ...wordsFor(node.vars ?? [])];
  return (
    <div className="words">
      {GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group}>
          <span aria-hidden="true">{group}</span>
          {words.filter((w) => w.group === group).map((w) => (
            <button key={w.word} onClick={() => formula.current && put(node.id, formula.current, w.insert, w.caret)}>{w.word}</button>
          ))}
        </div>
      ))}
    </div>
  );
}
