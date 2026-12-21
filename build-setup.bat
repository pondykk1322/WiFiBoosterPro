@echo off
rem สร้างตัวติดตั้ง Setup.exe (ต้องรัน build-exe.bat ให้เสร็จก่อน)
cd /d "%~dp0"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist dist\windows\WiFiBoosterPro.exe (echo run build-exe.bat first & exit /b 1)
if exist dist\payload.zip del dist\payload.zip
powershell -NoProfile -Command "Compress-Archive -Path 'dist\windows\*' -DestinationPath 'dist\payload.zip' -Force"
"%CSC%" /nologo /codepage:65001 /target:winexe /platform:x64 /out:dist\WiFiBoosterPro-Setup.exe /win32icon:windows\app.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Web.Extensions.dll /resource:windows\license-th.txt,license.txt /resource:windows\license-en.txt,license-en.txt windows\Setup.cs
echo Built: dist\WiFiBoosterPro-Setup.exe (ไม่ได้ฝังไฟล์หลักไว้ในตัวเอง - ตัวติดตั้งจะโหลด dist\payload.zip จาก Release บน GitHub ตอนติดตั้ง ต้องอัปโหลด payload.zip แนบไปกับ Release ด้วย)
echo Portable: สร้างไฟล์ portable.txt ไว้ข้าง WiFiBoosterPro.exe แล้วโปรแกรมจะเก็บข้อมูลในโฟลเดอร์ Data
