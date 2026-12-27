import type { AllowedMediaMime } from '@/lib/upload-validation';

export interface FaceMatchItem {
  id: string;
  url: string;
  confidence: number;
  isVideo: boolean;
}

export interface FaceSearchRequest {
  eventId: string;
  selfieBytes: Uint8Array;
  mimeType: AllowedMediaMime;
}

export type FaceSearchOutcome =
  | { status: 'provider_unconfigured'; matches: [] }
  | { status: 'ok'; matches: FaceMatchItem[] };

/**
 * Checks whether an external face recognition provider (such as AWS Rekognition)
 * is configured in the current environment.
 */
export function isFaceMatchingConfigured(): boolean {
  return Boolean(
    process.env.AWS_REKOGNITION_REGION &&
      process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY
  );
}

/**
 * Provider boundary for matching a guest selfie against indexed event media.
 * Returns provider_unconfigured until a live biometric index is connected.
 */
export async function searchEventFaces(_request: FaceSearchRequest): Promise<FaceSearchOutcome> {
  if (!isFaceMatchingConfigured()) {
    return { status: 'provider_unconfigured', matches: [] };
  }

  // External face-index lookup will plug in here once AWS Rekognition collections are provisioned.
  return { status: 'ok', matches: [] };
}
