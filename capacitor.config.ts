import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.osmanjimenez.lumaplexa',
  appName: 'PhotoLayra',
  webDir: 'dist/lumaplexa/browser',
  android: { allowMixedContent: false },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      style: 'DEFAULT',
      hidden: false
    }
  }
};

export default config;
