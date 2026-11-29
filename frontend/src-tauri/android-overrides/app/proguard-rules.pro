# Preserve enum values() / valueOf() used by reflection and Jackson/Tauri PluginManager
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}

# Preserve Tauri runtime, plugins, JNI bridges, and activity classes
-keep class app.tauri.** { *; }
-keep class art.doory.offline.** { *; }
-keep class com.plugin.** { *; }
-keep class com.fasterxml.jackson.** { *; }

# Keep @JavascriptInterface and JNI native methods
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
    native <methods>;
}

# Optional desktop JDK classes referenced by Jackson's Java7SupportImpl
-dontwarn java.beans.**
