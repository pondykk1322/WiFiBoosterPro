@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
rem Requires JDK 11-21 and Android SDK build-tools + platform. See README.
if not defined ANDROID_HOME set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "BT="
for /f "delims=" %%d in ('dir /b /ad /on "%ANDROID_HOME%\build-tools" 2^>nul') do set "BT=%ANDROID_HOME%\build-tools\%%d"
set "JAR="
for /f "delims=" %%d in ('dir /b /ad /on "%ANDROID_HOME%\platforms" 2^>nul') do set "JAR=%ANDROID_HOME%\platforms\%%d\android.jar"
if not defined BT (echo Android build-tools not found in %ANDROID_HOME% & exit /b 1)
if not defined JAR (echo Android platform not found in %ANDROID_HOME% & exit /b 1)
where javac >nul 2>&1 || (echo javac not found. Please install a JDK. & exit /b 1)

if exist build rmdir /s /q build
mkdir build\classes build\dex
if not exist dist mkdir dist
call "%BT%\aapt.exe" package -f -M android\AndroidManifest.xml -S android\res -A android\web -A common -I "%JAR%" -F build\base.apk || goto fail
javac -encoding UTF-8 -source 8 -target 8 -classpath "%JAR%" -d build\classes android\src\com\wifibooster\pro\*.java || goto fail
set "CLASSES="
for /r build\classes %%f in (*.class) do set CLASSES=!CLASSES! "%%f"
call "%BT%\d8.bat" --min-api 24 --lib "%JAR%" --output build\dex !CLASSES! || goto fail
pushd build\dex
"%BT%\aapt.exe" add ..\base.apk classes.dex >nul || (popd & goto fail)
popd
"%BT%\zipalign.exe" -f 4 build\base.apk build\aligned.apk || goto fail
call "%BT%\apksigner.bat" sign --ks android\release.keystore --ks-pass pass:wifibooster --out dist\WiFiBoosterPro.apk build\aligned.apk || goto fail
echo Built: %~dp0dist\WiFiBoosterPro.apk
exit /b 0
:fail
echo APK build FAILED
exit /b 1
