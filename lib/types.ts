/** Role used for route protection and data access. */
export type AppRole = 'admin' | 'organizer' | 'user';

/** Profile status (admin-managed). */
export type ProfileStatus = 'active' | 'inactive' | 'suspended';

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: AppRole;
  status: ProfileStatus;
  stripeCustomerId?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicEvent {
  id: string;
  name: string;
  date: string;
  status: 'active' | 'completed';
  uploads: number;
  qrCode: string;
  /** UTC ISO timestamp after which guest uploads are rejected. */
  uploadExpiresAt: string | null;
  /** Maximum total uploads allowed for this event, or null for unlimited. */
  uploadMaxFilesTotal: number | null;
  /** False when the organizer has turned off guest uploads for this event. */
  uploadLinksEnabled: boolean;
  /** True when guests must enter a passcode to upload (the secret is never sent to clients). */
  uploadPasscodeRequired: boolean;
}

export interface Event {
  id: string;
  name: string;
  date: string;
  status: 'active' | 'completed' | 'draft';
  uploads: number;
  claims: number;
  revenue: number;
  qrCode: string;
  organizerId?: string | null;
  qrScans: number;
  budget?: number | null;
  /** ISO 8601 (UTC). When set, guest uploads are rejected after this instant. */
  uploadExpiresAt: string | null;
  /** When set, caps total upload rows for this event. */
  uploadMaxFilesTotal: number | null;
  /** When false, guest upload endpoints reject new uploads. */
  uploadLinksEnabled: boolean;
  /** True when a guest passcode is configured (secret is never exposed). */
  uploadPasscodeRequired: boolean;
}

/** Background face-indexing lifecycle state stored on public.uploads. */
export type UploadIndexingStatus = 'pending' | 'processing' | 'indexed' | 'skipped' | 'failed';

/** Normalized face bounding box coordinates (0 to 1 ratios relative to image dimensions). */
export interface FaceBoundingBox {
  width: number;
  height: number;
  left: number;
  top: number;
}

/** Individual indexed face detection returned by admin face library endpoints. */
export interface IndexedFaceRecord {
  id: string;
  eventId: string;
  eventName: string;
  uploadId: string;
  mediaUrl: string;
  mediaFilename: string;
  rekognitionCollectionId: string;
  rekognitionFaceId: string;
  rekognitionImageId: string | null;
  boundingBox: FaceBoundingBox;
  confidence: number;
  createdAt: string;
}

export interface MediaFile {
  id: string;
  filename: string;
  eventId: string;
  eventName: string;
  type: 'image' | 'video';
  url: string;
  uploadDate: string;
  facesDetected: number;
  size: string;
  uploader?: string;
  indexingStatus?: UploadIndexingStatus;
}

/** Claim payment status (aligned with DB claims.payment_status and payment lifecycle). */
export type ClaimPaymentStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'refunded';

export interface Claim {
  id: string;
  eventId: string;
  eventName: string;
  userEmail: string;
  matchCount: number;
  amount: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid' | 'refunded';
  /** When present, matches DB payment_status for revenue/refund alignment. */
  paymentStatus?: ClaimPaymentStatus;
  createdAt: string;
  selfieUrl: string;
}

/** Payment status (aligned with DB payment_status enum and Stripe). */
export type PaymentStatus =
  | 'pending'
  | 'requires_payment_method'
  | 'processing'
  | 'succeeded'
  | 'canceled'
  | 'failed'
  | 'refunded';

/** Payment type (one-time vs subscription). */
export type PaymentType = 'one_time' | 'subscription';

export interface Payment {
  id: string;
  claimId?: string | null;
  eventId: string | null;
  eventName?: string;
  userEmail: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentType: PaymentType;
  /** Legacy Stripe id (e.g. checkout session); prefer specific IDs below for reconciliation. */
  stripeId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeChargeId?: string | null;
  stripeSubscriptionId?: string | null;
  stripeCustomerId?: string | null;
  createdAt: string;
}

/** Stripe subscription status (aligned with Stripe subscription status). */
export type SubscriptionStatus =
  | 'active'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'past_due'
  | 'paused'
  | 'trialing'
  | 'unpaid';

export interface Subscription {
  id: string;
  userId: string;
  stripeSubscriptionId: string;
  stripePriceId: string | null;
  stripeCustomerId: string | null;
  status: SubscriptionStatus;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}
