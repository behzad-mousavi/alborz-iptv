package com.iptv.tv.data.repository

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.iptv.tv.data.model.XtreamAccount
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "iptv_preferences")

class UserPreferencesRepository(private val context: Context) {

    private object PreferencesKeys {
        val SERVER_URL = stringPreferencesKey("server_url")
        val USERNAME = stringPreferencesKey("username")
        val PASSWORD = stringPreferencesKey("password")
    }

    val accountFlow: Flow<XtreamAccount?> = context.dataStore.data.map { preferences ->
        val serverUrl = preferences[PreferencesKeys.SERVER_URL]
        val username = preferences[PreferencesKeys.USERNAME]
        val password = preferences[PreferencesKeys.PASSWORD]

        if (!serverUrl.isNullOrBlank() && !username.isNullOrBlank() && !password.isNullOrBlank()) {
            XtreamAccount(serverUrl, username, password)
        } else {
            null
        }
    }

    suspend fun saveAccount(account: XtreamAccount) {
        context.dataStore.edit { preferences ->
            preferences[PreferencesKeys.SERVER_URL] = account.serverUrl
            preferences[PreferencesKeys.USERNAME] = account.username
            preferences[PreferencesKeys.PASSWORD] = account.password
        }
    }

    suspend fun clearAccount() {
        context.dataStore.edit { preferences ->
            preferences.remove(PreferencesKeys.SERVER_URL)
            preferences.remove(PreferencesKeys.USERNAME)
            preferences.remove(PreferencesKeys.PASSWORD)
        }
    }
}
