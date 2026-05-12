const STORAGE_KEY = 'active-team-selection';

let activeTeam: string | null =
  typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;

export function getActiveTeamSelection() {
  return activeTeam;
}

export function setActiveTeamSelection(team: string | null) {
  activeTeam = team;
  if (typeof window === 'undefined') return;
  if (team) {
    window.localStorage.setItem(STORAGE_KEY, team);
    return;
  }
  window.localStorage.removeItem(STORAGE_KEY);
}
