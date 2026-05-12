import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { X } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LeaveDateEntry } from '@/types';
import {
  getLeaveEntryLabel,
  leaveDateToDate,
  normalizeLeaveEntries,
  toLeaveDateKey,
} from '@/lib/leave';
import { cn } from '@/lib/utils';

interface LeaveDateEditorProps {
  value: LeaveDateEntry[];
  onChange: (value: LeaveDateEntry[]) => void;
}

export function LeaveDateEditor({ value, onChange }: LeaveDateEditorProps) {
  const entries = useMemo(() => normalizeLeaveEntries(value), [value]);
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('calendar');

  const activeEntry = entries.find((entry) => entry.date === activeDate) || null;

  useEffect(() => {
    if (activeDate && !entries.some((entry) => entry.date === activeDate)) {
      setActiveDate(null);
    }
  }, [activeDate, entries]);

  const updateEntries = (nextEntries: LeaveDateEntry[]) => {
    onChange(normalizeLeaveEntries(nextEntries));
  };

  const updateEntry = (date: string, patch: Partial<LeaveDateEntry>) => {
    updateEntries(
      entries.map((entry) => {
        if (entry.date !== date) return entry;

        if (patch.type === 'full') {
          return { date: entry.date, type: 'full' };
        }

        if (patch.type === 'half') {
          return {
            date: entry.date,
            type: 'half',
            session: entry.session === 'afternoon' ? 'afternoon' : 'morning',
          };
        }

        return { ...entry, ...patch };
      }),
    );
  };

  const removeEntry = (date: string) => {
    updateEntries(entries.filter((entry) => entry.date !== date));
    setActiveDate((current) => (current === date ? null : current));
  };

  const handleDayClick = (date: Date) => {
    const dateKey = toLeaveDateKey(date);
    const existing = entries.find((entry) => entry.date === dateKey);

    if (!existing) {
      updateEntries([...entries, { date: dateKey, type: 'full' }]);
    }

    setActiveDate(dateKey);
    setActiveTab('calendar');
  };

  const fullDates = entries
    .filter((entry) => entry.type === 'full')
    .map((entry) => leaveDateToDate(entry.date));
  const morningHalfDates = entries
    .filter((entry) => entry.type === 'half' && entry.session !== 'afternoon')
    .map((entry) => leaveDateToDate(entry.date));
  const afternoonHalfDates = entries
    .filter((entry) => entry.type === 'half' && entry.session === 'afternoon')
    .map((entry) => leaveDateToDate(entry.date));

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="calendar">Calendar</TabsTrigger>
        <TabsTrigger value="selected">Selected ({entries.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="calendar" className="mt-0">
        <div className="grid gap-4 md:grid-cols-[auto,1fr]">
          <div>
            <Calendar
              mode="default"
              onDayClick={handleDayClick}
              modifiers={{
                leaveFull: fullDates,
                leaveHalfMorning: morningHalfDates,
                leaveHalfAfternoon: afternoonHalfDates,
                leaveActive: activeEntry ? [leaveDateToDate(activeEntry.date)] : [],
              }}
              modifiersClassNames={{
                leaveFull: 'leave-day-full',
                leaveHalfMorning: 'leave-day-half-morning',
                leaveHalfAfternoon: 'leave-day-half-afternoon',
                leaveActive: 'leave-day-active',
              }}
              className="p-0 pointer-events-auto"
            />
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-primary" />
                Full
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-[linear-gradient(to_right,hsl(var(--primary))_0_50%,hsl(var(--accent))_50%_100%)]" />
                Morning
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-[linear-gradient(to_right,hsl(var(--accent))_0_50%,hsl(var(--primary))_50%_100%)]" />
                Afternoon
              </span>
            </div>
          </div>

          {activeEntry ? (
            <div className="rounded-md border p-3">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {format(leaveDateToDate(activeEntry.date), 'MMM d, yyyy')}
                    </p>
                    <p className="text-xs text-muted-foreground">{getLeaveEntryLabel(activeEntry)}</p>
                  </div>
                  <Badge variant={activeEntry.type === 'half' ? 'secondary' : 'default'}>
                    {activeEntry.type === 'half' ? 'Half' : 'Full'}
                  </Badge>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Leave type</p>
                  <ToggleGroup
                    type="single"
                    value={activeEntry.type}
                    onValueChange={(nextType) => {
                      if (nextType === 'full' || nextType === 'half') {
                        updateEntry(activeEntry.date, { type: nextType });
                      }
                    }}
                    className="justify-start"
                  >
                    <ToggleGroupItem value="full" variant="outline" size="sm" aria-label="Full day">
                      Full day
                    </ToggleGroupItem>
                    <ToggleGroupItem value="half" variant="outline" size="sm" aria-label="Half day">
                      Half day
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>

                {activeEntry.type === 'half' && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">Session</p>
                    <ToggleGroup
                      type="single"
                      value={activeEntry.session || 'morning'}
                      onValueChange={(session) => {
                        if (session === 'morning' || session === 'afternoon') {
                          updateEntry(activeEntry.date, { session });
                        }
                      }}
                      className="justify-start"
                    >
                      <ToggleGroupItem value="morning" variant="outline" size="sm" aria-label="Morning session">
                        Morning
                      </ToggleGroupItem>
                      <ToggleGroupItem value="afternoon" variant="outline" size="sm" aria-label="Afternoon session">
                        Afternoon
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </div>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => removeEntry(activeEntry.date)}
                >
                  <X className="mr-2 h-4 w-4" />
                  Remove date
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-28 items-center rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              Choose the date to mark leave.
            </div>
          )}
        </div>
      </TabsContent>

      <TabsContent value="selected" className="mt-0">
        {entries.length > 0 ? (
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {entries.map((entry) => (
              <button
                key={entry.date}
                type="button"
                onClick={() => {
                  setActiveDate(entry.date);
                  setActiveTab('calendar');
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent',
                  activeDate === entry.date && 'border-primary bg-accent',
                )}
              >
                <span>{format(leaveDateToDate(entry.date), 'MMM d, yyyy')}</span>
                <span className="text-xs text-muted-foreground">{getLeaveEntryLabel(entry)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            No leave dates selected.
          </p>
        )}
      </TabsContent>
    </Tabs>
  );
}
