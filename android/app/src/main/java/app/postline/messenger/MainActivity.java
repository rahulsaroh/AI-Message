package app.postline.messenger;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PostlineSmsPlugin.class);
        registerPlugin(PostlineCallsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
