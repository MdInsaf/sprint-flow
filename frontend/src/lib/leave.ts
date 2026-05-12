import { format } from 'date-fns';
import { LeaveDateEntry, LeaveDateValue } from '@/types';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

export const toLeaveDateKey = (date: Date) => format(date, 'yyyy-MM-dd');

export const leaveDateToDate = (value: string) => new Date(`${value}T00:00:00`);

function normalizeDateValue(value?: string) {
  if (!value) return '';
  const match = value.match(DATE_PATTERN);
  if (match) return match[0];

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return format(parsed, 'yyyy-MM-dd');
}

function normalizeEntry(value: LeaveDateValue): LeaveDateEntry | null {
  if (typeof value === 'string') {
    const date = normalizeDateValue(value);
    return date ? { date, type: 'full' } : null;
  }

  if (!value || typeof value !== 'object') return null;

  const date = normalizeDateValue(value.date);
  if (!date) return null;

  if (value.type === 'half') {
    return {
      date,
      type: 'half',
      session: value.session === 'afternoon' ? 'afternoon' : 'morning',
    };
  }

  return { date, type: 'full' };
}

export function normalizeLeaveEntries(values?: LeaveDateValue[]) {
  const byDate = new Map<string, LeaveDateEntry>();

  (values || []).forEach((value) => {
    const entry = normalizeEntry(value);
    if (entry) {
      byDate.set(entry.date, entry);
    }
  });

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function serializeLeaveEntries(entries: LeaveDateEntry[]): LeaveDateValue[] {
  return normalizeLeaveEntries(entries).map((entry) => {
    if (entry.type === 'half') {
      return {
        date: entry.date,
        type: 'half',
        session: entry.session === 'afternoon' ? 'afternoon' : 'morning',
      };
    }

    return entry.date;
  });
}

export function getLeaveEntryLabel(entry: LeaveDateEntry) {
  if (entry.type === 'half') {
    return `${entry.session === 'afternoon' ? 'Afternoon' : 'Morning'} half day`;
  }

  return 'Full day';
}
