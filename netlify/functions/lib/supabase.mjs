// Auth headers for Supabase's REST and Storage APIs.
// Legacy service_role keys are JWTs (three dot-separated parts) and go in both headers.
// New-style secret keys (sb_secret_...) are NOT JWTs: they must go in `apikey` only,
// because the Storage API rejects a non-JWT in the Authorization header.
export function supabaseHeaders(key, extra = {}) {
  const h = { apikey: key, 'content-type': 'application/json', ...extra };
  if (String(key || '').split('.').length === 3) h.authorization = `Bearer ${key}`;
  return h;
}
