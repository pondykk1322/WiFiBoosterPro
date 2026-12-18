# WiFi Booster Pro

**EN:** Free, open-source Windows + Android tool to diagnose and speed up Wi-Fi/LAN: live game ping tracking, per-program bandwidth control (WinDivert), bufferbloat test, DNS/VPN tools, Wi-Fi driver tuning, network device list. Thai and English UI.
**TH:** โปรแกรมฟรี โอเพนซอร์ส สำหรับ Windows และ Android ช่วยวินิจฉัยและเร่งเน็ต Wi-Fi/LAN ติดตามปิงเกมสด จำกัดความเร็วรายโปรแกรม ทดสอบ Bufferbloat เครื่องมือ DNS/VPN ปรับไดรเวอร์การ์ด และดูอุปกรณ์ในเครือข่าย มีภาษาไทยและอังกฤษ

[Download latest / ดาวน์โหลดล่าสุด](../../releases/latest) · [Code signing policy](CODE_SIGNING_POLICY.md) · MIT License

## Features / ฟีเจอร์
| | EN | TH |
|---|---|---|
| 🎮 | Live game ping chart, spike alerts with cause analysis | ติดตามปิงเกมสด เตือนเมื่อพุ่งพร้อมวิเคราะห์สาเหตุ |
| 📊 | Per-program traffic: speed limits, priority, quota, End task | คุมเน็ตรายโปรแกรม จำกัดความเร็ว ลำดับ โควตา ปิดโปรแกรม |
| 🔎 | One-click diagnosis with "Fix now" buttons | วินิจฉัยครบ พร้อมปุ่มแก้ไขตอนนี้ |
| 🧪 | Bufferbloat test (download + upload) | ทดสอบ Bufferbloat ทั้งดาวน์โหลด/อัปโหลด |
| 📶 | Wi-Fi & LAN adapter tuning with recommended values | ปรับการ์ด Wi-Fi/LAN ตามค่าแนะนำ |
| 🖥️ | Device list with type/vendor, your PC highlighted | รายชื่ออุปกรณ์ในเครือข่าย บอกประเภท/ผู้ผลิต |
| 🔒 | OpenVPN client with VPN Gate list, kill switch | VPN (OpenVPN) พร้อมรายชื่อ VPN Gate และ kill switch |
| 📱 | Android: DNS boost, per-app blocking, signal meter, diagnosis | Android: เร่ง DNS บล็อกแอป วัดสัญญาณ วินิจฉัย |

## Install / การติดตั้ง
1. Download `WiFiBoosterPro-Setup.exe` from [Releases](../../releases/latest) (or `WiFiBoosterPro-Portable.zip`). Android: `WiFiBoosterPro.apk`.
2. Check the file: `certutil -hashfile WiFiBoosterPro-Setup.exe SHA256` must match `WiFiBoosterPro-Setup.exe.sha256`.
3. Run Setup. **Windows may show a blue "Windows protected your PC" (SmartScreen) screen** because the app is new and not yet code-signed. Click **More info → Run anyway**.

ดาวน์โหลดไฟล์จากหน้า Releases ตรวจ SHA256 ให้ตรงกับไฟล์ `.sha256` แล้วเปิดตัวติดตั้ง ถ้า Windows ขึ้นหน้าจอสีน้ำเงิน "Windows protected your PC" เพราะโปรแกรมใหม่และยังไม่ได้ลงนามดิจิทัล ให้กด **ข้อมูลเพิ่มเติม (More info) → เรียกใช้อยู่ดี (Run anyway)**

## Privacy & safety / ความเป็นส่วนตัว
- No accounts, no telemetry, no ads. The only network calls are the speed/ping tests you start, VPN Gate list, and the update check against this repository's releases.
- Admin rights are needed for traffic control (WinDivert driver), adapter tuning and DNS changes. Everything is reversible from the app.
- ไม่มีบัญชี ไม่เก็บข้อมูล ไม่มีโฆษณา ใช้สิทธิ์ผู้ดูแลเฉพาะตอนคุมเน็ต/ปรับการ์ด/เปลี่ยน DNS และย้อนกลับได้ในแอป

## Build
See `BUILD.bat`, `build-exe.bat`, `build-apk.bat`. CI builds are in `.github/workflows`.

Contributions and issues welcome / ยินดีรับ Issue และ Pull Request
