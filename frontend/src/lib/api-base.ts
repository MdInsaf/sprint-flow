function getHostedApiBase(hostname: string, protocol: string) {
  const parts = hostname.split('.');
  if (parts[0] !== 'sprint-flow') {
    return null;
  }
  return '/v1/api';
}

function getDefaultApiBase() {
  if (typeof window === 'undefined') {
    return '/v1/api';
  }

  const { hostname, protocol } = window.location;
  if (
    hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '::1'
    || hostname === '[::1]'
  ) {
    return import.meta.env.DEV ? '/v1/api' : `${protocol}//127.0.0.1:8000/v1/api`;
  }

  const hostedApiBase = getHostedApiBase(hostname, protocol);
  if (hostedApiBase) {
    return hostedApiBase;
  }

  return '/v1/api';
}

const configuredApiBase = (import.meta.env.VITE_API_URL || '').trim();

export const API_BASE = configuredApiBase || getDefaultApiBase();
