package com.mora.wasla.game

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.CRC32
import java.util.zip.Deflater

/**
 * A minimal PNG writer (8-bit RGB, no filtering). The unit tests run against the Android stub
 * classpath, which has no javax.imageio, so the encoder is written out here instead.
 */
object Png {

    fun write(file: File, w: Int, h: Int, argb: IntArray) {
        require(argb.size == w * h) { "pixel buffer does not match ${w}x$h" }

        val raw = ByteArrayOutputStream(w * h * 3 + h)
        for (y in 0 until h) {
            raw.write(0) // filter type 0 for this scanline
            val row = y * w
            for (x in 0 until w) {
                val c = argb[row + x]
                raw.write((c shr 16) and 0xFF)
                raw.write((c shr 8) and 0xFF)
                raw.write(c and 0xFF)
            }
        }

        val deflater = Deflater()
        deflater.setInput(raw.toByteArray())
        deflater.finish()
        val compressed = ByteArrayOutputStream()
        val buf = ByteArray(64 * 1024)
        while (!deflater.finished()) {
            val n = deflater.deflate(buf)
            compressed.write(buf, 0, n)
        }
        deflater.end()

        val out = FileOutputStream(file)
        try {
            out.write(byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A))
            val ihdr = ByteArrayOutputStream()
            writeInt(ihdr, w)
            writeInt(ihdr, h)
            ihdr.write(8)  // bit depth
            ihdr.write(2)  // colour type: truecolour
            ihdr.write(0)  // deflate
            ihdr.write(0)  // filter method
            ihdr.write(0)  // no interlace
            chunk(out, "IHDR", ihdr.toByteArray())
            chunk(out, "IDAT", compressed.toByteArray())
            chunk(out, "IEND", ByteArray(0))
        } finally {
            out.close()
        }
    }

    private fun writeInt(s: ByteArrayOutputStream, v: Int) {
        s.write((v shr 24) and 0xFF)
        s.write((v shr 16) and 0xFF)
        s.write((v shr 8) and 0xFF)
        s.write(v and 0xFF)
    }

    private fun chunk(out: FileOutputStream, type: String, data: ByteArray) {
        val len = ByteArrayOutputStream()
        writeInt(len, data.size)
        out.write(len.toByteArray())
        val body = type.toByteArray(Charsets.US_ASCII) + data
        out.write(body)
        val crc = CRC32()
        crc.update(body)
        val c = ByteArrayOutputStream()
        writeInt(c, crc.value.toInt())
        out.write(c.toByteArray())
    }
}
