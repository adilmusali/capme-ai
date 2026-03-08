const STORAGE_KEY = 'admin_settings_v1';

export type AdminSettings = {
  name: string;
  email: string;
  notifyNewClaims: boolean;
  notifyNewUsers: boolean;
  notifySystemAlerts: boolean;
};

export const defaultAdminSettings: AdminSettings = {
  name: 'Admin User',
  email: 'admin@capme.ai',
  notifyNewClaims: true,
  notifyNewUsers: true,
  notifySystemAlerts: true,
};

export function loadAdminSettings(): AdminSettings {
  if (typeof window === 'undefined') return defaultAdminSettings;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultAdminSettings;
    return { ...defaultAdminSettings, ...JSON.parse(raw) };
  } catch {
    return defaultAdminSettings;
  }
}

export function saveAdminSettings(settings: AdminSettings): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
