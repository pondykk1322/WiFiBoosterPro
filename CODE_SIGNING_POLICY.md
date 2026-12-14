# Code signing policy

WiFi Booster Pro (Windows .exe) release binaries are built from the source in this
repository by GitHub Actions and, once approved, signed through the SignPath Foundation
free open-source program. Only binaries built from this repository are signed.

## Roles
- Author / committer / reviewer / approver: @pondykk1322
- Every signing request is approved manually by the approver. Accounts with signing
  rights use multi-factor authentication.

## Privacy
The program does not collect or send personal data to the author. Network requests the
program makes, and only when the matching feature is used:
- github.com: update check and update download (can be turned off in Settings)
- speed.cloudflare.com: speed test (user starts it)
- api.ipify.org / ipwho.is: public IP and country (VPN page)
- vpngate.net: VPN Gate server list (user opens that tab)
- api.macvendors.com: device vendor lookup, opt-in, sends only the first 3 bytes of a MAC address
VPN passwords are never stored.

## System changes
The program changes network settings (DNS, adapter options, optional firewall kill switch)
only when the user asks it to, offers backup/restore, and ships with an uninstaller.
