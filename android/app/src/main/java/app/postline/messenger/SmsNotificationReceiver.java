package app.postline.messenger;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.HashMap;
import java.util.Map;

/**
 * Manifest-registered receiver that shows high-priority SMS notifications even when
 * Postline is backgrounded or closed and is not currently set as the Default SMS app.
 * When Postline IS the Default SMS app, SmsDeliverReceiver handles notifications directly.
 */
public class SmsNotificationReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) {
            return;
        }
        if (PostlineNotificationHelper.isDefaultSmsApp(context)) {
            return;
        }
        SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (messages == null || messages.length == 0) return;

        Map<String, StringBuilder> bodies = new HashMap<>();
        Map<String, Long> timestamps = new HashMap<>();
        for (SmsMessage msg : messages) {
            String sender = msg.getDisplayOriginatingAddress();
            if (sender == null || sender.trim().isEmpty()) sender = "Unknown";
            StringBuilder sb = bodies.get(sender);
            if (sb == null) {
                sb = new StringBuilder();
                bodies.put(sender, sb);
                timestamps.put(sender, msg.getTimestampMillis());
            }
            if (msg.getMessageBody() != null) {
                sb.append(msg.getMessageBody());
            }
        }

        for (Map.Entry<String, StringBuilder> entry : bodies.entrySet()) {
            String sender = entry.getKey();
            String body = entry.getValue().toString();
            long ts = timestamps.getOrDefault(sender, System.currentTimeMillis());
            if (!PostlineSmsPlugin.isActivelyViewingSender(sender)) {
                PostlineNotificationHelper.showMessageNotification(
                    context,
                    null,
                    sender,
                    body,
                    "sms",
                    ts,
                    false
                );
            }
        }
    }
}
