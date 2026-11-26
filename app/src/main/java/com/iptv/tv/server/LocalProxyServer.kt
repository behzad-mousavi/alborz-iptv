package com.iptv.tv.server

import android.content.Context
import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.*
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class LocalProxyServer(private val context: Context) {
    private var serverSocket: ServerSocket? = null
    private val threadPool = Executors.newCachedThreadPool()
    private val okHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .followRedirects(true)
        .build()

    @Volatile
    private var isRunning = false
    var port: Int = 0
        private set

    fun start(): Int {
        if (isRunning) return port
        serverSocket = ServerSocket(0)
        port = serverSocket!!.localPort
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
            socket.sendBufferSize = 65536
            socket.receiveBufferSize = 65536
            val input = BufferedReader(InputStreamReader(socket.getInputStream()))
            val output = BufferedOutputStream(socket.getOutputStream(), 65536)

            val requestLine = input.readLine() ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return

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

            if (fullPath.startsWith("/api/proxy")) {
                handleProxyRequest(fullPath, headers, output)
            } else {
                handleStaticAsset(fullPath, output)
            }
        } catch (_: Exception) {
        } finally {
            try { socket.close() } catch (_: Exception) {}
        }
    }

    private fun handleProxyRequest(pathWithQuery: String, requestHeaders: Map<String, String>, output: OutputStream) {
        val qIdx = pathWithQuery.indexOf("?")
        if (qIdx == -1) {
            sendError(output, 400, "Missing url query param")
            return
        }

        val query = pathWithQuery.substring(qIdx + 1)
        var targetUrl: String? = null
        for (param in query.split("&")) {
            val pair = param.split("=", limit = 2)
            if (pair.size == 2 && pair[0] == "url") {
                targetUrl = URLDecoder.decode(pair[1], "UTF-8")
                break
            }
        }

        if (targetUrl.isNullOrEmpty()) {
            sendError(output, 400, "Invalid target url")
            return
        }

        try {
            val reqBuilder = Request.Builder().url(targetUrl)
            reqBuilder.header("User-Agent", "Mozilla/5.0 (Android TV; IPTV Smart TV App)")
            
            requestHeaders["range"]?.let {
                reqBuilder.header("Range", it)
            }

            val response = okHttpClient.newCall(reqBuilder.build()).execute()
            val code = response.code
            val message = response.message.ifEmpty { "OK" }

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
                if (lower != "connection" && lower != "transfer-encoding" && lower != "access-control-allow-origin") {
                    writer.print("$name: $value\r\n")
                }
            }
            if (!hasContentType && targetUrl.contains(".ts")) {
                writer.print("Content-Type: video/mp2t\r\n")
            }
            writer.print("\r\n")
            writer.flush()

            response.body?.byteStream()?.use { bodyStream ->
                val buffer = ByteArray(32768)
                var bytesRead: Int
                while (bodyStream.read(buffer).also { bytesRead = it } != -1) {
                    output.write(buffer, 0, bytesRead)
                    output.flush()
                }
            }
            output.flush()
        } catch (e: Exception) {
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
