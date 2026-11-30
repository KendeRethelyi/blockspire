# Capacitor's consumer rules keep its reflectively registered plugins and annotations.
# Keep the JavaScript interface methods called by the WebView bridge.
-keepclassmembers class com.getcapacitor.MessageHandler {
    @android.webkit.JavascriptInterface <methods>;
}
