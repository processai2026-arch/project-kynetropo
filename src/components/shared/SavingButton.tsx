import { BusyLabel } from '@/components/ui/loader';
import { Button } from '@/components/ui/button';
import type { ComponentPropsWithoutRef } from 'react';

interface SavingButtonProps extends Omit<ComponentPropsWithoutRef<typeof Button>, 'children'> {
  saving: boolean;
  label?: string;
  savingLabel?: string;
}

export function SavingButton({
  saving,
  label = 'Save',
  savingLabel = 'Saving…',
  disabled,
  ...props
}: SavingButtonProps) {
  return (
    <Button type="submit" disabled={saving || disabled} {...props}>
      <BusyLabel busy={saving} busyText={savingLabel} phoneClassName="h-4 w-4 mr-1">{label}</BusyLabel>
    </Button>
  );
}

export default SavingButton;
