package com.churrasdora.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;

// Implementa a interface marcadora exigida pelo @capgo/capacitor-social-login (card #57) --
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

        super.onCreate(savedInstanceState);
    }
}
