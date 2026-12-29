import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';
export type CardStatus = 'pending' | 'approved' | 'rejected';

export interface CarCard {
  id: string;
  user_id: string;
  spotter_name: string;
  brand: string;
  model: string;
  year: string | null;
  body_type: string | null;
  location: string | null;
  rarity: Rarity;
  fun_fact: string | null;
  image_url: string;
  likes_count: number;
  status: CardStatus;
  is_private?: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  spotter_name: string;
  role: 'user' | 'admin';
  banned: boolean;
  created_at: string;
}

export function isSuperAdmin(email?: string | null): boolean {
  return email?.toLowerCase() === 'elias@cardex.app';
}
