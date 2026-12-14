# Release Readiness Review — 2026-12-14

## Scope

Follow-up review of the main branch after PR #31. This is a repository/CI review, not a physical-device certification.

## Application identity

- App name: Vishwakarma Fabrication
- Expo version: 1.0.2
- Android application ID: `com.weldingworkshop.crm`
- Android version code: 4

## CI evidence

Main-branch Android Release Build #202 completed successfully after PR #31:
https://github.com/Rohitkarma62/Crm-core-v1/actions/runs/49213655500

The workflow passed dependency installation with `npm ci`, lint, automated tests, Expo Doctor, Expo dependency compatibility, Android native prebuild, release APK build, APK signature verification, SHA-256 generation, and artifact upload.

## Findings

### Resolved since the 2026-12-13 review

- **Dependency reproducibility:** `package-lock.json` is now committed and CI uses `npm ci`.

### Remaining release blockers

- **Production signing identity:** CI verifies APK signature validity, but no dedicated production keystore is confirmed as configured through protected secrets. Verify the APK certificate fingerprint against an independently stored expected fingerprint before distribution.
- **Physical-device validation:** device smoke testing has not been completed and remains deferred. Validate fresh install, upgrade, offline operation, restart, payment, invoice/PDF, and backup/restore flows on real Android hardware before public release.
- **Release archival:** no permanent GitHub Release has been published. Preserve the exact release APK, checksum, commit SHA, signing fingerprint, and test evidence before publishing.

## Release decision

**Status: NOT READY FOR PUBLIC PRODUCTION DISTRIBUTION.**

CI and dependency reproducibility gates are green. Production signing identity and physical-device validation remain open. Follow the [Android production signing runbook](ANDROID-PRODUCTION-SIGNING.md) before enabling a production signing workflow.
