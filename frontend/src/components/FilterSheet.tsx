import { ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

interface FilterSheetProps {
  title: string;
  description?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClear: () => void;
  activeCount?: number;
  triggerLabel?: string;
  children: ReactNode;
}

export function FilterSheet({
  title,
  description,
  open,
  onOpenChange,
  onClear,
  activeCount = 0,
  triggerLabel = 'Filters',
  children,
}: FilterSheetProps) {
  return (
    <>
      <Button variant="outline" onClick={() => onOpenChange(true)}>
        <SlidersHorizontal className="mr-2 h-4 w-4" />
        {triggerLabel}
        {activeCount > 0 && (
          <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
            {activeCount}
          </span>
        )}
      </Button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b px-6 py-5 pr-14">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <SheetTitle>{title}</SheetTitle>
                {description ? (
                  <SheetDescription>{description}</SheetDescription>
                ) : null}
              </div>
              {activeCount > 0 ? (
                <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                  {activeCount} active
                </span>
              ) : null}
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div className="space-y-4">{children}</div>
          </div>

          <SheetFooter className="border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
            <Button variant="ghost" onClick={onClear} disabled={activeCount === 0}>
              Clear filters
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
