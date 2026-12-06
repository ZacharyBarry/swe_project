export function isLocalDemoEnabled(dev: boolean, flag: unknown, hostname: string): boolean {
  return dev && flag === 'true' && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
}

export const localDemoMode = isLocalDemoEnabled(
  import.meta.env?.DEV === true,
  import.meta.env?.VITE_LOCAL_DEMO,
  typeof window === 'undefined' ? '' : window.location.hostname,
);
