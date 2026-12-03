import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';

// An icon button's name beside it: after a moment's hover, or at once when reached by keyboard. Focus handed back by
// script after a click (the add menu closing, the export's cancel) shows nothing: Radix skips its own focus handler for
// an event this one has default-prevented. narrow: a button whose word shows beside its icon on a wide window, so its
// tooltip shows only on a narrow one (app.css hides it at the same width the word hides).
export function Tip({ label, narrow = false, children }: { label: string; narrow?: boolean; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild onFocus={(e) => { if (!e.currentTarget.matches(':focus-visible')) e.preventDefault(); }}>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className={narrow ? 'tip narrow' : 'tip'} sideOffset={6}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
