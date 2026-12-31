package app.postline.messenger;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private OnBackPressedCallback backPressedCallback;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PostlineSmsPlugin.class);
        registerPlugin(PostlineCallsPlugin.class);
        super.onCreate(savedInstanceState);

        backPressedCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    finishOrDelegateBack();
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){try{return Boolean(window.__postlineHandleBack && window.__postlineHandleBack());}catch(e){return false;}})()",
                    value -> {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                            return;
                        }
                        finishOrDelegateBack();
                    }
                );
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backPressedCallback);
    }

    private void finishOrDelegateBack() {
        runOnUiThread(() -> {
            if (backPressedCallback != null) {
                backPressedCallback.setEnabled(false);
            }
            getOnBackPressedDispatcher().onBackPressed();
            if (backPressedCallback != null) {
                backPressedCallback.setEnabled(true);
            }
        });
    }
}
