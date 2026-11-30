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
      // Hidden by the app as soon as it renders (src/lib/native/chrome.ts).
      launchAutoHide: false,
      launchShowDuration: 3000,
      backgroundColor: '#008069',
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
  },
};

export default config;
