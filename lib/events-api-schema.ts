import { z } from 'zod';

const eventStatus = z.enum(['active', 'completed', 'draft']);

/** Request body for POST /api/events */
export const createEventBodySchema = z.object({
  name: z.string().min(1, 'name is required').max(500).transform((s) => s.trim()),
  date: z.string().min(1, 'date is required'),
  status: eventStatus.optional().default('draft'),
  budget: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number().min(0).optional()
  ),
});

/** Request body for PATCH /api/events/[id] */
export const updateEventBodySchema = z.object({
  name: z.string().min(1).max(500).transform((s) => s.trim()).optional(),
  date: z.string().min(1).optional(),
  status: eventStatus.optional(),
  budget: z.preprocess(
    (v) => (v === '' ? null : (v === null || v === undefined ? v : Number(v))),
    z.union([z.number().min(0), z.null()]).optional()
  ),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one of name, date, status, or budget is required' }
);

export type CreateEventBody = z.infer<typeof createEventBodySchema>;
export type UpdateEventBody = z.infer<typeof updateEventBodySchema>;
