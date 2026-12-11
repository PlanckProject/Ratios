# Ratios project instructions

## Native builds

- For Android, assemble a release APK with `:app:assembleRelease` from `android/` using the Gradle wrapper (`gradlew.bat` on Windows or `./gradlew` on macOS and Linux). Copy the resulting APK from `android/app/build/outputs/apk/release/` to `exports/android/`.
- For iOS, use Xcode on macOS to archive the release build and export a signed IPA to `exports/ios/`. If macOS, Xcode, or signing credentials are unavailable, report what blocked the build.
- Name Android exports `Ratios.<version>.apk` and iOS exports `Ratios.<version>.ipa`. Use the `version` field from the root `package.json` exactly as written.
- Create the platform's export directory as needed. Verify the build completed and report the path to the exported artifact.

## Releases

- For each major or minor release, bump the `version` in the root `package.json` before building release artifacts and publishing the release.
