package com.mora.wasla.call

import android.content.Context
import android.media.AudioManager
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.MediaStreamTrack
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpSender
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription

/**
 * Voice calls. The server only relays SDP and ICE (vc_signal), exactly like the website's vc.js, so the
 * audio itself goes straight between the two phones. STUN matches the website; there is no TURN relay, so a
 * call between two strict networks can fail to connect, and the UI says so instead of pretending.
 */
class CallManager(private val ctx: Context, private val send: (JSONObject) -> Boolean) {

    private var factory: PeerConnectionFactory? = null
    private var pc: PeerConnection? = null
    private var audioTrack: AudioTrack? = null
    private var audioSource: AudioSource? = null
    private var sender: RtpSender? = null
    private val pending = ArrayList<IceCandidate>()
    private val audioManager by lazy { ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager }

    var onConnectionState: ((String) -> Unit)? = null

    private fun ensureFactory() {
        if (factory != null) return
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(ctx.applicationContext)
                .createInitializationOptions()
        )
        factory = PeerConnectionFactory.builder().createPeerConnectionFactory()
    }

    fun start(initiator: Boolean) {
        ensureFactory()
        closePc()
        runCatching {
            audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
            audioManager.isSpeakerphoneOn = false
        }
        val cfg = PeerConnection.RTCConfiguration(
            listOf(
                PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer(),
                PeerConnection.IceServer.builder("stun:stun1.l.google.com:19302").createIceServer(),
                // Cloudflare's STUN is free, unlimited and needs no account; one more chance at a direct path.
                PeerConnection.IceServer.builder("stun:stun.cloudflare.com:3478").createIceServer(),
            )
        ).apply { sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN }

        pc = factory!!.createPeerConnection(cfg, observer())
        val src = factory!!.createAudioSource(MediaConstraints())
        audioSource = src
        val track = factory!!.createAudioTrack("wasla-audio", src)
        audioTrack = track
        sender = pc?.addTrack(track, listOf("wasla"))
        if (initiator) createOffer()
    }

    private fun observer() = object : PeerConnection.Observer {
        override fun onIceCandidate(candidate: IceCandidate?) {
            if (candidate == null) return
            send(com.mora.wasla.data.Wire.vcCandidate(candidate.sdp, candidate.sdpMid, candidate.sdpMLineIndex))
        }

        override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) {}
        override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
        override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
            onConnectionState?.invoke(state?.name ?: "")
        }
        override fun onIceConnectionReceivingChange(receiving: Boolean) {}
        override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
        override fun onAddStream(stream: MediaStream?) {}
        override fun onRemoveStream(stream: MediaStream?) {}
        override fun onDataChannel(channel: DataChannel?) {}
        override fun onRenegotiationNeeded() {}
        override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out MediaStream>?) {}
    }

    private fun setLocal(desc: SessionDescription, then: (() -> Unit)? = null) {
        pc?.setLocalDescription(object : SdpObserver {
            override fun onCreateSuccess(p0: SessionDescription?) {}
            override fun onSetSuccess() { then?.invoke() }
            override fun onCreateFailure(p0: String?) {}
            override fun onSetFailure(p0: String?) {}
        }, desc)
    }

    private fun sendSdp(desc: SessionDescription) {
        send(com.mora.wasla.data.Wire.vcSdp(desc.type.canonicalForm(), desc.description))
    }

    fun createOffer() {
        val pc = pc ?: return
        pc.createOffer(object : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription?) {
                if (sdp == null) return
                setLocal(sdp)
                sendSdp(sdp)
            }
            override fun onSetSuccess() {}
            override fun onCreateFailure(p0: String?) {}
            override fun onSetFailure(p0: String?) {}
        }, MediaConstraints())
    }

    /** One message from the server's relay: either an SDP offer/answer or one ICE candidate. */
    fun onSignal(data: JSONObject) {
        val pc = pc ?: return
        val sdp = data.optJSONObject("sdp")
        if (sdp != null) {
            val type = if (sdp.optString("type") == "offer") SessionDescription.Type.OFFER else SessionDescription.Type.ANSWER
            val desc = SessionDescription(type, sdp.optString("sdp"))
            pc.setRemoteDescription(object : SdpObserver {
                override fun onCreateSuccess(p0: SessionDescription?) {}
                override fun onSetSuccess() {
                    if (type == SessionDescription.Type.OFFER) {
                        pc.createAnswer(object : SdpObserver {
                            override fun onCreateSuccess(ans: SessionDescription?) {
                                if (ans == null) return
                                setLocal(ans)
                                sendSdp(ans)
                            }
                            override fun onSetSuccess() {}
                            override fun onCreateFailure(p0: String?) {}
                            override fun onSetFailure(p0: String?) {}
                        }, MediaConstraints())
                    }
                    flushPending()
                }
                override fun onCreateFailure(p0: String?) {}
                override fun onSetFailure(p0: String?) {}
            }, desc)
            return
        }
        val cand = data.optString("candidate")
        if (cand.isNotEmpty()) {
            val ice = IceCandidate(data.optString("sdpMid"), data.optInt("sdpMLineIndex"), cand)
            if (pc.remoteDescription != null) pc.addIceCandidate(ice) else pending.add(ice)
        }
    }

    private fun flushPending() {
        val pc = pc ?: return
        for (c in pending) runCatching { pc.addIceCandidate(c) }
        pending.clear()
    }

    fun setMuted(muted: Boolean) {
        audioTrack?.setEnabled(!muted)
    }

    fun stop() {
        closePc()
        runCatching {
            audioManager.isSpeakerphoneOn = false
            audioManager.mode = AudioManager.MODE_NORMAL
        }
    }

    fun release() {
        stop()
        factory?.dispose()
        factory = null
    }

    private fun closePc() {
        pending.clear()
        runCatching { sender?.let { pc?.removeTrack(it) } }
        sender = null
        runCatching { audioTrack?.dispose() }
        runCatching { audioSource?.dispose() }
        audioTrack = null
        audioSource = null
        runCatching { pc?.close() }
        runCatching { pc?.dispose() }
        pc = null
    }
}
