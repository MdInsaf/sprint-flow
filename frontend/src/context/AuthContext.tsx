import React, { createContext, useContext, useState, useEffect } from 'react';
import { TeamMember } from '@/types';
import { fetchCurrentUser, loginWithCredentials, logoutCurrentUser } from '@/lib/store';
import { getActiveTeamSelection, setActiveTeamSelection } from '@/lib/selected-team';
import { getAuthToken, clearAuthToken } from '@/lib/csrf';
import { getMemberTeams, getPrimaryTeam, getRoleForTeam, hasAnyRole, hasTeamAccess } from '@/lib/team-roles';

interface AuthContextType {
  user: TeamMember | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  selectedTeam: string;
  setSelectedTeam: (team: string) => void;
  accessibleTeams: string[];
  isManager: boolean;
  isSpectator: boolean;
  isQA: boolean;
  canViewManagerPages: boolean;
  canViewQaPages: boolean;
  ready: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [rawUser, setRawUser] = useState<TeamMember | null>(null);
  const [selectedTeam, setSelectedTeamState] = useState(getActiveTeamSelection() || '');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        // Only attempt to fetch user if we have a stored auth token.
        if (getAuthToken()) {
          const me = await fetchCurrentUser();
          if (me) {
            setRawUser(me);
          }
        }
      } finally {
        setReady(true);
      }
    };
    bootstrap();
  }, []);

  const login = async (email: string, password: string) => {
    setReady(false);
    const authedUser = await loginWithCredentials(email, password);
    setRawUser(authedUser);
    setReady(true);
  };

  const logout = async () => {
    await logoutCurrentUser();
    clearAuthToken();
    setRawUser(null);
    setSelectedTeamState('');
    setActiveTeamSelection(null);
    setReady(true);
  };

  const refreshUser = async () => {
    const me = await fetchCurrentUser();
    if (me) {
      setRawUser(me);
      return;
    }
    setRawUser(null);
  };

  const accessibleTeams = rawUser ? getMemberTeams(rawUser) : [];
  const canAccessAnyTeam = rawUser ? hasAnyRole(rawUser, ['Super Admin']) : false;

  useEffect(() => {
    if (!rawUser) return;
    const nextTeam = (canAccessAnyTeam && selectedTeam)
      ? selectedTeam
      : hasTeamAccess(rawUser, selectedTeam)
      ? selectedTeam
      : getPrimaryTeam(rawUser);
    if (nextTeam !== selectedTeam) {
      setSelectedTeamState(nextTeam);
    }
  }, [canAccessAnyTeam, rawUser, selectedTeam]);

  useEffect(() => {
    setActiveTeamSelection(selectedTeam || null);
  }, [selectedTeam]);

  const setSelectedTeam = (team: string) => {
    setActiveTeamSelection(team || null);
    setSelectedTeamState(team);
  };

  const effectiveTeam = rawUser
    ? (canAccessAnyTeam && selectedTeam)
      ? selectedTeam
      : hasTeamAccess(rawUser, selectedTeam)
      ? selectedTeam
      : getPrimaryTeam(rawUser)
    : '';
  const user = rawUser
    ? {
        ...rawUser,
        team: effectiveTeam,
        role: canAccessAnyTeam ? 'Super Admin' : getRoleForTeam(rawUser, effectiveTeam),
      }
    : null;

  const normalizedRole = (user?.role || '').toLowerCase();
  const isManager = normalizedRole === 'manager' || normalizedRole === 'super admin';
  const isSpectator = normalizedRole === 'spectator';
  const isQA = normalizedRole === 'qa';
  const canViewManagerPages = rawUser ? hasAnyRole(rawUser, ['Manager', 'Super Admin', 'Spectator']) : false;
  const canViewQaPages = rawUser ? hasAnyRole(rawUser, ['Manager', 'Super Admin', 'Spectator', 'QA']) : false;

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        refreshUser,
        selectedTeam: effectiveTeam,
        setSelectedTeam,
        accessibleTeams,
        isManager,
        isSpectator,
        isQA,
        canViewManagerPages,
        canViewQaPages,
        ready,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
