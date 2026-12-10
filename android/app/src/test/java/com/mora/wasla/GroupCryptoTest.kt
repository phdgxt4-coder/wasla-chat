package com.mora.wasla

import com.mora.wasla.crypto.WaslaCrypto
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Group keys are the one place where a mistake is silent: a member would just see "not readable on this
 * device". These check the wrap the server stores and the payload format the web client writes.
 */
class GroupCryptoTest {

    @Test
    fun aGroupKeyWrapsForOneMemberAndComesBackOut() {
        val (pubA, privA) = WaslaCrypto.generateIdentity()
        val (pubB, privB) = WaslaCrypto.generateIdentity()
        val raw = WaslaCrypto.newGroupKey()
        val wrap = WaslaCrypto.wrapGroupKeyForMember("alice", raw, WaslaCrypto.sharedKey(privA, pubB))
        assertEquals("alice", WaslaCrypto.sealerOf(wrap))
        val got = WaslaCrypto.unwrapGroupKey(wrap, WaslaCrypto.sharedKey(privB, pubA))
        assertArrayEquals(raw, got)
    }

    @Test
    fun someoneElseCannotOpenThatWrap() {
        val (pubA, privA) = WaslaCrypto.generateIdentity()
        val (pubB, privB) = WaslaCrypto.generateIdentity()
        val (pubC, privC) = WaslaCrypto.generateIdentity()
        val raw = WaslaCrypto.newGroupKey()
        val wrap = WaslaCrypto.wrapGroupKeyForMember("alice", raw, WaslaCrypto.sharedKey(privA, pubB))
        assertNull(
            runCatching { WaslaCrypto.unwrapGroupKey(wrap, WaslaCrypto.sharedKey(privC, pubA)) }.getOrNull()
        )
    }

    @Test
    fun aGroupMessageRoundTripsInTheWebFormat() {
        val raw = WaslaCrypto.newGroupKey()
        val key = WaslaCrypto.aesKey(raw)
        val box = WaslaCrypto.sealText(key, "{\"t\":\"أهلاً بالجروب\"}")
        val opened = WaslaCrypto.openText(key, box)
        assertEquals("أهلاً بالجروب", WaslaCrypto.field(opened, "t"))
    }

    @Test
    fun photoBytesRoundTripWithTheirOwnKey() {
        val raw = WaslaCrypto.newFileKey()
        val photo = ByteArray(2048) { (it % 251).toByte() }
        val sealed = WaslaCrypto.sealBytes(raw, photo)
        assertArrayEquals(photo, WaslaCrypto.openBytes(raw, sealed))
    }

    @Test
    fun theWrongFileKeyCannotOpenAPhoto() {
        val sealed = WaslaCrypto.sealBytes(WaslaCrypto.newFileKey(), ByteArray(64) { 7 })
        assertNull(runCatching { WaslaCrypto.openBytes(WaslaCrypto.newFileKey(), sealed) }.getOrNull())
    }

    @Test
    fun everyEpochHasItsOwnKey() {
        val first = WaslaCrypto.aesKey(WaslaCrypto.newGroupKey())
        val second = WaslaCrypto.aesKey(WaslaCrypto.newGroupKey())
        val box = WaslaCrypto.sealText(first, "{\"t\":\"قديمة\"}")
        assertNull(runCatching { WaslaCrypto.openText(second, box) }.getOrNull())
    }
}
