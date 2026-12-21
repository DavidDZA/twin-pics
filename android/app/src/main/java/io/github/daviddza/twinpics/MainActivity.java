package io.github.daviddza.twinpics;

import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.ServerPath;
import java.io.File;
import java.util.HashMap;
import java.util.Map;

/**
 * L'appli Android : l'interface (dist/, la même que le site) dans une WebView, et les fonctions du téléphone : galerie
 * (GalleryPlugin), modèles (ModelsPlugin), interface mise à jour depuis le site (WebUpdatePlugin).
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(GalleryPlugin.class);
        registerPlugin(ModelsPlugin.class);
        registerPlugin(WebUpdatePlugin.class);
        File web = WebUpdatePlugin.start(this);
        if (web != null) bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.BASE_PATH, web.getPath()));
        super.onCreate(savedInstanceState);
        if (bridge == null) return; // Pas de WebView sur l'appareil.

        paintBackground();
        bridge.setWebViewClient(new Client(bridge));
        // Analyse en arrière-plan (0.13.2) : la page (son processus de rendu) garde la priorité de l'appli, même cachée ;
        // avec le service au premier plan (AnalysisService), Android ne la ralentit ni ne la ferme.
        bridge.getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);

        // Bouton Retour : la page ferme ce qui est ouvert (src/core/back.ts) ; sinon, l'appli passe en arrière-plan.
        OnBackPressedCallback back = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                bridge.getWebView().evaluateJavascript("!!(window.twinPicsBack && window.twinPicsBack())", handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        };
        getOnBackPressedDispatcher().addCallback(this, back);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (bridge != null) paintBackground();
    }

    /** Fond de la fenêtre (sous les barres d'Android) et de la page avant son affichage : clair ou sombre. */
    private void paintBackground() {
        int color = ContextCompat.getColor(this, R.color.window);
        getWindow().getDecorView().setBackgroundColor(color);
        bridge.getWebView().setBackgroundColor(color);
    }

    private class Client extends BridgeWebViewClient {

        Client(Bridge bridge) {
            super(bridge);
        }

        /** Les photos : https://localhost/_photo/numéro, lues dans la galerie. */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            WebResourceResponse photo = Gallery.photo(MainActivity.this, request.getUrl());
            return isolate(photo != null ? photo : super.shouldInterceptRequest(view, request));
        }

        /**
         * Essai de la 0.12.4 : page « isolée » (COOP + COEP), seule façon pour ONNX Runtime Web de calculer sur plusieurs
         * cœurs. Les sources de 2020 disent que la WebView l'ignore ; le téléphone simulé dit ce qu'il en est
         * (crossOriginIsolated, e2e-android). Sans effet si la WebView l'ignore. Les modèles viennent de Hugging Face en
         * CORS : permis par require-corp.
         */
        private WebResourceResponse isolate(WebResourceResponse res) {
            if (res == null) return null;
            Map<String, String> headers = new HashMap<>();
            if (res.getResponseHeaders() != null) headers.putAll(res.getResponseHeaders());
            headers.put("Cross-Origin-Opener-Policy", "same-origin");
            headers.put("Cross-Origin-Embedder-Policy", "require-corp");
            res.setResponseHeaders(headers);
            return res;
        }

        /** Page fermée par Android (mémoire) : on la rouvre au lieu de planter ; ce qui est analysé est en base. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }
}
