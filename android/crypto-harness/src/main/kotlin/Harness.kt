import com.mora.wasla.crypto.WaslaCrypto as C
import java.io.File

/**
 * Crypto conformance harness: proves the Kotlin crypto reads what the web client writes and vice versa.
 *
 * Reads node-vectors.txt (produced by tools/crypto-vectors.mjs gen with Node's WebCrypto),
 * writes kotlin-out.txt for tools/crypto-vectors.mjs verify.
 */
fun main(args: Array<String>) {
    val inFile = File(args.getOrElse(0) { "node-vectors.txt" })
    val outFile = File(args.getOrElse(1) { "kotlin-out.txt" })

    val v = HashMap<String, String>()
    for (line in inFile.readLines()) {
        if (line.isBlank() || line.startsWith("#")) continue
        val i = line.indexOf('\t')
        if (i > 0) v[line.substring(0, i)] = line.substring(i + 1)
    }

    val out = LinkedHashMap<String, String>()
    val checks = ArrayList<Triple<String, Boolean, String>>()

    fun check(name: String, ok: Boolean, detail: String = "") {
        checks.add(Triple(name, ok, detail))
        println((if (ok) "PASS " else "FAIL ") + name + (if (detail.isNotEmpty()) "  ($detail)" else ""))
    }

    val password = v.getValue("password")
    val aliceWrapped = v.getValue("alice_wrapped")
    val bobPubJwk = v.getValue("bob_pub_jwk")

    // 1. Unwrap a blob the browser wrote, with a non-ASCII password, and land on the same ECDH secret.
    var t0 = System.currentTimeMillis()
    val alicePriv = C.unwrapPrivateKey(password, aliceWrapped)
    val unwrapMs = System.currentTimeMillis() - t0
    val bobPub = C.publicFromJwk(bobPubJwk)
    val sharedHex = C.hex(C.sharedSecretBytes(alicePriv, bobPub))
    check("unwrap browser key blob (PBKDF2 600k, AES-GCM, PKCS#8)", sharedHex == v.getValue("shared_ab_hex"), "pbkdf2+unwrap ${unwrapMs}ms")
    out["alice_shared_hex"] = sharedHex

    val aliceKey = C.sharedKey(alicePriv, bobPub)

    // 2. Open a message the browser sealed.
    val opened = try {
        val json = C.openText(aliceKey, v.getValue("dm_sealed_for_bob"))
        C.field(json, "t") ?: json
    } catch (e: Exception) { "ERR " + e.message }
    check("open browser sealed DM", opened == v.getValue("dm_plain"), opened.take(40))
    out["dm_opened"] = opened

    // 3. Open an encrypted blob (voice/photo framing: iv||ct with a separate raw key).
    val blobPlain = C.open(C.aesKey(C.unb64(v.getValue("blob_key_b64"))), C.unb64(v.getValue("blob_ct")))
    check("open browser encrypted blob", C.sha256Hex(blobPlain) == v.getValue("blob_plain_sha256"), "${blobPlain.size} bytes")
    out["blob_sha256"] = C.sha256Hex(blobPlain)

    // 4. Unwrap a group key the browser wrapped for this member.
    val groupKey = try { C.unwrapGroupKey(v.getValue("group_wrap_for_bob"), aliceKey) } catch (e: Exception) { ByteArray(0) }
    check("unwrap browser group key wrap", C.b64(groupKey) == v.getValue("group_key_b64"), C.b64(groupKey).take(12) + "...")
    out["group_key_b64"] = C.b64(groupKey)

    // 5. Make an identity the browser has to be able to unwrap.
    val (charliePub, charliePriv) = C.generateIdentity()
    val kotlinPassword = "كلمة سر التطبيق ٩٩"
    out["charlie_pub_jwk"] = C.publicJwk(charliePub)
    out["charlie_wrapped"] = C.wrapPrivateKey(kotlinPassword, charliePriv)
    out["kotlin_password"] = kotlinPassword
    check("wrap a new identity key (browser must unwrap it)", C.unwrapPrivateKey(kotlinPassword, out.getValue("charlie_wrapped")).encoded.contentEquals(charliePriv.encoded))

    val charlieBob = C.sharedKey(charliePriv, bobPub)
    out["charlie_shared_hex"] = C.hex(C.sharedSecretBytes(charliePriv, bobPub))
    val kotlinDmText = "رسالة من التطبيق: 12345 abc"
    // The web client always seals a JSON object, never a bare string.
    out["dm_sealed_by_kotlin"] = C.sealText(charlieBob, "{\"t\":\"" + kotlinDmText + "\"}")
    out["dm_plain_by_kotlin"] = kotlinDmText

    // 6. Group key wrapped by the app for a member.
    val newGroupKey = C.newGroupKey()
    out["group_wrap_by_kotlin"] = C.wrapGroupKeyForMember("charlie", newGroupKey, charlieBob)
    out["group_key_by_kotlin"] = C.b64(newGroupKey)

    // 7. A blob the app encrypted.
    val blobKey = C.newGroupKey()
    val plain = ByteArray(4096).also { java.security.SecureRandom().nextBytes(it) }
    out["blob_ct_by_kotlin"] = C.b64(C.seal(C.aesKey(blobKey), plain))
    out["blob_key_by_kotlin"] = C.b64(blobKey)
    out["blob_sha_by_kotlin"] = C.sha256Hex(plain)

    // 8. Seal/open round trip inside the app itself.
    val rt = C.openText(aliceKey, C.sealText(aliceKey, "دائري"))
    check("local seal/open round trip", rt == "دائري")

    outFile.writeText(out.entries.joinToString("\n") { it.key + "\t" + it.value } + "\n")
    val failed = checks.count { !it.second }
    println("---- ${checks.size - failed}/${checks.size} checks passed, pbkdf2+unwrap ${unwrapMs}ms")
    if (failed > 0) throw IllegalStateException("$failed check(s) failed")
}
