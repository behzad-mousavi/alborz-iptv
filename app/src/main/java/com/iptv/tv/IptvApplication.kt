package com.iptv.tv

import android.app.Application
import com.iptv.tv.data.repository.UserPreferencesRepository

class IptvApplication : Application() {

    lateinit var preferencesRepository: UserPreferencesRepository
        private set

    override fun onCreate() {
        super.onCreate()
        preferencesRepository = UserPreferencesRepository(applicationContext)
    }
}
