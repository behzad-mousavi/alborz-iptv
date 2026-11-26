package com.iptv.tv.data.model

import com.google.gson.annotations.SerializedName

data class XtreamAuthResponse(
    @SerializedName("user_info")
    val userInfo: UserInfo?,
    @SerializedName("server_info")
    val serverInfo: ServerInfo?
)

data class UserInfo(
    @SerializedName("username")
    val username: String? = null,
    @SerializedName("status")
    val status: String? = null,
    @SerializedName("exp_date")
    val expDate: String? = null,
    @SerializedName("active_cons")
    val activeConnections: String? = null,
    @SerializedName("max_connections")
    val maxConnections: String? = null
)

data class ServerInfo(
    @SerializedName("url")
    val url: String? = null,
    @SerializedName("port")
    val port: String? = null,
    @SerializedName("https_port")
    val httpsPort: String? = null,
    @SerializedName("server_protocol")
    val protocol: String? = null
)

data class XtreamCategory(
    @SerializedName("category_id")
    val categoryId: String,
    @SerializedName("category_name")
    val categoryName: String,
    @SerializedName("parent_id")
    val parentId: Int = 0
)

data class XtreamStream(
    @SerializedName("num")
    val num: Int? = null,
    @SerializedName("name")
    val name: String,
    @SerializedName("stream_type")
    val streamType: String? = null,
    @SerializedName("stream_id")
    val streamId: Int,
    @SerializedName("stream_icon")
    val streamIcon: String? = null,
    @SerializedName("epg_channel_id")
    val epgChannelId: String? = null,
    @SerializedName("category_id")
    val categoryId: String? = null
)

data class XtreamAccount(
    val serverUrl: String,
    val username: String,
    val password: String
)
