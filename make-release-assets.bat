@echo off
chcp 65001 >nul
rem สร้างไฟล์ WiFiBoosterPro-Setup.exe.sha256 สำหรับแนบกับ GitHub Release (ใช้ตรวจก่อนอัปเดตในตัวโปรแกรม)
if not exist "%~dp0dist\WiFiBoosterPro-Setup.exe" (echo ไม่พบ dist\WiFiBoosterPro-Setup.exe & pause & exit /b 1)
powershell -NoProfile -Command "$h=(Get-FileHash -Algorithm SHA256 '%~dp0dist\WiFiBoosterPro-Setup.exe').Hash.ToLower(); Set-Content -Encoding ascii '%~dp0dist\WiFiBoosterPro-Setup.exe.sha256' ($h+'  WiFiBoosterPro-Setup.exe'); $h"
echo แนบ 2 ไฟล์นี้ใน GitHub Release: WiFiBoosterPro-Setup.exe และ WiFiBoosterPro-Setup.exe.sha256
pause
