# Wasla Android (native, Kotlin + Compose)

A real native app, not a WebView wrapper. Same account, same messages, same end-to-end encryption as the website.

## Status

- [x] Crypto conformance harness (proves the Kotlin crypto and the web client read each other's output)
- [ ] Milestone 1: sign in, chat list, chat with send/receive, push notifications
- [ ] Groups, media, calls, feed, stories, reels, settings

## Crypto conformance harness

The whole app depends on one thing: the bytes Kotlin produces must be the same bytes WebCrypto produces. If they drift, every message becomes unreadable in both directions. So this runs before any UI.

```
KOTLINC=/path/to/kotlinc JAVA_HOME=/path/to/jdk17 REPO=/path/to/wasla-chat ./tools/run-harness.sh
```

What it proves, in both directions:

| Direction | Check |
|---|---|
| browser -> app | key blob `{v,it,salt,iv,ct}` unwraps (PBKDF2-SHA256 600000 iterations, AES-GCM-256, PKCS#8 EC key) |
| browser -> app | the ECDH shared secret is byte-identical (raw X coordinate, no KDF) |
| browser -> app | a sealed DM (`base64(iv||ct)` of a JSON payload) opens |
| browser -> app | an encrypted blob opens with the raw key sent inside the sealed JSON |
| browser -> app | a group key wrap `{by, c}` unwraps |
| app -> browser | the app's key blob unwraps with the app's password |
| app -> browser | the app's sealed DM opens |
| app -> browser | the app's group key wrap unwraps |
| app -> browser | the app's encrypted blob opens |
| app -> browser | the app's ECDH secret matches the browser's for the same pair |
| app -> shipped web code | `public/keywrap.js` from the repo itself unwraps the app's key blob |

Passwords used in the vectors contain non-ASCII characters on purpose: the JCE encodes `PBEKeySpec` chars as UTF-8, which is what WebCrypto does, but this must be proved rather than assumed.

Measured on a desktop JVM: PBKDF2 600000 + unwrap takes about 0.8 s. Expect 1.5 to 3 s on a phone, once at login.

## Layout

- `app/src/main/java/com/mora/wasla/crypto/WaslaCrypto.kt` the crypto module, plain JVM APIs only (no Android imports) so it can be tested off-device.
- `crypto-harness/` the JVM harness that runs the checks.
- `tools/crypto-vectors.mjs` vector generator and verifier (Node WebCrypto).
- `tools/check-repo-keywrap.mjs` loads the shipped `public/keywrap.js` and checks it against the app's output.
- `tools/run-harness.sh` everything in order.

## Interop rules (do not break these)

- Identity key: ECDH P-256, public key as JWK `{kty,crv,x,y}`, private key as PKCS#8.
- Private key wrapping: AES-GCM-256 under `PBKDF2-SHA256(password, 16B salt, 600000)`; old blobs without `it` mean 310000.
- Chat key: the raw ECDH shared secret, 32 bytes, used directly as the AES key. No HKDF, no salt.
- Sealed box: `base64(iv[12] || ciphertext || tag)`.
- Blobs: same framing, random 32B key, key travels inside the sealed JSON as `{k}`.
- Group key: random 32B per epoch, wrapped per member as `base64({"by":"<sealer>","c":"<sealed box>"})`.
- Everything is JSON text; the server never sees plaintext for human chats.

## Build

Requirements, all free: JDK 17 (Temurin), the Android SDK with platform 35 and build-tools 35.0.0, and Gradle 8.9 or newer. AGP 8.7.3 refuses to run on JDK 11, so the JDK 17 part is not optional.

```
cd android
echo 'sdk.dir=/path/to/android-sdk' > local.properties
./gradlew assembleRelease      # or assembleDebug, or testDebugUnitTest
```

`local.properties` and the build directory are gitignored; nothing here writes to the repo.

Memory: a 2 GB machine is enough but the defaults are not. `gradle.properties` is set to
`-Xmx1200m -XX:MaxMetaspaceSize=512m` with one worker and in-process Kotlin compilation; at
`-Xmx1000m/-XX:MaxMetaspaceSize=256m` the Kotlin compile dies with `OutOfMemoryError: Metaspace`.

### Push (FCM) and `google-services.json`

The Firebase client config is **supplied out of band at build time and never committed**. It is a
client config (project id, app id, API key), not a server credential, but it still stays out of git
per the owner's no-keys-in-the-repo rule, so `app/google-services.json` is in `.gitignore`.

- Put the file at `android/app/google-services.json` before a build that should have push.
- Without it the app still builds and runs; it just never gets a device token and so never receives
a push. `PushRegistrar` treats a missing Firebase app as "no push" instead of crashing.
- The file covers package `com.mora.wasla` only, so the push-enabled build is the **release**
variant. The debug variant is `com.mora.wasla.dev`, which the google-services plugin rejects, so do
not run `assembleDebug` while the file is in place.
- In CI the file comes from the repo secret (`android.yml`), which is how the lead's pipeline builds.

No Firebase server credential ever goes near this app: the server side (service account, FCM send)
is the lead's, and the app only ever holds a device token that it POSTs to `/api/push/register`.

### Signing

Debug builds are signed with the auto-generated debug key. A release build is signed with
`keystore.properties` or the `WASLA_*` env vars when they are supplied; otherwise it falls back to
the debug key so a test build is still installable. An APK signed with a different key than the one
installed cannot install over it (Android rejects the update), so the shipping build has to be
signed with the same key as the app already on the phone.
