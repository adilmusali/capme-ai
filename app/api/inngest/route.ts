import { serve } from 'inngest/next';
import { inngest } from '@/lib/inngest/client';
import {
  cleanupUploadFacesFn,
  indexUploadFacesFn,
  reindexPendingUploadsFn,
} from '@/lib/inngest/functions/face-indexing';

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [indexUploadFacesFn, cleanupUploadFacesFn, reindexPendingUploadsFn],
});
