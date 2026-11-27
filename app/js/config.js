/**
 * Markly Application Configuration
 * Fill in your Supabase project credentials & GitHub repo once ready,
 * or configure Supabase directly inside Settings.
 */
window.MARKLY_CONFIG = {
  appName: 'Markly',
  appVersion: '1.1.0',
  androidVersionCode: 2,
  // GitHub repository for automatic Windows & Android updates (owner/repo)
  githubRepo: 'BizleeRav/Markly',
  // OAuth redirect targets for 1-click Google Sign-In
  desktopOAuthRedirect: 'http://127.0.0.1:43821/auth/callback',
  androidOAuthRedirect: 'markly://auth-callback',
  // Pre-filled Supabase credentials (bake in once so every device connects automatically)
  supabaseUrl: '',
  supabaseAnonKey: ''
};
