package app.postline.messenger;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Telephony;
import android.telephony.SmsManager;
import android.widget.Toast;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;

import java.util.ArrayList;

/**
 * Handles inline notification actions from the Android shade:
 * Copy OTP, Mark as read, and Direct Inline Reply for SMS messages.
 */
public class NotificationActionReceiver extends BroadcastReceiver {
    public static final String ACTION_MARK_READ = "app.postline.messenger.ACTION_MARK_READ";
    public static final String ACTION_COPY_OTP = "app.postline.messenger.ACTION_COPY_OTP";
    public static final String ACTION_INLINE_REPLY = "app.postline.messenger.ACTION_INLINE_REPLY";

    public static final String KEY_TEXT_REPLY = "postline_key_text_reply";
    public static final String EXTRA_SENDER_HANDLE = "postline_action_sender_handle";
    public static final String EXTRA_CHANNEL = "postline_action_channel";
    public static final String EXTRA_NOTIF_ID = "postline_action_notif_id";
    public static final String EXTRA_OTP_CODE = "postline_action_otp_code";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        String senderHandle = intent.getStringExtra(EXTRA_SENDER_HANDLE);
        String channel = intent.getStringExtra(EXTRA_CHANNEL);
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);

        if (ACTION_COPY_OTP.equals(action)) {
            String otpCode = intent.getStringExtra(EXTRA_OTP_CODE);
            if (otpCode != null && !otpCode.trim().isEmpty()) {
                ClipboardManager cm = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    ClipData clip = ClipData.newPlainText("OTP Code", otpCode.trim());
                    cm.setPrimaryClip(clip);
                }
                Toast.makeText(context, "Copied OTP " + otpCode.trim(), Toast.LENGTH_SHORT).show();
            }
            if (notifId >= 0) {
                NotificationManagerCompat.from(context).cancel(notifId);
            }
            if (senderHandle != null && !senderHandle.trim().isEmpty()) {
                PostlineSmsPlugin.handleNotificationMarkRead(senderHandle, channel != null ? channel : "sms");
            }
            return;
        }

        if (ACTION_MARK_READ.equals(action)) {
            if (notifId >= 0) {
                NotificationManagerCompat.from(context).cancel(notifId);
            }
            if (senderHandle != null && !senderHandle.trim().isEmpty()) {
                markSmsReadInProvider(context, senderHandle);
                PostlineSmsPlugin.handleNotificationMarkRead(senderHandle, channel != null ? channel : "sms");
            }
            return;
        }

        if (ACTION_INLINE_REPLY.equals(action)) {
            Bundle remoteInput = RemoteInput.getResultsFromIntent(intent);
            CharSequence replyChars = remoteInput != null ? remoteInput.getCharSequence(KEY_TEXT_REPLY) : null;
            String replyText = replyChars != null ? replyChars.toString().trim() : "";

            if (replyText.isEmpty() || senderHandle == null || senderHandle.trim().isEmpty()) {
                return;
            }

            String resolvedChannel = channel != null ? channel : "sms";
            boolean sent = false;
            if ("sms".equalsIgnoreCase(resolvedChannel)) {
                sent = sendSmsReply(context, senderHandle.trim(), replyText);
            }

            if (sent) {
                markSmsReadInProvider(context, senderHandle);
                Toast.makeText(context, "Reply sent", Toast.LENGTH_SHORT).show();
                PostlineSmsPlugin.handleNotificationInlineReply(senderHandle, resolvedChannel, replyText);
            } else if ("chat".equalsIgnoreCase(resolvedChannel)) {
                PostlineSmsPlugin.handleNotificationInlineReply(senderHandle, resolvedChannel, replyText);
            } else {
                Toast.makeText(context, "Could not send reply — open Postline", Toast.LENGTH_SHORT).show();
            }

            if (notifId >= 0) {
                NotificationManagerCompat.from(context).cancel(notifId);
            }
        }
    }

    private void markSmsReadInProvider(Context context, String address) {
        if (!PostlineNotificationHelper.isDefaultSmsApp(context)) return;
        try {
            ContentValues values = new ContentValues();
            values.put(Telephony.Sms.READ, 1);
            values.put(Telephony.Sms.SEEN, 1);
            context.getContentResolver().update(
                Telephony.Sms.CONTENT_URI,
                values,
                Telephony.Sms.ADDRESS + " = ? AND " + Telephony.Sms.READ + " = 0",
                new String[] { address.trim() }
            );
        } catch (Exception ignored) {
            // Provider update unavailable
        }
    }

    private boolean sendSmsReply(Context context, String phoneNumber, String text) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS)
            != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        try {
            SmsManager smsManager;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                smsManager = context.getSystemService(SmsManager.class);
            } else {
                smsManager = SmsManager.getDefault();
            }
            if (smsManager == null) return false;
            ArrayList<String> parts = smsManager.divideMessage(text);
            if (parts.size() > 1) {
                smsManager.sendMultipartTextMessage(phoneNumber, null, parts, null, null);
            } else {
                smsManager.sendTextMessage(phoneNumber, null, text, null, null);
            }
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
