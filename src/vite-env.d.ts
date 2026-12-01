/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Public https base used in shared links when settings.public_url is empty. */
  readonly VITE_PUBLIC_URL?: string;
  /**
   * 'true' once Firebase is set up in the native projects (google-services.json and
   * GoogleService-Info.plist). Without it, registering for push crashes the Android app.
   */
  readonly VITE_NATIVE_PUSH?: string;
  /**
   * Cloudflare upload endpoint for ad photos and videos (R2), e.g.
   * https://rontab.com/api/media/upload. Empty: Supabase Storage.
   */
  readonly VITE_MEDIA_UPLOAD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
