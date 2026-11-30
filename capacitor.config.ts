import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.blockspire.puzzle',
  appName: 'BLOCKSPIRE',
  webDir: 'dist',
  backgroundColor: '#0d1226',
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#0d1226',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0d1226',
    },
    SystemBars: {
      style: 'DARK',
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
