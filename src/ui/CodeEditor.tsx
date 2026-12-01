import { compile, MAX_CODE } from '../model/expr';
import type { GraphNode } from '../model/types';
import { setCodeText } from './actions';

// A code node's formula; its inputs a to d are the node's sliders, shown by the panel below this.
export function CodeEditor({ node }: { node: GraphNode }) {
  const code = node.code ?? '';
  const c = compile(code);
  return (
    <div className="code">
      <textarea aria-label="formula" spellCheck={false} rows={3} maxLength={MAX_CODE} value={code}
        onChange={(e) => setCodeText(node.id, e.target.value)} />
      {!c.ok && <span className="error">{c.error}</span>}
    </div>
  );
}
