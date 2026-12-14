# Android Production Signing Runbook

## Purpose

Use a dedicated Android release keystore so every public release is signed with a stable, verifiable certificate. Production signing is configured only for trusted pushes to `main` and manual workflow runs; pull-request builds do not receive signing secrets.

**Do not distribute an APK as a production release until its signer fingerprint is verified and device validation is complete.**

## Key custody

1. The signing key owner must retain the original keystore and at least two encrypted backups in separate secure locations.
2. Never commit the keystore, passwords, or base64-encoded keystore to Git.
3. Record the certificate SHA-256 fingerprint separately. It is public certificate metadata, not a secret.
4. Never send secret values in chat, print them in workflow logs, or include them in artifacts. Base64 is encoding, not encryption.

## Required GitHub Actions repository secrets

- `ANDROID_KEYSTORE_BASE64`: base64 encoding of the JKS keystore.
- `ANDROID_KEY_ALIAS`: key alias.
- `ANDROID_KEYSTORE_PASSWORD`: keystore password.
- `ANDROID_KEY_PASSWORD`: private-key password.
- `ANDROID_CERT_SHA256_FINGERPRINT`: expected certificate SHA-256 fingerprint, copied from `keytool -list -v` (colons may be included).

For this key, the alias is `welding-workshop`. The expected SHA-256 fingerprint shown by the local keytool verification is:

`E1:96:DD:C5:D9:77:2B:11:A1:7F:12:71:11:AF:EC:59:69:72:99:B8:D9:FF:CF:A9:53:0F:6F:FC:EB:06:43:56`

Add secrets under **Settings → Secrets and variables → Actions → Repository secrets**. Restrict who can change repository secrets and the release workflow. A protected GitHub Environment with required reviewers is preferable for public releases.

## CI behavior

- Pull-request builds do not receive production signing secrets and continue to build with the generated CI/debug signing configuration.
- Pushes to `main` and manual workflow runs fail closed if any of the five production signing secrets are missing.
- The workflow decodes the keystore only on the runner, applies restrictive file permissions, and injects signing configuration after Expo prebuild.
- The workflow verifies the APK with `apksigner` and compares the APK signer SHA-256 fingerprint with `ANDROID_CERT_SHA256_FINGERPRINT`.
- A fingerprint mismatch fails the build. APK SHA-256 is generated and the APK plus checksum are uploaded as an Actions artifact.
- Production signing secrets must never be exposed to untrusted pull-request code.

## Release gates

Production signing does not replace physical-device validation. Device testing remains intentionally pending. Do not describe the app as ready for public production distribution until signing, device validation, and release evidence are complete.
