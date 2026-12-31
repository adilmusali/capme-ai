import { serve } from 'inngest/next';
import { inngest } from '@/lib/inngest/client';
import {
  cleanupUploadFacesFn,
  indexUploadFacesFn,
  reindexPendingUploadsFn,
} from '@/lib/inngest/functions/face-indexing';
import {
  generateUploadPreviewFn,
  regenerateEventPreviewsFn,
} from '@/lib/inngest/functions/preview-generation';

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    indexUploadFacesFn,
    cleanupUploadFacesFn,
    reindexPendingUploadsFn,
    generateUploadPreviewFn,
    regenerateEventPreviewsFn,
  ],
});
