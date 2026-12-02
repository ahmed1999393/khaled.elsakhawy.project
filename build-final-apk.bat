@echo off
echo === AR Stream Player v1.4 - Building Final Signed Release APK ===
call npm install
if errorlevel 1 exit /b 1

call npm run build
if errorlevel 1 exit /b 1

if not exist "android" (
  call npx cap add android
)

if not exist "android\app\src\main\res\xml" mkdir "android\app\src\main\res\xml"
if not exist "android\app\src\main\java\com\arstream\player" mkdir "android\app\src\main\java\com\arstream\player"
if exist "android\app\src\main\res\mipmap-anydpi-v26" rmdir /s /q "android\app\src\main\res\mipmap-anydpi-v26"
xcopy /E /I /Y "android-config\res\*" "android\app\src\main\res\"
copy /Y "android-config\network_security_config.xml" "android\app\src\main\res\xml\network_security_config.xml"
copy /Y "android-config\AndroidManifest.xml" "android\app\src\main\AndroidManifest.xml"
copy /Y "android-config\MainActivity.java" "android\app\src\main\java\com\arstream\player\MainActivity.java"
copy /Y "android-config\release-signing.gradle" "android\app\release-signing.gradle"

findstr /C:"release-signing.gradle" "android\app\build.gradle" >nul
if errorlevel 1 (
  echo.>> "android\app\build.gradle"
  echo apply from: 'release-signing.gradle'>> "android\app\build.gradle"
)

call npx cap sync android
cd android
call gradlew.bat assembleRelease
copy /Y "app\build\outputs\apk\release\app-release.apk" "..\AR-Stream-Player-v1.4-Final-Signed.apk"
cd ..

echo.
echo SUCCESS: Final Signed APK ready at AR-Stream-Player-v1.4-Final-Signed.apk
pause
