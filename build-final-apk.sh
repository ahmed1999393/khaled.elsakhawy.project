#!/usr/bin/env bash
set -e

echo "=== AR Stream Player v1.4 - Building Final Signed Release APK ==="
npm install
npm run build

if [ ! -d "android" ]; then
  npx cap add android
fi

mkdir -p android/app/src/main/res/xml
mkdir -p android/app/src/main/java/com/arstream/player
rm -rf android/app/src/main/res/mipmap-anydpi-v26
cp -r android-config/res/* android/app/src/main/res/
cp android-config/network_security_config.xml android/app/src/main/res/xml/network_security_config.xml
cp android-config/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
cp android-config/MainActivity.java android/app/src/main/java/com/arstream/player/MainActivity.java
cp android-config/release-signing.gradle android/app/release-signing.gradle

if ! grep -q "release-signing.gradle" android/app/build.gradle; then
  echo "" >> android/app/build.gradle
  echo "apply from: 'release-signing.gradle'" >> android/app/build.gradle
fi

npx cap sync android
cd android
chmod +x gradlew
./gradlew assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../AR-Stream-Player-v1.4-Final-Signed.apk
cd ..

echo "SUCCESS: Final Signed APK ready at AR-Stream-Player-v1.4-Final-Signed.apk"
