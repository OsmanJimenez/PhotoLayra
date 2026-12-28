import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.osmanjimenez.lumaplexa',
  appName: 'PhotoLayra',
  webDir: 'dist/lumaplexa/browser',
  // Do not log native bridge payloads (image bytes, selected filenames, cache URIs), even in debug betas.
  loggingBehavior: 'none',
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
