import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

function getEnvVars() {
  if (typeof window === 'undefined') {
    return { supabaseUrl, supabaseKey };
  }
  return { supabaseUrl, supabaseKey };
}

export function createSupabaseClient(): SupabaseClient<Database> {
  const { supabaseUrl, supabaseKey } = getEnvVars();
  if (process.env.NODE_ENV === 'development' && (!supabaseUrl || !supabaseKey)) {
    console.warn(
      'Supabase: Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local'
    );
  }
  return createClient<Database>(
    supabaseUrl || 'https://your-project.supabase.co',
    supabaseKey || 'your-anon-key'
  );
}

/** Default Supabase client instance (typed with Database). */
export const supabase = createSupabaseClient();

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
          upload_passcode_hash: string | null;
          upload_links_enabled: boolean;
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
          upload_passcode_hash?: string | null;
          upload_links_enabled?: boolean;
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
          upload_passcode_hash?: string | null;
          upload_links_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
      };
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
        Insert: Record<string, never>;
        Update: Record<string, never>;
      };
      uploads: {
        Row: {
          id: string;
          event_id: string;
          file_url: string;
          file_type: string;
          faces_detected: string[];
          uploader_name: string | null;
          uploader_email: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          file_url: string;
          file_type: string;
          faces_detected?: string[];
          uploader_name?: string | null;
          uploader_email?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          file_url?: string;
          file_type?: string;
          faces_detected?: string[];
          uploader_name?: string | null;
          uploader_email?: string | null;
          created_at?: string;
        };
      };
      faces: {
        Row: {
          id: string;
          face_id: string;
          vector: number[];
          media_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          face_id: string;
          vector: number[];
          media_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          face_id?: string;
          vector?: number[];
          media_id?: string;
          created_at?: string;
        };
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
          created_at?: string;
        };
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
          status?: string;
          payment_type?: string;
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
          status?: string;
          payment_type?: string;
          currency?: string;
          user_email?: string | null;
          created_at?: string;
        };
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
      };
      wallets: {
        Row: {
          id: string;
          user_id: string;
          currency: string;
          current_balance: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          currency: string;
          current_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          currency?: string;
          current_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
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
          note?: string | null;
          created_at?: string;
        };
      };
    };
  };
};