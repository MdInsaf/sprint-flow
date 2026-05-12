import { useCallback, useEffect, useMemo, useState } from 'react';

type StateInitializer<T> = T | (() => T);

const STORAGE_PREFIX = 'sprint-flow:page-state';

function resolveInitialState<T>(initialState: StateInitializer<T>): T {
  return typeof initialState === 'function'
    ? (initialState as () => T)()
    : initialState;
}

export function usePersistedPageState<T>(
  key: string,
  initialState: StateInitializer<T>,
) {
  const storageKey = useMemo(() => `${STORAGE_PREFIX}:${key}`, [key]);

  const [state, setState] = useState<T>(() => {
    const fallback = resolveInitialState(initialState);
    if (typeof window === 'undefined') {
      return fallback;
    }

    try {
      const raw = window.sessionStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore storage write failures and keep the UI working.
    }
  }, [state, storageKey]);

  const resetState = useCallback(() => {
    const fallback = resolveInitialState(initialState);
    setState(fallback);

    if (typeof window === 'undefined') {
      return;
    }

    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore storage cleanup failures and keep the UI working.
    }
  }, [initialState, storageKey]);

  return [state, setState, resetState] as const;
}
