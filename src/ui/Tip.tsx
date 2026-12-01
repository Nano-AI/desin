import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';

// an icon button's name beside it: after a moment's hover, or at once when reached by keyboard
export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" sideOffset={6}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
