# Android Production Signing Runbook

## Purpose

Use a dedicated Android release keystore so every public release is signed with a stable, verifiable certificate. The current CI workflow verifies APK signature validity but does not yet establish a production signing identity.

**Do not distribute the current CI APK as a production release until its signing certificate is intentionally selected and verified.**

## Before changing CI

1. Decide who owns the signing key and who is allowed to use it.
2. Check whether a production keystore already exists. If it does, do not create a replacement casually; losing the original key can prevent seamless updates to the installed app.
3. If no key exists, create one on a trusted, access-controlled machine. Use a unique alias and strong passwords. Keep at least two encrypted backups in separate secure locations.
4. Never commit the keystore, passwords, or base64-encoded keystore to Git.
5. Record the certificate SHA-256 fingerprint in a separate trusted record. The fingerprint is public certificate metadata, not a secret.

## Suggested GitHub Actions secrets

After the key owner has approved the signing process, configure these repository Actions secrets:

- `ANDROID_KEYSTORE_BASE64`: base64 encoding of the keystore file.
- `ANDROID_KEY_ALIAS`: key alias.
- `ANDROID_KEYSTORE_PASSWORD`: keystore password.
- `ANDROID_KEY_PASSWORD`: private-key password.

Use GitHub's repository/environment secret controls and restrict who can change the release workflow. Prefer a protected GitHub Environment for production releases, with required reviewers where available.

**Never send secret values in chat, commit them, print them in workflow logs, or include them in artifacts.** The base64 value is still a private key container, not encryption.

## CI implementation requirements

Implement signing only after the key owner confirms the keystore and secret names. The workflow should:

1. Run only in a trusted release context for production signing.
2. Decode the keystore into a temporary runner location with restrictive file permissions.
3. Supply signing values through Gradle properties or environment variables without echoing them.
4. Fail closed when any required production signing secret is absent. Do not silently fall back to a debug key for a production release.
5. Remove temporary keystore material even when the job fails.
6. Build the release APK, then use Android `apksigner verify --verbose --print-certs`.
7. Compare the reported signer certificate SHA-256 fingerprint against the independently recorded expected fingerprint. Fail on mismatch.
8. Generate the APK SHA-256 checksum and archive the APK, checksum, CI run URL, commit SHA, and non-secret signing evidence.

Keep pull-request validation separate from production signing. Untrusted pull-request code must never receive production signing secrets.

## Verification and key custody

- Verify the certificate fingerprint from the produced APK, not merely from Gradle configuration.
- Verify that the fingerprint matches the trusted record before every public release.
- Keep the original keystore and recovery information backed up securely.
- Document key owner, creation date, alias, backup locations, and access policy without recording passwords.
- Treat key rotation as a planned migration requiring a separate compatibility and distribution plan.

## Current state

As of 2026-12-14, the repository has no confirmed production signing keystore configured in CI. The main Android build #202 succeeded and verified that its APK is signed, but this does not prove the APK uses a dedicated production certificate.

Physical-device testing is also pending by plan. These are separate release gates.
