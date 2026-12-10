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

Not wired yet. Plan: Gradle app module, minSdk 26 (PBKDF2WithHmacSHA256 and java.util.Base64), GitHub Actions builds the signed APK on the public repo and the artifact is published at `/app/wasla.apk` as today.
