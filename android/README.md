# Android APK

This wrapper opens the complete offline H5 game from the `src/index.html` file in Android WebView. The HTML is copied into the APK at build time, so `src/parts/` is not included.

## Build a debug APK

On this workstation, run `powershell -ExecutionPolicy Bypass -File android/build-apk.ps1`. The output is `dist/maopi-house-debug.apk`.

The build uses JDK 17, Gradle 8.9, and Android SDK platform 35 from `E:\android-build-tools`. You can set `JAVA_HOME` and `ANDROID_HOME` to another compatible local Android toolchain before running the script.

The generated APK uses a debug signing key. It is for local installation and testing. A production release needs a private release key and store-specific signing configuration.
