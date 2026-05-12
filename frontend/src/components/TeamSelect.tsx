import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface TeamSelectProps {
  teams: string[];
  value: string;
  onChange: (value: string) => void;
  triggerClassName?: string;
  placeholder?: string;
}

export function TeamSelect({
  teams,
  value,
  onChange,
  triggerClassName,
  placeholder = 'Team',
}: TeamSelectProps) {
  const location = useLocation();
  const canSwitchHere = location.pathname === '/workspace' && teams.length > 1;
  const label = value || placeholder;

  if (!canSwitchHere) {
    return (
      <div
        className={cn(
          'inline-flex h-10 items-center rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground',
          triggerClassName
        )}
      >
        <span className="truncate">{label}</span>
      </div>
    );
  }

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={triggerClassName}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {teams.map((team) => (
          <SelectItem key={team} value={team}>
            {team}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
