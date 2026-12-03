import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fedwastafid.app',
  appName: 'فيد واستفيد',
  webDir: 'dist',
  android: {
    // Old WebViews: keep https://localhost so storage and cookies behave like a web origin.
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      // Hidden as soon as the app renders; the in-app intro (src/features/intro) takes over.
      launchAutoHide: false,
      launchShowDuration: 3000,
      // Plain green, like the intro's first frame: no visible fade between them.
      launchFadeOutDuration: 0,
      backgroundColor: '#0CC13A',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#008069',
      overlaysWebView: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    Badge: {
      // Keep the number across restarts; the app clears it once everything is read.
      persist: true,
      autoClear: false,
    },
  },
};

export default config;
