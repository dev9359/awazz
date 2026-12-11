declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  /** Automated-test build only: use an in-memory fake instead of the online service. */
  readonly VITE_FAKE_BACKEND?: string;
}
