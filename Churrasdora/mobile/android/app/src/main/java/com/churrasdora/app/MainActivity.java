package com.churrasdora.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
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
