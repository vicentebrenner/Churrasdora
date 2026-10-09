# R8 ligado no release (card #93). O app é um WebView do Capacitor: o que o JavaScript chama por nome
# (plugins e pontes) não pode ser renomeado nem removido.

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Núcleo do Capacitor e plugins (descobertos por reflexão pela anotação @CapacitorPlugin)
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.plugins.** { *; }
-keep class com.getcapacitor.community.media.** { *; }
-keep class ee.forgr.capacitor.social.login.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}
-keep public class * extends com.getcapacitor.Plugin { *; }

# Pontes JavaScript <-> Java do WebView
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Código do próprio app (MainActivity)
-keep class com.churrasdora.app.** { *; }
