import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicSupabaseEnv } from '@/lib/env';
import { logger } from '@/lib/logger';
import type {
  ClaimArchiveStatus,
  FaceBoundingBox,
  QrScanSource,
  UploadIndexingStatus,
  UploadPreviewStatus,
} from '@/lib/types';

const PLACEHOLDER_SUPABASE_URL = 'https://your-project.supabase.co';
const PLACEHOLDER_SUPABASE_KEY = 'your-anon-key';

export function createSupabaseClient(): SupabaseClient<Database> {
  const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';
  const isProdRuntime = process.env.NODE_ENV === 'production' && !isBuildPhase;

  if (isProdRuntime) {
    const { url, anonKey } = getPublicSupabaseEnv();
    return createClient<Database>(url, anonKey);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (process.env.NODE_ENV === 'development' && (!supabaseUrl || !supabaseKey)) {
    logger.warn('Supabase client falling back to placeholder credentials in development');
  }
  return createClient<Database>(
    supabaseUrl || PLACEHOLDER_SUPABASE_URL,
    supabaseKey || PLACEHOLDER_SUPABASE_KEY
  );
}

/** Default Supabase client instance typed with the public database schema. */
export const supabase = createSupabaseClient();

export type PublicEventRpcRow = {
  id: string;
  name: string;
  date: string;
  status: string;
  qr_code_url: string;
  uploads_count: number;
  upload_expires_at: string | null;
  upload_max_files_total: number | null;
  upload_links_enabled: boolean;
  upload_passcode_required: boolean;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          full_name: string | null;
          avatar_url: string | null;
          role: string;
          status: string;
          stripe_customer_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          role?: string;
          status?: string;
          stripe_customer_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          role?: string;
          status?: string;
          stripe_customer_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_settings: {
        Row: {
          user_id: string;
          brand_color: string;
          logo_url: string | null;
          watermark_enabled: boolean;
          watermark_text: string;
          watermark_opacity: number;
          notify_new_uploads: boolean;
          notify_new_claims: boolean;
          notify_new_users: boolean;
          notify_system_alerts: boolean;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          brand_color?: string;
          logo_url?: string | null;
          watermark_enabled?: boolean;
          watermark_text?: string;
          watermark_opacity?: number;
          notify_new_uploads?: boolean;
          notify_new_claims?: boolean;
          notify_new_users?: boolean;
          notify_system_alerts?: boolean;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          brand_color?: string;
          logo_url?: string | null;
          watermark_enabled?: boolean;
          watermark_text?: string;
          watermark_opacity?: number;
          notify_new_uploads?: boolean;
          notify_new_claims?: boolean;
          notify_new_users?: boolean;
          notify_system_alerts?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          name: string;
          date: string;
          status: string;
          qr_code_url: string;
          organizer_id: string | null;
          budget: number | null;
          upload_expires_at: string | null;
          upload_max_files_total: number | null;
          upload_links_enabled: boolean;
          upload_passcode_required: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          date: string;
          status?: string;
          qr_code_url: string;
          organizer_id?: string | null;
          budget?: number | null;
          upload_expires_at?: string | null;
          upload_max_files_total?: number | null;
          upload_links_enabled?: boolean;
          upload_passcode_required?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          date?: string;
          status?: string;
          qr_code_url?: string;
          organizer_id?: string | null;
          budget?: number | null;
          upload_expires_at?: string | null;
          upload_max_files_total?: number | null;
          upload_links_enabled?: boolean;
          upload_passcode_required?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      event_upload_secrets: {
        Row: {
          event_id: string;
          passcode_hash: string;
          updated_at: string;
        };
        Insert: {
          event_id: string;
          passcode_hash: string;
          updated_at?: string;
        };
        Update: {
          event_id?: string;
          passcode_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'event_upload_secrets_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: true;
            referencedRelation: 'events';
            referencedColumns: ['id'];
          },
        ];
      };
      uploads: {
        Row: {
          id: string;
          event_id: string;
          file_url: string;
          storage_path: string | null;
          preview_path: string | null;
          preview_status: UploadPreviewStatus;
          file_size_bytes: number | null;
          file_type: string;
          faces_detected: string[];
          uploader_name: string | null;
          uploader_email: string | null;
          indexing_status: UploadIndexingStatus;
          indexed_at: string | null;
          indexing_error: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          file_url: string;
          storage_path?: string | null;
          preview_path?: string | null;
          preview_status?: UploadPreviewStatus;
          file_size_bytes?: number | null;
          file_type: string;
          faces_detected?: string[];
          uploader_name?: string | null;
          uploader_email?: string | null;
          indexing_status?: UploadIndexingStatus;
          indexed_at?: string | null;
          indexing_error?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          file_url?: string;
          storage_path?: string | null;
          preview_path?: string | null;
          preview_status?: UploadPreviewStatus;
          file_size_bytes?: number | null;
          file_type?: string;
          faces_detected?: string[];
          uploader_name?: string | null;
          uploader_email?: string | null;
          indexing_status?: UploadIndexingStatus;
          indexed_at?: string | null;
          indexing_error?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'uploads_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'events';
            referencedColumns: ['id'];
          },
        ];
      };
      qr_scan_events: {
        Row: {
          id: string;
          event_id: string;
          source: QrScanSource;
          scanned_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          source?: QrScanSource;
          scanned_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          source?: QrScanSource;
          scanned_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'qr_scan_events_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'events';
            referencedColumns: ['id'];
          },
        ];
      };
      faces: {
        Row: {
          id: string;
          event_id: string;
          upload_id: string;
          rekognition_collection_id: string;
          rekognition_face_id: string;
          rekognition_image_id: string | null;
          bounding_box: FaceBoundingBox;
          confidence: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          upload_id: string;
          rekognition_collection_id: string;
          rekognition_face_id: string;
          rekognition_image_id?: string | null;
          bounding_box?: FaceBoundingBox;
          confidence: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          upload_id?: string;
          rekognition_collection_id?: string;
          rekognition_face_id?: string;
          rekognition_image_id?: string | null;
          bounding_box?: FaceBoundingBox;
          confidence?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'faces_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'events';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'faces_upload_id_fkey';
            columns: ['upload_id'];
            isOneToOne: false;
            referencedRelation: 'uploads';
            referencedColumns: ['id'];
          },
        ];
      };
      claims: {
        Row: {
          id: string;
          event_id: string;
          selfie_url: string;
          matched_media_ids: string[];
          payment_status: string;
          download_url: string | null;
          user_email: string | null;
          stripe_checkout_session_id: string | null;
          download_token_nonce: string | null;
          download_expires_at: string | null;
          archive_path: string | null;
          archive_size_bytes: number | null;
          archive_status: ClaimArchiveStatus;
          download_count: number;
          last_downloaded_at: string | null;
          fulfillment_email_sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          selfie_url: string;
          matched_media_ids?: string[];
          payment_status?: string;
          download_url?: string | null;
          user_email?: string | null;
          stripe_checkout_session_id?: string | null;
          download_token_nonce?: string | null;
          download_expires_at?: string | null;
          archive_path?: string | null;
          archive_size_bytes?: number | null;
          archive_status?: ClaimArchiveStatus;
          download_count?: number;
          last_downloaded_at?: string | null;
          fulfillment_email_sent_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          selfie_url?: string;
          matched_media_ids?: string[];
          payment_status?: string;
          download_url?: string | null;
          user_email?: string | null;
          stripe_checkout_session_id?: string | null;
          download_token_nonce?: string | null;
          download_expires_at?: string | null;
          archive_path?: string | null;
          archive_size_bytes?: number | null;
          archive_status?: ClaimArchiveStatus;
          download_count?: number;
          last_downloaded_at?: string | null;
          fulfillment_email_sent_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'claims_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'events';
            referencedColumns: ['id'];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          claim_id: string | null;
          event_id: string | null;
          amount: number;
          stripe_id: string;
          stripe_payment_intent_id: string | null;
          stripe_charge_id: string | null;
          stripe_subscription_id: string | null;
          stripe_customer_id: string | null;
          status: string;
          payment_type: string;
          currency: string;
          user_email: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          claim_id?: string | null;
          event_id?: string | null;
          amount: number;
          stripe_id?: string;
          stripe_payment_intent_id?: string | null;
          stripe_charge_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_customer_id?: string | null;
          status?: Database['public']['Enums']['payment_status'];
          payment_type?: Database['public']['Enums']['payment_type'];
          currency?: string;
          user_email?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          claim_id?: string | null;
          event_id?: string | null;
          amount?: number;
          stripe_id?: string;
          stripe_payment_intent_id?: string | null;
          stripe_charge_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_customer_id?: string | null;
          status?: Database['public']['Enums']['payment_status'];
          payment_type?: Database['public']['Enums']['payment_type'];
          currency?: string;
          user_email?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_claim_id_fkey';
            columns: ['claim_id'];
            isOneToOne: false;
            referencedRelation: 'claims';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'events';
            referencedColumns: ['id'];
          },
        ];
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          stripe_subscription_id: string;
          stripe_price_id: string | null;
          stripe_customer_id: string | null;
          status: string;
          current_period_start: string | null;
          current_period_end: string | null;
          cancel_at_period_end: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          stripe_subscription_id: string;
          stripe_price_id?: string | null;
          stripe_customer_id?: string | null;
          status?: string;
          current_period_start?: string | null;
          current_period_end?: string | null;
          cancel_at_period_end?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          stripe_subscription_id?: string;
          stripe_price_id?: string | null;
          stripe_customer_id?: string | null;
          status?: string;
          current_period_start?: string | null;
          current_period_end?: string | null;
          cancel_at_period_end?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      wallets: {
        Row: {
          id: string;
          user_id: string;
          currency: string;
          wallet_kind: 'user' | 'organizer';
          current_balance: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          currency: string;
          wallet_kind?: 'user' | 'organizer';
          current_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          currency?: string;
          wallet_kind?: 'user' | 'organizer';
          current_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      wallet_transactions: {
        Row: {
          id: string;
          wallet_id: string;
          type: 'topup' | 'spend' | 'refund' | 'adjustment';
          amount: number;
          balance_before: number | null;
          balance_after: number | null;
          source: 'payment_provider' | 'wallet' | 'admin';
          external_payment_id: string | null;
          order_id: string | null;
          event_id: string | null;
          idempotency_key: string;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          wallet_id: string;
          type: 'topup' | 'spend' | 'refund' | 'adjustment';
          amount: number;
          balance_before?: number | null;
          balance_after?: number | null;
          source?: 'payment_provider' | 'wallet' | 'admin';
          external_payment_id?: string | null;
          order_id?: string | null;
          event_id?: string | null;
          idempotency_key: string;
          note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          wallet_id?: string;
          type?: 'topup' | 'spend' | 'refund' | 'adjustment';
          amount?: number;
          balance_before?: number | null;
          balance_after?: number | null;
          source?: 'payment_provider' | 'wallet' | 'admin';
          external_payment_id?: string | null;
          order_id?: string | null;
          event_id?: string | null;
          idempotency_key?: string;
          note?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wallet_transactions_wallet_id_fkey';
            columns: ['wallet_id'];
            isOneToOne: false;
            referencedRelation: 'wallets';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      events_with_aggregates: {
        Row: {
          id: string;
          name: string;
          date: string;
          status: string;
          qr_code_url: string;
          organizer_id: string | null;
          uploads_count: number;
          claims_count: number;
          revenue: number;
          qr_scans_count: number;
          budget: number | null;
          upload_expires_at: string | null;
          upload_max_files_total: number | null;
          upload_links_enabled: boolean;
          upload_passcode_required: boolean;
        };
        Relationships: [];
      };
    };
    Functions: {
      is_admin_user: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      get_public_events: {
        Args: {
          p_limit?: number;
          p_offset?: number;
        };
        Returns: PublicEventRpcRow[];
      };
      get_public_event: {
        Args: {
          p_event_id: string;
        };
        Returns: PublicEventRpcRow[];
      };
    };
    Enums: {
      payment_status:
        | 'pending'
        | 'requires_payment_method'
        | 'processing'
        | 'succeeded'
        | 'canceled'
        | 'failed'
        | 'refunded';
      payment_type: 'one_time' | 'subscription';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
