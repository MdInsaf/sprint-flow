import { TeamMember, UserRole } from '@/types';

export const DEFAULT_TEAM = 'Developers';
export const DEFAULT_ROLE: UserRole = 'Developer';

type TeamScopedMember = Pick<TeamMember, 'role' | 'team' | 'team_roles'> | null | undefined;

export function getTeamRoles(member: TeamScopedMember): Record<string, UserRole> {
  const roles: Record<string, UserRole> = {};
  const mappedRoles = member?.team_roles || {};

  Object.entries(mappedRoles).forEach(([team, role]) => {
    if (!team || !role) return;
    roles[team] = role;
  });

  const primaryTeam = member?.team || DEFAULT_TEAM;
  const primaryRole = member?.role || DEFAULT_ROLE;
  if (primaryTeam && primaryRole && !roles[primaryTeam]) {
    roles[primaryTeam] = primaryRole;
  }

  if (Object.keys(roles).length === 0) {
    roles[DEFAULT_TEAM] = DEFAULT_ROLE;
  }

  return roles;
}

export function getMemberTeams(member: TeamScopedMember) {
  return Object.keys(getTeamRoles(member));
}

export function getPrimaryTeam(member: TeamScopedMember) {
  const roles = getTeamRoles(member);
  const preferredTeam = member?.team;
  if (preferredTeam && roles[preferredTeam]) {
    return preferredTeam;
  }
  return Object.keys(roles)[0] || DEFAULT_TEAM;
}

export function getRoleForTeam(member: TeamScopedMember, team?: string): UserRole {
  const roles = getTeamRoles(member);
  const requestedTeam = team || getPrimaryTeam(member);
  return roles[requestedTeam] || roles[getPrimaryTeam(member)] || DEFAULT_ROLE;
}

export function hasTeamAccess(member: TeamScopedMember, team?: string) {
  if (!team) return false;
  return Boolean(getTeamRoles(member)[team]);
}

export function hasAnyRole(member: TeamScopedMember, allowedRoles: UserRole[]) {
  const allowed = new Set(allowedRoles.map((role) => role.toLowerCase()));
  return Object.values(getTeamRoles(member)).some((role) => allowed.has(role.toLowerCase()));
}
