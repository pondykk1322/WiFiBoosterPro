@echo off
cd /d "%~dp0"
:menu
echo.
echo  ===== WiFi Booster Pro - Build =====
echo   1. Windows (.exe)
echo   2. Android (.apk)
echo   3. Both
echo   0. Exit
set "c="
set /p "c=Choose: "
if "%c%"=="1" call build-exe.bat
if "%c%"=="2" call build-apk.bat
if "%c%"=="3" (call build-exe.bat & call build-apk.bat)
if "%c%"=="0" exit /b
goto menu
