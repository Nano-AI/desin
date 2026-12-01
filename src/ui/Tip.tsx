import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';

// An icon button's name beside it: after a moment's hover, or at once when reached by keyboard. Focus handed back by
// script after a click (the add menu closing, the export's cancel) shows nothing: Radix skips its own focus handler for
// an event this one has default-prevented.
export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild onFocus={(e) => { if (!e.currentTarget.matches(':focus-visible')) e.preventDefault(); }}>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" sideOffset={6}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
