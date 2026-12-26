import { noStoreJson } from "./http.ts";

export async function getPublicConfig(): Promise<Response> {
  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
  return noStoreJson({
    configured: Boolean(supabaseUrl && supabasePublishableKey),
    supabaseUrl,
    supabasePublishableKey,
    apple: process.env.AUTH_APPLE_ENABLED === "true",
    google: process.env.AUTH_GOOGLE_ENABLED === "true",
    passkey: process.env.AUTH_PASSKEY_ENABLED === "true",
  });
}
