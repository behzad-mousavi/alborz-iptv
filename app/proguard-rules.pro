# Retrofit and Gson rules
-keepattributes Signature
-keepattributes *Annotation*
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn retrofit2.**
-keep class retrofit2.** { *; }

# Keep Xtream Codes data models
-keep class com.iptv.tv.data.model.** { *; }
-keepclassmembers class com.iptv.tv.data.model.** { *; }

# Media3 ExoPlayer rules
-keep class androidx.media3.** { *; }
