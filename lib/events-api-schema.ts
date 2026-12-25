import { z } from 'zod';

const eventStatus = z.enum(['active', 'completed', 'draft']);

/** Validates an ISO-8601 timestamp string and normalizes it to UTC ISO format. */
const isoDateTimeString = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'uploadExpiresAt must be a valid ISO datetime string',
  })
  .transform((val) => new Date(val).toISOString());

/** Request body for creating a new event. */
export const createEventBodySchema = z.object({
  name: z.string().min(1, 'name is required').max(500).transform((s) => s.trim()),
  date: z.string().min(1, 'date is required'),
  status: eventStatus.optional().default('draft'),
  budget: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number().min(0).optional()
  ),
});

/** Request body for updating an event and its guest upload rules. */
export const updateEventBodySchema = z
  .object({
    name: z.string().min(1).max(500).transform((s) => s.trim()).optional(),
    date: z.string().min(1).optional(),
    status: eventStatus.optional(),
    budget: z.preprocess(
      (v) => (v === '' ? null : v === null || v === undefined ? v : Number(v)),
      z.union([z.number().min(0), z.null()]).optional()
    ),
    uploadLinksEnabled: z.boolean().optional(),
    uploadExpiresAt: z.union([isoDateTimeString, z.null()]).optional(),
    uploadMaxFilesTotal: z.preprocess(
      (v) =>
        v === '' || v === undefined
          ? undefined
          : v === null
            ? null
            : Number(v),
      z.union([z.number().int().min(0), z.null()]).optional()
    ),
    /** Plaintext passcode; the server hashes it. Null or empty string clears it. */
    uploadPasscode: z.union([z.string().max(128), z.null()]).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export type CreateEventBody = z.infer<typeof createEventBodySchema>;
export type UpdateEventBody = z.infer<typeof updateEventBodySchema>;
