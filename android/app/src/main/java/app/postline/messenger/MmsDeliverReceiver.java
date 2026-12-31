package app.postline.messenger;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Required stub receiver so Android allows Postline to be selected as the Default SMS app.
 */
public class MmsDeliverReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        // MMS handling planned in a future phase.
    }
}
