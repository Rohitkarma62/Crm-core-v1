# Production Readiness Gate

This checklist is the release gate for Vishwakarma Fabrication / Welding Workshop CRM. A successful CI APK build alone does not mean the app is production-ready.

## Release blockers

- [x] Commit `package-lock.json` and use `npm ci` in CI.
- [x] Keep Expo Doctor and Expo dependency compatibility checks green.
- [x] Add automated coverage for payment calculations, backup/restore, database integrity, and migrations.
- [ ] Establish a dedicated production signing certificate using the secure process in [Android production signing runbook](ANDROID-PRODUCTION-SIGNING.md).
- [ ] Record and independently verify the expected production certificate SHA-256 fingerprint.
- [ ] Confirm application ID, version name/code, app label, icon, and release notes for the release candidate.
- [ ] Install the release APK on physical Android hardware and test fresh install, upgrade install, offline operation, app restart, invoice/PDF export, backup/restore, and payment flows.
- [ ] Archive the exact release artifact and record its APK SHA-256 checksum and signing fingerprint.
- [ ] Publish only after signing identity and device validation are confirmed.

## Release evidence

For each release, record:

- Commit SHA:
- CI run URL and result:
- APK artifact URL:
- APK SHA-256:
- Signing certificate SHA-256 fingerprint (never record passwords or private key):
- Devices / Android versions tested:
- Tester and test date:
- Known limitations:

## Current baseline (2026-12-14)

- App version: `1.0.2`; Android version code: `4`; application ID: `com.weldingworkshop.crm`.
- Main-branch Android build #202 passed after PR #31: https://github.com/Rohitkarma62/Crm-core-v1/actions/runs/49213655500
- The workflow runs `npm ci`, lint, automated tests, Expo Doctor, Expo dependency compatibility, Android prebuild, release APK build, APK signature verification, SHA-256 generation, and artifact upload.
- Dependency installation is now reproducible through the committed npm lockfile and `npm ci`.
- The workflow currently verifies that the APK is signed, but does not configure a dedicated production keystore from protected secrets. A successful `apksigner verify` proves signature validity, not that the APK uses the intended production certificate.
- No GitHub Release is published. CI artifacts are temporary and expire according to Actions artifact retention policy.
- Physical-device smoke testing has not been completed and is intentionally deferred. Do not describe the app as production-ready until real-device validation is complete.

## Safety rules

- Never commit keystores, passwords, access tokens, customer data, production backups, or private screenshots.
- Do not put signing passwords or private key material in logs, artifacts, PR descriptions, or source control.
- Do not overwrite a published release artifact; keep traceable evidence for each release.
- Do not mark a release ready based only on a green build.
