package app.postline.messenger;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

/**
 * Required receiver so Android allows Postline to be selected as the Default SMS app.
 */
public class SmsDeliverReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_DELIVER_ACTION.equals(intent.getAction())) {
            return;
        }
        SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (messages == null || messages.length == 0) return;

        StringBuilder body = new StringBuilder();
        String address = messages[0].getDisplayOriginatingAddress();
        long timestamp = messages[0].getTimestampMillis();
        for (SmsMessage msg : messages) {
            if (msg.getMessageBody() != null) {
                body.append(msg.getMessageBody());
            }
        }
        PostlineSmsPlugin.emitIncomingFromDeliver(
            address != null ? address : "Unknown",
            body.toString(),
            timestamp
        );
    }
}
