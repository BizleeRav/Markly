/**
 * Markly Application Configuration
 * Supabase credentials are pre-configured so all Laptop & Android devices sync automatically.
 */
window.MARKLY_CONFIG = {
  appName: 'Markly',
  appVersion: '1.1.1',
  androidVersionCode: 3,
  // GitHub repository for automatic Windows & Android updates (owner/repo)
  githubRepo: 'BizleeRav/Markly',
  // OAuth redirect targets
  desktopOAuthRedirect: 'http://127.0.0.1:43821/auth/callback',
  androidOAuthRedirect: 'markly://auth-callback',
  // Pre-filled Supabase credentials (zero setup for users)
  supabaseUrl: 'https://eepvqmwgadfsdoamxaod.supabase.co',
  supabaseAnonKey: 'sb_publishable_so4CQl2Yi7ysu6LVcJ19-A_wLPQcJUd'
};
