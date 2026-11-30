import type { CapacitorConfig } from '@capacitor/cli';

// Native platforms (android/ios) are added in a later phase; this keeps the
// web build wired to Capacitor from day one.
const config: CapacitorConfig = {
  appId: 'com.fedwastafid.app',
  appName: 'فيد واستفيد',
  webDir: 'dist',
};

export default config;
