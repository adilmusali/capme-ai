import { z } from 'zod';

export interface UserSettingsData {
  name: string;
  email: string;
  brandColor: string;
  logoUrl: string | null;
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkOpacity: number;
  notifyNewUploads: boolean;
  notifyNewClaims: boolean;
  notifyNewUsers: boolean;
  notifySystemAlerts: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettingsData = {
  name: '',
  email: '',
  brandColor: '#2563eb',
  logoUrl: null,
  watermarkEnabled: true,
  watermarkText: '© Capme.ai',
  watermarkOpacity: 30,
  notifyNewUploads: true,
  notifyNewClaims: true,
  notifyNewUsers: true,
  notifySystemAlerts: true,
};

export const updateUserSettingsSchema = z
  .object({
    name: z.string().trim().min(1, 'Name cannot be empty').max(120).optional(),
    brandColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Brand color must be a valid 6-digit hex color')
      .optional(),
    watermarkEnabled: z.boolean().optional(),
    watermarkText: z.string().trim().max(120).optional(),
    watermarkOpacity: z.number().int().min(10).max(90).optional(),
    notifyNewUploads: z.boolean().optional(),
    notifyNewClaims: z.boolean().optional(),
    notifyNewUsers: z.boolean().optional(),
    notifySystemAlerts: z.boolean().optional(),
  })
  .strict();

export type UpdateUserSettingsInput = z.infer<typeof updateUserSettingsSchema>;
