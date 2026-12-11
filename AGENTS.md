# Ratios project instructions

## Native builds

- For Android, assemble a release APK with `:app:assembleRelease` from `android/` using the Gradle wrapper (`gradlew.bat` on Windows or `./gradlew` on macOS and Linux). Copy the resulting APK from `android/app/build/outputs/apk/release/` to `exports/android/`.
- Name the exported APK `<name>.<version>.apk`, using the `name` and `version` fields from the root `package.json` exactly as written.
- For iOS, use Xcode on macOS to archive the release build and export a signed IPA to `exports/ios/`. If macOS, Xcode, or signing credentials are unavailable, report what blocked the build.
- Create the platform's export directory as needed. Verify the build completed and report the path to the exported artifact.
