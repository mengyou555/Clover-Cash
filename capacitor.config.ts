import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Reverse-domain ID, permanent once published on Google Play.
  appId: 'com.clovercash.app',
  appName: 'Clover Cash',
  webDir: 'dist',
  backgroundColor: '#121212',
  plugins: {
    LocalNotifications: {
      // res/drawable/ic_stat_me2.xml: the HandCoins mark, tinted with the brand mint.
      smallIcon: 'ic_stat_me2',
      iconColor: '#86d9a9',
    },
  },
  // webContentsDebuggingEnabled is left at Capacitor's default: on in debug builds (so the WebView
  // can be inspected), off in release builds.
};

export default config;
