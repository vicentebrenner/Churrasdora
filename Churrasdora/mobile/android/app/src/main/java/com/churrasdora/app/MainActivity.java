package com.churrasdora.app;

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Verifica se a tela é menor que 600dp (smartphone/celular)
        boolean isTablet = getResources().getConfiguration().smallestScreenWidthDp >= 600;

        if (!isTablet) {
            // Trava na vertical apenas em celulares
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        } else {
            // Permite rotação livre em tablets, TVs, Chromebooks, etc.
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }
}
