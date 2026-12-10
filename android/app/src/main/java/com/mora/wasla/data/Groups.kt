package com.mora.wasla.data

/** One row in the groups list. */
data class GroupRow(
    val id: Long,
    val name: String,
    val members: Int,
    val unread: Int,
    val lastText: String?,
    val lastTs: Long,
    val pending: Boolean,
    val epoch: Int,
)

/** A group message. `from` is the sender's display name; group messages are not mine/peer only. */
data class GroupMsg(
    val id: Long,
    val cid: String?,
    val mine: Boolean,
    val from: String,
    val text: String,
    val ts: Long,
    val epoch: Int,
    val pending: Boolean = false,
    val failed: Boolean = false,
    val deleted: Boolean = false,
    val reactions: List<Reaction> = emptyList(),
    // Group attachments are sealed with the room's epoch key, so `file` plus `epoch` is enough to open one.
    val kind: String = "text",
    val file: String? = null,
    val localPath: String? = null,
)
