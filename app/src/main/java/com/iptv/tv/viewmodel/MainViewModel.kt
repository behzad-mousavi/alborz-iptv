package com.iptv.tv.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.iptv.tv.data.model.UserInfo
import com.iptv.tv.data.model.XtreamAccount
import com.iptv.tv.data.model.XtreamCategory
import com.iptv.tv.data.model.XtreamStream
import com.iptv.tv.data.repository.UserPreferencesRepository
import com.iptv.tv.data.repository.XtreamRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.launch

sealed interface AuthUiState {
    object Idle : AuthUiState
    object Loading : AuthUiState
    data class Success(val account: XtreamAccount, val userInfo: UserInfo?) : AuthUiState
    data class Error(val message: String) : AuthUiState
}

data class TvHomeUiState(
    val categories: List<XtreamCategory> = emptyList(),
    val selectedCategory: XtreamCategory? = null,
    val channels: List<XtreamStream> = emptyList(),
    val isLoadingChannels: Boolean = false,
    val errorMessage: String? = null
)

data class PlayerUiState(
    val currentStream: XtreamStream? = null,
    val streamUrl: String? = null,
    val isPlaying: Boolean = false
)

class MainViewModel(
    private val preferencesRepository: UserPreferencesRepository,
    private val xtreamRepository: XtreamRepository = XtreamRepository()
) : ViewModel() {

    private val _authState = MutableStateFlow<AuthUiState>(AuthUiState.Idle)
    val authState: StateFlow<AuthUiState> = _authState.asStateFlow()

    private val _homeState = MutableStateFlow(TvHomeUiState())
    val homeState: StateFlow<TvHomeUiState> = _homeState.asStateFlow()

    private val _playerState = MutableStateFlow(PlayerUiState())
    val playerState: StateFlow<PlayerUiState> = _playerState.asStateFlow()

    init {
        checkSavedSession()
    }

    private fun checkSavedSession() {
        viewModelScope.launch {
            _authState.value = AuthUiState.Loading
            val savedAccount = preferencesRepository.accountFlow.firstOrNull()
            if (savedAccount != null) {
                login(savedAccount.serverUrl, savedAccount.username, savedAccount.password, save = false)
            } else {
                _authState.value = AuthUiState.Idle
            }
        }
    }

    fun login(serverUrl: String, username: String, pass: String, save: Boolean = true) {
        viewModelScope.launch {
            _authState.value = AuthUiState.Loading
            val trimmedServer = serverUrl.trim()
            val trimmedUser = username.trim()
            val trimmedPass = pass.trim()

            val account = XtreamAccount(trimmedServer, trimmedUser, trimmedPass)
            xtreamRepository.authenticate(account).fold(
                onSuccess = { response ->
                    if (save) {
                        preferencesRepository.saveAccount(account)
                    }
                    _authState.value = AuthUiState.Success(account, response.userInfo)
                    loadCategories()
                },
                onFailure = { error ->
                    _authState.value = AuthUiState.Error(
                        error.message ?: "Authentication failed. Please check server URL and credentials."
                    )
                }
            )
        }
    }

    fun logout() {
        viewModelScope.launch {
            preferencesRepository.clearAccount()
            _playerState.value = PlayerUiState()
            _homeState.value = TvHomeUiState()
            _authState.value = AuthUiState.Idle
        }
    }

    private fun loadCategories() {
        viewModelScope.launch {
            xtreamRepository.getCategories().fold(
                onSuccess = { categories ->
                    val defaultCategory = categories.firstOrNull()
                    _homeState.value = _homeState.value.copy(
                        categories = categories,
                        selectedCategory = defaultCategory
                    )
                    defaultCategory?.let { loadChannels(it) }
                },
                onFailure = { error ->
                    _homeState.value = _homeState.value.copy(
                        errorMessage = error.localizedMessage ?: "Failed to load categories"
                    )
                }
            )
        }
    }

    fun selectCategory(category: XtreamCategory) {
        if (_homeState.value.selectedCategory?.categoryId == category.categoryId) return
        _homeState.value = _homeState.value.copy(selectedCategory = category)
        loadChannels(category)
    }

    fun loadChannels(category: XtreamCategory) {
        viewModelScope.launch {
            _homeState.value = _homeState.value.copy(isLoadingChannels = true, errorMessage = null)
            xtreamRepository.getLiveStreams(category.categoryId).fold(
                onSuccess = { channels ->
                    _homeState.value = _homeState.value.copy(
                        channels = channels,
                        isLoadingChannels = false
                    )
                },
                onFailure = { error ->
                    _homeState.value = _homeState.value.copy(
                        channels = emptyList(),
                        isLoadingChannels = false,
                        errorMessage = error.localizedMessage ?: "Failed to load channels"
                    )
                }
            )
        }
    }

    fun playStream(stream: XtreamStream) {
        val streamUrl = xtreamRepository.buildStreamUrl(stream.streamId)
        _playerState.value = PlayerUiState(
            currentStream = stream,
            streamUrl = streamUrl,
            isPlaying = true
        )
    }

    fun stopPlayback() {
        _playerState.value = PlayerUiState()
    }

    fun nextChannel() {
        val current = _playerState.value.currentStream ?: return
        val list = _homeState.value.channels
        if (list.isEmpty()) return
        val currentIndex = list.indexOfFirst { it.streamId == current.streamId }
        val nextIndex = if (currentIndex != -1 && currentIndex + 1 < list.size) currentIndex + 1 else 0
        playStream(list[nextIndex])
    }

    fun previousChannel() {
        val current = _playerState.value.currentStream ?: return
        val list = _homeState.value.channels
        if (list.isEmpty()) return
        val currentIndex = list.indexOfFirst { it.streamId == current.streamId }
        val prevIndex = if (currentIndex > 0) currentIndex - 1 else list.size - 1
        playStream(list[prevIndex])
    }

    class Factory(
        private val preferencesRepository: UserPreferencesRepository
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return MainViewModel(preferencesRepository) as T
        }
    }
}
