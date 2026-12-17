const fs = require('node:fs/promises');
const path = require('node:path');
const {
  AndroidConfig, withAndroidManifest, withAppBuildGradle, withGradleProperties, withMainApplication,
} = require('expo/config-plugins');

const releaseGradleProperties = [
  'android.enableMinifyInReleaseBuilds',
  'android.enableShrinkResourcesInReleaseBuilds',
  'android.r8.optimizedResourceShrinking',
];

module.exports = function withRatiosAndroid(config) {
  config = withGradleProperties(config, (mod) => {
    for (const name of releaseGradleProperties) {
      AndroidConfig.BuildProperties.updateAndroidBuildProperty(mod.modResults, name, 'true');
    }
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = mod.modResults.contents.replace(
      'getDefaultProguardFile("proguard-android.txt")',
      'getDefaultProguardFile("proguard-android-optimize.txt")',
    );
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:largeHeap'] = 'true';
    return mod;
  });

  return withMainApplication(config, async (mod) => {
    const registration = 'add(RatiosMediaPackage())';
    if (!mod.modResults.contents.includes(registration)) {
      const anchor = 'PackageList(this).packages.apply {';
      if (!mod.modResults.contents.includes(anchor)) {
        throw new Error('Unable to register RatiosMediaPackage in MainApplication.');
      }
      mod.modResults.contents = mod.modResults.contents.replace(
        anchor, `${anchor}\n          ${registration}`,
      );
    }
    if (!mod.modRequest.introspect) {
      const packageName = mod.modResults.contents.match(/^package ([\w.]+)/m)?.[1];
      if (!packageName) {
        throw new Error('Unable to find the Android application package.');
      }
      const kotlinSource = await fs.readFile(path.join(__dirname, 'native', 'RatiosMediaPackage.kt'), 'utf8');
      await fs.writeFile(
        path.join(path.dirname(mod.modResults.path), 'RatiosMediaPackage.kt'),
        kotlinSource.replace(/^package [\w.]+/m, `package ${packageName}`),
      );
    }
    return mod;
  });
};
