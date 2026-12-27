/**
 * v1.62: Account cloud save stub for the portal and stripped builds.
 * vite.config.ts swaps src/systems/cloudSave.ts for this module when VITE_TARGET is portal or
 * stripped. Cloud accounts are parked (CLOUD_ACCOUNTS_ENABLED = false), so these bundles keep
 * local saves only and ship no Supabase SDK chunk and no sign-in code.
 */
export const CLOUD_ACCOUNTS_ENABLED = false;

export type CloudPhase = 'off' | 'idle' | 'signingIn' | 'syncing' | 'saving' | 'synced' | 'error';

export interface CloudStatus {
  configured: boolean;
  signedIn: boolean;
  displayName: string | null;
  phase: CloudPhase;
  message: string;
  lastSyncedAtMs: number | null;
}

export interface CloudSaveHandle {
  start(): void;
  getStatus(): CloudStatus;
  signInWithFacebook(): Promise<void>;
  syncNow(): Promise<void>;
  signOut(): Promise<void>;
  notifySaved(): void;
  flush(): Promise<void>;
}

const STATUS: CloudStatus = {
  configured: false,
  signedIn: false,
  displayName: null,
  phase: 'off',
  message: '',
  lastSyncedAtMs: null,
};

export function createCloudSave(_deps?: unknown, _config?: unknown): CloudSaveHandle {
  return {
    start(): void {},
    getStatus(): CloudStatus {
      return { ...STATUS };
    },
    async signInWithFacebook(): Promise<void> {},
    async syncNow(): Promise<void> {},
    async signOut(): Promise<void> {},
    notifySaved(): void {},
    async flush(): Promise<void> {},
  };
}
