package com.churrasdora.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.WebViewListener;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;

// Implementa a interface marcadora exigida pelo @capgo/capacitor-social-login --
// sem isso, GoogleProvider.login() rejeita qualquer chamada que use "scopes" com o erro
// "You CANNOT use scopes without modifying the main activity. Please follow the docs!"
// (não documentado no README do plugin, achado direto no código-fonte, GoogleProvider.java).
public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {
    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {
        // Método vazio de propósito -- só a implementação da interface já satisfaz a checagem
        // "instanceof ModifiedMainActivityForSocialLoginPlugin" do plugin.
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Identifica a categoria física do dispositivo (Normal/Small = Celular, Large/XLarge = Tablet)
        int screenLayout = getResources().getConfiguration().screenLayout & Configuration.SCREENLAYOUT_SIZE_MASK;
        boolean isTablet = (screenLayout >= Configuration.SCREENLAYOUT_SIZE_LARGE);

        if (!isTablet) {
            // Trava na vertical para celulares antes de inicializar o layout da Activity
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }

        // google_app_id só existe quando o app foi gerado com o google-services.json.
        if (getResources().getIdentifier("google_app_id", "string", getPackageName()) != 0) {
            registerPlugin(AvisosDisponiveisPlugin.class);
        }

        // A tela local de "sem internet" (mobile/www) não recebe o Capacitor: a abertura precisa sair por aqui.
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                if (!url.startsWith("https://localhost/")) return;
                getBridge().callPluginMethod("SplashScreen", "hide", new PluginCall(null, "SplashScreen", PluginCall.CALLBACK_ID_DANGLING, "hide", new JSObject()) {
                    @Override
                    public void resolve() {}
                });
            }
        });

        super.onCreate(savedInstanceState);
    }
}
