# Release Readiness Review — 2026-12-13

## Scope

Review of the GitHub main branch after PR #29, including Expo configuration, CI workflow, dependency reproducibility, APK verification controls, and release evidence. This is a repository/CI review, not a physical-device certification.

## Application identity

- App name: Vishwakarma Fabrication
- Expo version: 1.0.2
- Android application ID: `com.weldingworkshop.crm`
- Android version code: 4
- Orientation: portrait
- New architecture: disabled

## CI gate

The current workflow includes ESLint, Node automated tests, Expo Doctor, Expo dependency compatibility, Android native prebuild, Gradle release APK build, APK signature verification with `apksigner`, SHA-256 checksum generation, and upload of the APK plus checksum as a GitHub Actions artifact.

The post-PR #29 main-branch run is https://github.com/Rohitkarma62/Crm-core-v1/actions/runs/49089507784 . At review time, lint, tests, Expo Doctor, dependency compatibility, and native prebuild had passed. The Android release build was still running, so no APK artifact or checksum was yet confirmed. Update this report after the run completes.

## Findings

### Release blockers

- **No dependency lockfile:** the repository tree has no `package-lock.json`, while CI uses `npm install`. Dependency resolution is not fully reproducible. Commit a reviewed lockfile and use `npm ci`.
- **Production signing not established:** the workflow verifies that the generated APK is signed, but does not inject or select a dedicated production keystore from protected secrets. Signature validity alone does not establish production signing identity. Confirm the certificate fingerprint against an independently stored expected fingerprint before distribution.
- **No device validation:** no physical-device test evidence is recorded. A successful build does not prove fresh install, upgrade, offline database, backup/restore, payment, or invoice/PDF behavior.
- **No published release:** there are no GitHub Releases. CI artifacts are build outputs, not a permanent release channel.

### Confirmed strengths

- App identity and version fields are explicitly configured.
- CI runs static validation, automated tests, Expo compatibility checks, native prebuild, APK signature verification, and checksum generation.
- Existing tests cover validation, payment calculations, backup restore behavior, database integrity triggers, and database migrations.
- Production readiness checklist now distinguishes CI success from signing and device validation.

## Release decision

**Status: NOT READY FOR PUBLIC PRODUCTION DISTRIBUTION.**

The codebase can continue through controlled QA. Before public distribution, add a lockfile, establish and verify the production signing certificate, complete physical-device smoke tests, and archive a release candidate with its checksum and test evidence.

## Evidence to append after build completion

- CI result:
- APK artifact:
- APK file size:
- SHA-256:
- Signing certificate SHA-256 fingerprint:
- Android device / OS tested:
- Test date and tester:
