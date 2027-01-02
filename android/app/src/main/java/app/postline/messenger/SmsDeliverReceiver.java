package app.postline.messenger;

import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

/**
 * Required receiver so Android allows Postline to be selected as the Default SMS app.
 * Writes incoming SMS to the system SMS database when Postline holds ROLE_SMS and
 * forwards the message live to the WebView.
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
        String safeAddress = address != null ? address : "Unknown";
        String fullBody = body.toString();

        try {
            ContentValues values = new ContentValues();
            values.put(Telephony.Sms.ADDRESS, safeAddress);
            values.put(Telephony.Sms.BODY, fullBody);
            values.put(Telephony.Sms.DATE, timestamp);
            values.put(Telephony.Sms.READ, 0);
            values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_INBOX);
            context.getContentResolver().insert(Telephony.Sms.Inbox.CONTENT_URI, values);
        } catch (Exception ignored) {
            // Only the Default SMS app has write access to Telephony.Sms.Inbox
        }

        if (!PostlineSmsPlugin.isActivelyViewingSender(safeAddress)) {
            PostlineNotificationHelper.showMessageNotification(
                context,
                null,
                safeAddress,
                fullBody,
                "sms",
                timestamp,
                false
            );
        }

        PostlineSmsPlugin.emitIncomingFromDeliver(safeAddress, fullBody, timestamp);
    }
}
