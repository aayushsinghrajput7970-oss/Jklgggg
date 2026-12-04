interface CapacitorAppConfig {
  appId: string;
  appName: string;
  webDir: string;
  server?: {
    androidScheme?: 'https' | 'http';
    cleartext?: boolean;
  };
  plugins?: Record<string, unknown>;
}

const config: CapacitorAppConfig = {
  appId: 'com.aayushai.app',
  appName: 'AAYUSH AI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1000,
      backgroundColor: '#07060B',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#07060B',
    },
  },
};

export default config;
