import { useEffect, useMemo, useState } from 'react';
import { useTeamMembers } from '@/hooks/use-team-members';
import { useSprints } from '@/hooks/use-sprints';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_TEAM, hasTeamAccess } from '@/lib/team-roles';

const DEFAULT_TEAMS = ['Developers', 'R&D', 'GRC'];

export function useTeamSelection(preferredTeam?: string) {
  const { user, accessibleTeams, selectedTeam, setSelectedTeam } = useAuth();
  const { data: teamMembers = [] } = useTeamMembers();
  const { data: sprints = [] } = useSprints();

  const normalizedRole = (user?.role || '').toLowerCase();
  const isSuperAdmin = normalizedRole === 'super admin';

  const teams = useMemo(() => {
    if (!isSuperAdmin) {
      return accessibleTeams.length > 0 ? accessibleTeams : [user?.team || DEFAULT_TEAM];
    }
    const names = new Set(DEFAULT_TEAMS);
    teamMembers.forEach((member) => {
      names.add(member.team || DEFAULT_TEAM);
    });
    sprints.forEach((sprint) => {
      names.add(sprint.team || DEFAULT_TEAM);
    });
    if (user?.team) {
      names.add(user.team);
    }
    return Array.from(names);
  }, [accessibleTeams, isSuperAdmin, user?.team, teamMembers, sprints]);

  const fallbackTeam = preferredTeam || DEFAULT_TEAM;
  const [localSelectedTeam, setLocalSelectedTeam] = useState(selectedTeam || fallbackTeam);

  useEffect(() => {
    if (!localSelectedTeam || !teams.includes(localSelectedTeam)) {
      const next = teams.includes(fallbackTeam) ? fallbackTeam : teams[0] || DEFAULT_TEAM;
      if (next !== localSelectedTeam) {
        setLocalSelectedTeam(next);
      }
    }
  }, [localSelectedTeam, teams, fallbackTeam]);

  useEffect(() => {
    if (localSelectedTeam && localSelectedTeam !== selectedTeam && (isSuperAdmin || hasTeamAccess(user, localSelectedTeam))) {
      setSelectedTeam(localSelectedTeam);
    }
  }, [isSuperAdmin, localSelectedTeam, selectedTeam, setSelectedTeam, user]);

  useEffect(() => {
    if (selectedTeam && selectedTeam !== localSelectedTeam) {
      setLocalSelectedTeam(selectedTeam);
    }
  }, [localSelectedTeam, selectedTeam]);

  return { teams, selectedTeam: localSelectedTeam, setSelectedTeam: setLocalSelectedTeam };
}
