@echo off
setlocal
cd /d "%~dp0"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (echo csc.exe not found. .NET Framework 4.x is required. & exit /b 1)
if not exist dist\windows mkdir dist\windows
set "RES=/resource:windows\engine.ps1,engine.ps1 /resource:windows\web\index.html,index.html /resource:windows\web\app.js,app.js /resource:common\ui.css,ui.css /resource:common\ui.js,ui.js /resource:common\flags.js,flags.js /resource:common\i18n.js,i18n.js /resource:windows\web\lang-en.js,lang-en.js"
set "REF=/r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:windows\lib\Microsoft.Web.WebView2.Core.dll /r:windows\lib\Microsoft.Web.WebView2.WinForms.dll"
"%CSC%" /nologo /codepage:65001 /target:winexe /platform:x64 /out:dist\windows\WiFiBoosterPro.exe /win32icon:windows\app.ico /win32manifest:windows\app.manifest %RES% %REF% windows\Program.cs
if errorlevel 1 (echo EXE build FAILED & exit /b 1)
copy /y windows\lib\*.dll dist\windows >nul
copy /y windows\lib\windivert\* dist\windows >nul
if not exist dist\windows\flags mkdir dist\windows\flags
copy /y windows\flags\*.png dist\windows\flags >nul
copy /y windows\flags\LICENSE-flag-icons.txt dist\windows\flags >nul
if exist platform-tools\adb.exe (if not exist dist\windows\platform-tools mkdir dist\windows\platform-tools & copy /y platform-tools\* dist\windows\platform-tools >nul)
if exist dist\WiFiBoosterPro.apk copy /y dist\WiFiBoosterPro.apk dist\windows >nul
echo Built: %~dp0dist\windows\WiFiBoosterPro.exe
