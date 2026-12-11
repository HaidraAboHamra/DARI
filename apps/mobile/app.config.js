// Extends app.json. Test builds (EXPO_PUBLIC_SERVER_SWITCH=1) may talk to a plain-HTTP
// server on a LAN or staging box; store builds stay HTTPS-only.
// Release builds pass DARI_APP_VERSION / DARI_VERSION_CODE (see .github/workflows/release-mobile.yml).
module.exports = ({ config }) => {
  const testBuild = process.env.EXPO_PUBLIC_SERVER_SWITCH === '1';
  const versionCode = Number(process.env.DARI_VERSION_CODE) || undefined;
  return {
    ...config,
    version: process.env.DARI_APP_VERSION || config.version,
    android: { ...config.android, ...(versionCode && { versionCode }) },
    ios: { ...config.ios, ...(versionCode && { buildNumber: String(versionCode) }) },
    plugins: [...config.plugins, ['expo-build-properties', { android: { usesCleartextTraffic: testBuild } }]],
  };
};
