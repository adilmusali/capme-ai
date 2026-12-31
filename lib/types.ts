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

/** Watermarked guest preview lifecycle state stored on public.uploads. */
export type UploadPreviewStatus = 'pending' | 'processing' | 'ready' | 'skipped' | 'failed';

/** Cached ZIP archive lifecycle state stored on public.claims. */
export type ClaimArchiveStatus = 'none' | 'building' | 'ready' | 'failed';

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
  previewUrl?: string;
  previewStatus?: UploadPreviewStatus;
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

/** Destination QR code that recorded a guest scan event. */
export type QrScanSource = 'upload' | 'find_photos';

/** Lookback range supported by organizer analytics endpoints and views. */
export type AnalyticsRange = '7d' | '30d' | '90d' | '1y' | 'all';

/** Period-over-period delta formatted for KPI cards. */
export interface OrganizerAnalyticsDelta {
  label: string;
  changeType: 'positive' | 'negative';
}

/** Current and previous window totals with computed delta. */
export interface OrganizerAnalyticsMetric {
  value: number;
  previousValue: number;
  delta: OrganizerAnalyticsDelta;
}

/** Top-level KPI summary returned by GET /api/organizer/analytics. */
export interface OrganizerAnalyticsSummary {
  revenue: OrganizerAnalyticsMetric;
  qrScans: OrganizerAnalyticsMetric;
  uploads: OrganizerAnalyticsMetric;
  claims: OrganizerAnalyticsMetric;
  paidDownloads: OrganizerAnalyticsMetric;
}

/** Four-stage guest conversion funnel metrics and rates. */
export interface OrganizerFunnelSummary {
  qrScans: number;
  uploadQrScans: number;
  findPhotosQrScans: number;
  uploads: number;
  claims: number;
  matchedMediaTotal: number;
  paidDownloads: number;
  revenue: number;
  averageOrderValue: number;
  uploadsProgressPct: number;
  claimsProgressPct: number;
  paidProgressPct: number;
  uploadsSubtext: string;
  claimsSubtext: string;
  paidSubtext: string;
  scanToClaimPct: number | null;
  claimToPaidPct: number | null;
  scanToPaidPct: number | null;
  avgPhotosPerScan: number | null;
  avgMatchesPerClaim: number | null;
}

/** Time-series point bucketed by actual scan, upload, claim, and payment timestamps. */
export interface OrganizerTimeSeriesPoint {
  name: string;
  revenue: number;
  uploads: number;
  qrScans: number;
  claims: number;
  paidDownloads: number;
}

/** Per-event activity rollup for the selected analytics window. */
export interface OrganizerEventPerformanceRow {
  id: string;
  name: string;
  date: string;
  status: Event['status'];
  qrScans: number;
  uploadQrScans: number;
  findPhotosQrScans: number;
  photos: number;
  claims: number;
  paidDownloads: number;
  claimConversionPct: number | null;
  revenue: number;
}

/** Minimal event option for filtering organizer analytics views. */
export interface OrganizerEventOption {
  id: string;
  name: string;
  date: string;
  status: Event['status'];
}

/** Full payload returned by GET /api/organizer/analytics. */
export interface OrganizerAnalyticsResponse {
  range: AnalyticsRange;
  eventId: string | null;
  hasScanSourceBreakdown: boolean;
  generatedAt: string;
  events: OrganizerEventOption[];
  summary: OrganizerAnalyticsSummary;
  funnel: OrganizerFunnelSummary;
  timeSeries: OrganizerTimeSeriesPoint[];
  eventPerformance: OrganizerEventPerformanceRow[];
}
