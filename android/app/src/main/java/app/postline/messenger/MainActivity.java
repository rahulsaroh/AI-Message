package app.postline.messenger;

import android.content.Intent;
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

        PostlineNotificationHelper.ensureChannels(this);
        handleNotificationIntent(getIntent());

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

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotificationIntent(intent);
    }

    private void handleNotificationIntent(Intent intent) {
        if (intent == null) return;
        String sender = intent.getStringExtra(PostlineNotificationHelper.EXTRA_OPEN_SENDER);
        if (sender != null && !sender.trim().isEmpty()) {
            String channel = intent.getStringExtra(PostlineNotificationHelper.EXTRA_OPEN_CHANNEL);
            PostlineSmsPlugin.handleNotificationTap(sender, channel != null ? channel : "sms");
            intent.removeExtra(PostlineNotificationHelper.EXTRA_OPEN_SENDER);
            intent.removeExtra(PostlineNotificationHelper.EXTRA_OPEN_CHANNEL);
        }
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
