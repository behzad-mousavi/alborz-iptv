package com.iptv.tv.data.repository

import com.iptv.tv.data.api.RetrofitClient
import com.iptv.tv.data.api.XtreamApiService
import com.iptv.tv.data.model.XtreamAccount
import com.iptv.tv.data.model.XtreamAuthResponse
import com.iptv.tv.data.model.XtreamCategory
import com.iptv.tv.data.model.XtreamStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class XtreamRepository {

    private var activeAccount: XtreamAccount? = null
    private var apiService: XtreamApiService? = null

    fun initialize(account: XtreamAccount) {
        this.activeAccount = account
        this.apiService = RetrofitClient.createService(account.serverUrl)
    }

    suspend fun authenticate(account: XtreamAccount): Result<XtreamAuthResponse> =
        withContext(Dispatchers.IO) {
            runCatching {
                initialize(account)
                val response = apiService!!.authenticate(account.username, account.password)
                if (response.userInfo?.status?.equals("Active", ignoreCase = true) == true) {
                    response
                } else if (response.userInfo != null) {
                    response
                } else {
                    throw IllegalStateException("Authentication failed: invalid credentials or server response")
                }
            }
        }

    suspend fun getCategories(): Result<List<XtreamCategory>> = withContext(Dispatchers.IO) {
        runCatching {
            val account = activeAccount ?: throw IllegalStateException("Not logged in")
            val categories = apiService!!.getLiveCategories(account.username, account.password)
            listOf(XtreamCategory(categoryId = "all", categoryName = "All Channels")) + categories
        }
    }

    suspend fun getLiveStreams(categoryId: String? = null): Result<List<XtreamStream>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val account = activeAccount ?: throw IllegalStateException("Not logged in")
                if (categoryId == null || categoryId == "all") {
                    apiService!!.getLiveStreams(account.username, account.password)
                } else {
                    apiService!!.getLiveStreamsByCategory(
                        username = account.username,
                        password = account.password,
                        categoryId = categoryId
                    )
                }
            }
        }

    fun buildStreamUrl(streamId: Int): String {
        val account = activeAccount ?: throw IllegalStateException("Not logged in")
        val base = account.serverUrl.trimEnd('/')
        return "$base/live/${account.username}/${account.password}/$streamId.ts"
    }

    fun buildHlsStreamUrl(streamId: Int): String {
        val account = activeAccount ?: throw IllegalStateException("Not logged in")
        val base = account.serverUrl.trimEnd('/')
        return "$base/live/${account.username}/${account.password}/$streamId.m3u8"
    }
}
