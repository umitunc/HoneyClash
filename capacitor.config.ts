import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.truncgil.honeyclash',
  appName: 'HoneyClash',
  webDir: 'dist-app',
  backgroundColor: '#4ab7ff',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'never',
    allowsLinkPreview: false,
  },
  android: {
    backgroundColor: '#4ab7ff',
  },
};

export default config;
