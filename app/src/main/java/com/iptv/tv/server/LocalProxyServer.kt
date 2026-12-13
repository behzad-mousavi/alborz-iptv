package com.iptv.tv.server

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.*
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager
import org.json.JSONObject

interface RemoteEventListener {
    fun onRemoteKey(key: String, text: String?)
    fun onRemoteCredentials(json: String)
}

class LocalProxyServer(
    private val context: Context,
    private val remoteEventListener: RemoteEventListener? = null
) {
    private var serverSocket: ServerSocket? = null
    private val threadPool = Executors.newCachedThreadPool()

    private val trustAllCerts = arrayOf<TrustManager>(
        @SuppressLint("CustomX509TrustManager")
        object : X509TrustManager {
            @SuppressLint("TrustAllX509TrustManager")
            override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
            @SuppressLint("TrustAllX509TrustManager")
            override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
            override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
        }
    )

    private val sslContext = SSLContext.getInstance("SSL").apply {
        init(null, trustAllCerts, SecureRandom())
    }

    private val okHttpClient = OkHttpClient.Builder()
        .sslSocketFactory(sslContext.socketFactory, trustAllCerts[0] as X509TrustManager)
        .hostnameVerifier { _, _ -> true }
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    @Volatile
    private var isRunning = false
    var port: Int = 0
        private set

    fun start(): Int {
        if (isRunning) return port
        val candidatePorts = listOf(9876, 9877, 9878, 3000, 3001, 0)
        for (p in candidatePorts) {
            try {
                serverSocket = ServerSocket(p)
                port = serverSocket!!.localPort
                break
            } catch (_: Exception) {}
        }
        isRunning = true

        threadPool.execute {
            while (isRunning && !serverSocket!!.isClosed) {
                try {
                    val clientSocket = serverSocket!!.accept()
                    threadPool.execute { handleClient(clientSocket) }
                } catch (e: Exception) {
                    if (!isRunning) break
                }
            }
        }
        Log.i("LocalProxyServer", "Internal proxy server started on http://127.0.0.1:$port")
        return port
    }

    fun stop() {
        isRunning = false
        try {
            serverSocket?.close()
        } catch (_: Exception) {}
        threadPool.shutdownNow()
    }

    private fun handleClient(socket: Socket) {
        try {
            socket.tcpNoDelay = true
            socket.soTimeout = 15000
            socket.sendBufferSize = 65536
            socket.receiveBufferSize = 65536
            val input = BufferedReader(InputStreamReader(socket.getInputStream()))
            val output = BufferedOutputStream(socket.getOutputStream(), 65536)

            val requestLine = input.readLine() ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return

            val method = parts[0].uppercase()
            val fullPath = parts[1]

            val headers = mutableMapOf<String, String>()
            var line: String?
            while (input.readLine().also { line = it } != null) {
                if (line!!.isEmpty()) break
                val colonIdx = line!!.indexOf(":")
                if (colonIdx > 0) {
                    headers[line!!.substring(0, colonIdx).trim().lowercase()] = line!!.substring(colonIdx + 1).trim()
                }
            }

            val cleanPath = fullPath.split("?")[0]
            if (cleanPath == "/api/accounts") {
                handleAccountsRequest(method, headers, input, output)
            } else if (cleanPath == "/remote" || cleanPath == "/remote.html" || cleanPath == "/keyboard") {
                handleStaticAsset("/remote.html", output)
            } else if (cleanPath == "/api/remote/key") {
                handleRemoteKeyRequest(method, headers, input, output)
            } else if (cleanPath == "/api/remote/credentials") {
                handleRemoteCredentialsRequest(method, headers, input, output)
            } else if (cleanPath == "/api/remote/status") {
                handleRemoteStatusRequest(method, output)
            } else if (cleanPath.startsWith("/api/head")) {
                handleHeadRequest(fullPath, output)
            } else if (cleanPath.startsWith("/api/proxy")) {
                handleProxyRequest(fullPath, headers, output)
            } else {
                handleStaticAsset(cleanPath, output)
            }
        } catch (_: Exception) {
        } finally {
            try { socket.close() } catch (_: Exception) {}
        }
    }

    private fun handleAccountsRequest(method: String, headers: Map<String, String>, input: BufferedReader, output: OutputStream) {
        val accountsFile = File(context.filesDir, "accounts.json")
        val prefs = context.getSharedPreferences("alborz_iptv_prefs", Context.MODE_PRIVATE)

        when (method) {
            "OPTIONS" -> {
                val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
                writer.print("HTTP/1.1 204 No Content\r\n")
                writer.print("Access-Control-Allow-Origin: *\r\n")
                writer.print("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
                writer.print("Access-Control-Allow-Headers: Content-Type, Authorization\r\n")
                writer.print("Connection: close\r\n\r\n")
                writer.flush()
            }
            "GET" -> {
                var content = if (accountsFile.exists()) accountsFile.readText().trim() else ""
                if (content.isBlank() || content == "[]") {
                    val fromPrefs = prefs.getString("accounts", null)?.trim()
                    if (!fromPrefs.isNullOrBlank() && fromPrefs != "[]") {
                        content = fromPrefs
                        try { accountsFile.writeText(content) } catch (_: Exception) {}
                    }
                }
                if (content.isBlank()) content = "[]"
                val bytes = content.toByteArray(Charsets.UTF_8)
                val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
                writer.print("HTTP/1.1 200 OK\r\n")
                writer.print("Content-Type: application/json; charset=UTF-8\r\n")
                writer.print("Access-Control-Allow-Origin: *\r\n")
                writer.print("Content-Length: ${bytes.size}\r\n")
                writer.print("Cache-Control: no-cache\r\n")
                writer.print("Connection: close\r\n\r\n")
                writer.flush()
                output.write(bytes)
                output.flush()
            }
            "POST" -> {
                val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
                val bodyChars = CharArray(contentLength)
                var totalRead = 0
                while (totalRead < contentLength) {
                    val r = input.read(bodyChars, totalRead, contentLength - totalRead)
                    if (r == -1) break
                    totalRead += r
                }
                val body = String(bodyChars, 0, totalRead).trim()
                if (body.isNotBlank()) {
                    try {
                        accountsFile.writeText(body)
                        prefs.edit().putString("accounts", body).apply()
                        Log.i("LocalProxyServer", "Persisted ${body.length} chars of accounts data to disk")
                    } catch (e: Exception) {
                        Log.e("LocalProxyServer", "Failed to write accounts file", e)
                    }
                }
                val res = "{\"status\":\"ok\"}".toByteArray(Charsets.UTF_8)
                val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
                writer.print("HTTP/1.1 200 OK\r\n")
                writer.print("Content-Type: application/json; charset=UTF-8\r\n")
                writer.print("Access-Control-Allow-Origin: *\r\n")
                writer.print("Content-Length: ${res.size}\r\n")
                writer.print("Connection: close\r\n\r\n")
                writer.flush()
                output.write(res)
                output.flush()
            }
            else -> {
                sendError(output, 405, "Method Not Allowed")
            }
        }
    }

    // Lightweight HEAD health-check (used by the web UI to pre-validate party-mode photos)
    private fun handleHeadRequest(pathWithQuery: String, output: OutputStream) {
        val urlParamIdx = pathWithQuery.indexOf("url=")
        if (urlParamIdx == -1) {
            sendError(output, 400, "Missing url query param")
            return
        }
        val rawUrl = pathWithQuery.substring(urlParamIdx + 4)
        val targetUrl = try {
            URLDecoder.decode(rawUrl, "UTF-8")
        } catch (_: Exception) {
            rawUrl
        }
        if (!targetUrl.startsWith("http://", ignoreCase = true) && !targetUrl.startsWith("https://", ignoreCase = true)) {
            sendError(output, 400, "Invalid target url")
            return
        }

        val ok = try {
            val req = Request.Builder()
                .url(targetUrl)
                .head()
                .header("User-Agent", "AlborzIPTV/1.2")
                .build()
            okHttpClient.newCall(req).execute().use { resp ->
                var code = resp.code
                var location = resp.header("Location")
                var depth = 0
                // Follow up to 3 redirects manually (googleusercontent occasionally 301s)
                while ((code == 301 || code == 302) && location != null && depth < 3) {
                    depth++
                    val follow = Request.Builder()
                        .url(location)
                        .head()
                        .header("User-Agent", "AlborzIPTV/1.2")
                        .build()
                    okHttpClient.newCall(follow).execute().use { r2 ->
                        code = r2.code
                        location = r2.header("Location")
                    }
                }
                code in 200..399
            }
        } catch (_: Exception) {
            false
        }

        val body = "{\"ok\":$ok}".toByteArray(Charsets.UTF_8)
        val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
        writer.print("HTTP/1.1 ${if (ok) 200 else 502} ${if (ok) "OK" else "Bad Gateway"}\r\n")
        writer.print("Content-Type: application/json; charset=UTF-8\r\n")
        writer.print("Access-Control-Allow-Origin: *\r\n")
        writer.print("Content-Length: ${body.size}\r\n")
        writer.print("Connection: close\r\n\r\n")
        writer.flush()
        output.write(body)
        output.flush()
    }

    private fun handleProxyRequest(pathWithQuery: String, requestHeaders: Map<String, String>, output: OutputStream) {
        val urlParamIdx = pathWithQuery.indexOf("url=")
        if (urlParamIdx == -1) {
            sendError(output, 400, "Missing url query param")
            return
        }

        val rawUrl = pathWithQuery.substring(urlParamIdx + 4)
        var targetUrl = try {
            URLDecoder.decode(rawUrl, "UTF-8")
        } catch (_: Exception) {
            rawUrl
        }

        // Handle possible double-encoding (e.g. http%3A%2F%2F...)
        if (targetUrl.startsWith("http%3A", ignoreCase = true) || targetUrl.startsWith("https%3A", ignoreCase = true)) {
            targetUrl = try {
                URLDecoder.decode(targetUrl, "UTF-8")
            } catch (_: Exception) {
                targetUrl
            }
        }

        if (targetUrl.isBlank() || (!targetUrl.startsWith("http://", ignoreCase = true) && !targetUrl.startsWith("https://", ignoreCase = true))) {
            sendError(output, 400, "Invalid target url: $targetUrl")
            return
        }

        Log.i("LocalProxyServer", "Proxy fetching: $targetUrl")

        try {
            val reqBuilder = Request.Builder().url(targetUrl)
            reqBuilder.header("User-Agent", "IPTVSmartersPro/3.1.5.1 (Linux; Android 10; TV) AppleWebKit/537.36")
            reqBuilder.header("Accept", "*/*")
            
            requestHeaders["range"]?.let {
                reqBuilder.header("Range", it)
            }

            val response = okHttpClient.newCall(reqBuilder.build()).execute()
            val code = response.code
            val message = response.message.ifEmpty { "OK" }

            Log.i("LocalProxyServer", "Proxy response for $targetUrl: HTTP $code")

            val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
            writer.print("HTTP/1.1 $code $message\r\n")
            writer.print("Access-Control-Allow-Origin: *\r\n")
            writer.print("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
            writer.print("Access-Control-Allow-Headers: *\r\n")
            writer.print("Connection: close\r\n")

            var hasContentType = false
            response.headers.forEach { (name, value) ->
                val lower = name.lowercase()
                if (lower == "content-type") hasContentType = true
                if (lower != "connection" && 
                    lower != "transfer-encoding" && 
                    lower != "access-control-allow-origin" && 
                    lower != "access-control-allow-methods" && 
                    lower != "access-control-allow-headers" && 
                    lower != "content-length" && 
                    lower != "content-encoding") {
                    writer.print("$name: $value\r\n")
                }
            }
            if (!hasContentType) {
                if (targetUrl.contains(".ts")) {
                    writer.print("Content-Type: video/mp2t\r\n")
                } else if (targetUrl.contains("action=")) {
                    writer.print("Content-Type: application/json; charset=UTF-8\r\n")
                }
            }
            writer.print("\r\n")
            writer.flush()

            var totalBytes = 0L
            response.body?.byteStream()?.use { bodyStream ->
                val buffer = ByteArray(65536)
                var bytesRead: Int
                while (bodyStream.read(buffer).also { bytesRead = it } != -1) {
                    output.write(buffer, 0, bytesRead)
                    output.flush()
                    totalBytes += bytesRead
                }
            }
            output.flush()
            Log.i("LocalProxyServer", "Proxy completed $targetUrl ($totalBytes bytes streamed)")
        } catch (e: Exception) {
            Log.e("LocalProxyServer", "Proxy fetch failed for $targetUrl", e)
            sendError(output, 502, "Proxy fetch failed: ${e.message}")
        }
    }

    private fun handleStaticAsset(rawPath: String, output: OutputStream) {
        var cleanPath = rawPath.split("?")[0]
        if (cleanPath == "/" || cleanPath.isEmpty()) {
            cleanPath = "/index.html"
        }
        val assetPath = "web" + cleanPath

        try {
            val assetStream = context.assets.open(assetPath)
            val ext = assetPath.substringAfterLast(".", "").lowercase()
            val mimeType = when (ext) {
                "html" -> "text/html; charset=UTF-8"
                "css" -> "text/css"
                "js" -> "application/javascript"
                "json" -> "application/json"
                "svg" -> "image/svg+xml"
                "png" -> "image/png"
                "jpg", "jpeg" -> "image/jpeg"
                else -> "application/octet-stream"
            }

            val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
            writer.print("HTTP/1.1 200 OK\r\n")
            writer.print("Content-Type: $mimeType\r\n")
            writer.print("Access-Control-Allow-Origin: *\r\n")
            writer.print("\r\n")
            writer.flush()

            assetStream.use { it.copyTo(output) }
            output.flush()
        } catch (e: FileNotFoundException) {
            sendError(output, 404, "Asset not found: $cleanPath")
        } catch (e: Exception) {
            sendError(output, 500, "Asset error: ${e.message}")
        }
    }

    private fun handleRemoteKeyRequest(method: String, headers: Map<String, String>, input: BufferedReader, output: OutputStream) {
        if (method == "OPTIONS") {
            sendCorsOptions(output)
            return
        }
        val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
        val bodyChars = CharArray(contentLength)
        var totalRead = 0
        while (totalRead < contentLength) {
            val r = input.read(bodyChars, totalRead, contentLength - totalRead)
            if (r == -1) break
            totalRead += r
        }
        val body = String(bodyChars, 0, totalRead).trim()
        try {
            val obj = JSONObject(body)
            val key = obj.optString("key", "")
            val text = if (obj.has("text") && !obj.isNull("text")) obj.getString("text") else null
            if (key.isNotBlank()) {
                Log.i("LocalProxyServer", "Received remote key: $key (text: $text)")
                remoteEventListener?.onRemoteKey(key, text)
            }
        } catch (e: Exception) {
            Log.e("LocalProxyServer", "Failed to parse remote key payload: $body", e)
        }
        sendJsonResponse(output, "{\"status\":\"ok\"}")
    }

    private fun handleRemoteCredentialsRequest(method: String, headers: Map<String, String>, input: BufferedReader, output: OutputStream) {
        if (method == "OPTIONS") {
            sendCorsOptions(output)
            return
        }
        val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
        val bodyChars = CharArray(contentLength)
        var totalRead = 0
        while (totalRead < contentLength) {
            val r = input.read(bodyChars, totalRead, contentLength - totalRead)
            if (r == -1) break
            totalRead += r
        }
        val body = String(bodyChars, 0, totalRead).trim()
        if (body.isNotBlank()) {
            Log.i("LocalProxyServer", "Received remote credentials (${body.length} chars)")
            remoteEventListener?.onRemoteCredentials(body)
        }
        sendJsonResponse(output, "{\"status\":\"ok\"}")
    }

    private fun handleRemoteStatusRequest(method: String, output: OutputStream) {
        if (method == "OPTIONS") {
            sendCorsOptions(output)
            return
        }
        sendJsonResponse(output, "{\"status\":\"online\",\"app\":\"Alborz IPTV\",\"version\":\"1.2.0\"}")
    }

    private fun sendCorsOptions(output: OutputStream) {
        val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
        writer.print("HTTP/1.1 204 No Content\r\n")
        writer.print("Access-Control-Allow-Origin: *\r\n")
        writer.print("Access-Control-Allow-Methods: GET, POST, OPTIONS, HEAD\r\n")
        writer.print("Access-Control-Allow-Headers: *, Content-Type, Authorization, X-Requested-With, X-TV-Host\r\n")
        writer.print("Access-Control-Allow-Private-Network: true\r\n")
        writer.print("Access-Control-Max-Age: 86400\r\n")
        writer.print("Connection: close\r\n\r\n")
        writer.flush()
    }

    private fun sendJsonResponse(output: OutputStream, json: String) {
        val bytes = json.toByteArray(Charsets.UTF_8)
        val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
        writer.print("HTTP/1.1 200 OK\r\n")
        writer.print("Content-Type: application/json; charset=UTF-8\r\n")
        writer.print("Access-Control-Allow-Origin: *\r\n")
        writer.print("Access-Control-Allow-Methods: GET, POST, OPTIONS, HEAD\r\n")
        writer.print("Access-Control-Allow-Headers: *, Content-Type, Authorization, X-Requested-With, X-TV-Host\r\n")
        writer.print("Access-Control-Allow-Private-Network: true\r\n")
        writer.print("Content-Length: ${bytes.size}\r\n")
        writer.print("Connection: close\r\n\r\n")
        writer.flush()
        output.write(bytes)
        output.flush()
    }

    private fun sendError(output: OutputStream, code: Int, message: String) {
        try {
            val writer = PrintWriter(OutputStreamWriter(output, "UTF-8"))
            writer.print("HTTP/1.1 $code Error\r\n")
            writer.print("Content-Type: text/plain\r\n")
            writer.print("Access-Control-Allow-Origin: *\r\n")
            writer.print("\r\n")
            writer.print(message)
            writer.flush()
        } catch (_: Exception) {}
    }
}
