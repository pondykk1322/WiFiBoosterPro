@echo off
setlocal
cd /d "%~dp0"
set "ADB="
if exist "%~dp0platform-tools\adb.exe" set "ADB=%~dp0platform-tools\adb.exe"
if not defined ADB if exist "%~dp0adb.exe" set "ADB=%~dp0adb.exe"
if not defined ADB if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if not defined ADB for /f "delims=" %%a in ('where adb 2^>nul') do set "ADB=%%a"
if not defined ADB goto noadb

echo.
echo  1. Install WiFiBoosterPro.apk on the phone first.
echo  2. Enable "USB debugging" and connect the phone with a USB cable.
echo  3. Tap "Allow" on the phone when asked.
echo.
pause
"%ADB%" devices
"%ADB%" shell pm grant com.wifibooster.pro android.permission.WRITE_SECURE_SETTINGS
if errorlevel 1 goto failed
echo.
echo  SUCCESS. Open WiFi Booster Pro again.
pause
exit /b 0

:noadb
echo  adb not found.
echo  Download "SDK Platform-Tools" from:
echo    https://developer.android.com/tools/releases/platform-tools
echo  Unzip it so that the "platform-tools" folder is next to this file, then run again.
pause
exit /b 1

:failed
echo.
echo  FAILED. Check the message above.
echo  - Only one phone should be connected.
echo  - Xiaomi/Redmi/POCO: also enable "USB debugging (Security settings)".
pause
exit /b 1
