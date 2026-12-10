// lib/supabase-client.ts
// انسخ هذا الملف إلى: lib/supabase-client.ts في مستودع GitHub

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Client-side (للاستخدام في المتصفح)
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Server-side admin (لـ API routes و server components)
export const supabaseAdmin = createClient(
  supabaseUrl,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
)
