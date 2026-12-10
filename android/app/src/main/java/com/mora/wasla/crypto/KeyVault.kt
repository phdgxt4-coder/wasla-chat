package com.mora.wasla.crypto

import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * At-rest protection for the identity key, the Android equivalent of the website keeping the
 * unlocked private key in IndexedDB: the bytes sit encrypted under a key that never leaves the
 * hardware-backed keystore, so a copy of the app's files is useless on another device.
 */
object KeyVault {
    private const val ALIAS = "wasla_identity_at_rest"

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry
        if (existing != null) return existing.secretKey
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    fun put(prefs: SharedPreferences, name: String, data: ByteArray) {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key())
        val out = c.iv + c.doFinal(data)
        prefs.edit().putString(name, Base64.encodeToString(out, Base64.NO_WRAP)).apply()
    }

    /** Null when there is nothing stored, or the keystore key is gone (reinstall, restore). */
    fun get(prefs: SharedPreferences, name: String): ByteArray? {
        val raw = prefs.getString(name, null) ?: return null
        return try {
            val all = Base64.decode(raw, Base64.NO_WRAP)
            val iv = all.copyOfRange(0, 12)
            val ct = all.copyOfRange(12, all.size)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, key(), javax.crypto.spec.GCMParameterSpec(128, iv))
            c.doFinal(ct)
        } catch (e: Exception) {
            null
        }
    }

    fun clear(prefs: SharedPreferences, name: String) {
        prefs.edit().remove(name).apply()
    }
}
