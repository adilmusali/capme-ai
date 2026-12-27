export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'organizer' | 'user';
  status: 'active' | 'inactive' | 'suspended';
  eventsCount: number;
  photosCount?: number;
  revenueGenerated?: number;
  joinDate: string;
  last_login: string;
  avatar?: string;
}

const STORAGE_KEY = 'admin_users_v1';

const DEFAULT_USERS: AdminUser[] = [
  { id: 'user_001', name: 'John Smith', email: 'john@example.com', role: 'organizer', status: 'active', eventsCount: 12, joinDate: '2024-01-15', last_login: '2024-06-15T10:30:00Z' },
  { id: 'user_002', name: 'Sarah Johnson', email: 'sarah@company.com', role: 'organizer', status: 'active', eventsCount: 8, joinDate: '2024-02-20', last_login: '2024-06-14T15:45:00Z' },
  { id: 'user_003', name: 'Mike Wilson', email: 'mike@events.com', role: 'organizer', status: 'inactive', eventsCount: 3, joinDate: '2024-03-10', last_login: '2024-05-20T09:15:00Z' },
  { id: 'user_004', name: 'Admin User', email: 'admin@capme.ai', role: 'admin', status: 'active', eventsCount: 0, joinDate: '2024-01-01', last_login: '2024-06-15T12:00:00Z' },
  { id: 'user_005', name: 'Lisa Brown', email: 'lisa@photography.com', role: 'organizer', status: 'suspended', eventsCount: 5, joinDate: '2024-04-05', last_login: '2024-06-10T14:20:00Z' },
];

export function getAdminUsers(): AdminUser[] {
  if (typeof window === 'undefined') return DEFAULT_USERS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_USERS;
    const parsed = JSON.parse(raw) as AdminUser[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_USERS;
  } catch {
    return DEFAULT_USERS;
  }
}

export function saveAdminUsers(users: AdminUser[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
}

export function addAdminUser(user: AdminUser): void {
  const existing = getAdminUsers();
  const next = [user, ...existing.filter((u) => u.id !== user.id)];
  saveAdminUsers(next);
}

export function updateAdminUser(id: string, patch: Partial<AdminUser>): void {
  const existing = getAdminUsers();
  const next = existing.map((u) => (u.id === id ? { ...u, ...patch } : u));
  saveAdminUsers(next);
}

export function deleteAdminUser(id: string): void {
  saveAdminUsers(getAdminUsers().filter((u) => u.id !== id));
}
