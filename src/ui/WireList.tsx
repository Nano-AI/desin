import * as Select from '@radix-ui/react-select';
import { useState } from 'react';
import type { NodeDef } from '../model/registry';
import type { NodeId } from '../model/types';
import { Icon } from './icons';
import { useApp } from './store';

// a Radix list item cannot have '' as its value: `none` is this, inside the list only
const NONE = '-';

// What is wired into one input or param, and the nodes that may be: `none` first, then each with its mark (a white
// square for a picture, an accent dot for a number); the current one is checked.
export function WireList({ label, value, options, onChange }: {
  label: string; value: NodeId | null; options: { id: NodeId; name: string; family: NodeDef['family'] }[]; onChange(id: NodeId | null): void;
}) {
  const [open, setOpen] = useState(false);
  // the list is drawn outside the app, which goes inert while exporting: it closes instead
  const busy = useApp((s) => s.exporting !== null);
  if (busy && open) setOpen(false);
  const item = (id: string, name: string, family?: string) => (
    <Select.Item key={id} value={id} className="item">
      <Select.ItemText>{family && <i className={`glyph ${family}`} />}{name}</Select.ItemText>
      <Select.ItemIndicator className="check"><Icon name="check" size={14} /></Select.ItemIndicator>
    </Select.Item>
  );
  return (
    <Select.Root value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)} open={open} onOpenChange={setOpen}>
      <Select.Trigger className="wire" aria-label={label}><Select.Value /></Select.Trigger>
      <Select.Portal>
        <Select.Content className="list" position="popper" align="start">
          <Select.Viewport>
            {item(NONE, 'none')}
            {options.map((o) => item(o.id, o.name, o.family))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
