module.exports = ({ config }) => {
  const googleMapsAndroidKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;

  if (!googleMapsAndroidKey) {
    throw new Error(
      'EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY is required to build the Android app.',
    );
  }

  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: {
          apiKey: googleMapsAndroidKey,
        },
      },
    },
  };
};
