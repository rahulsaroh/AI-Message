package app.postline.messenger;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.role.RoleManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract;
import android.provider.Telephony;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;

import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Posts high-priority Android notification bar + heads-up popup alerts for incoming
 * SMS and Postline internet chat messages, with deduplication, inline reply,
 * one-tap Copy OTP, Mark as read, grouping, and tap-to-open extras.
 */
public final class PostlineNotificationHelper {
    public static final String CHANNEL_MESSAGES = "postline_messages";
    public static final String CHANNEL_CALLS = "postline_calls";
    public static final String EXTRA_OPEN_SENDER = "postline_open_sender";
    public static final String EXTRA_OPEN_CHANNEL = "postline_open_channel";

    private static final String GROUP_KEY_MESSAGES = "app.postline.messenger.MESSAGES";
    private static final int SUMMARY_NOTIFICATION_ID = 900;
    private static final int POSTLINE_TEAL = 0xFF0F766E;
    private static final long DEDUP_WINDOW_MS = 8000L;
    private static final int MAX_DEDUP_ENTRIES = 60;
    private static final Map<String, Long> recentNotifications = new LinkedHashMap<>();
    private static final Pattern OTP_CONTEXT_PATTERN = Pattern.compile(
        "(?i)\\b(otp|code|verification|passcode|pin|login|sign[- ]?in|one[- ]?time)\\b"
    );
    private static final Pattern OTP_DIGITS_PATTERN = Pattern.compile("\\b(\\d{4,8})\\b");

    private PostlineNotificationHelper() {}

    public static String extractOtpCode(String body) {
        if (body == null || body.trim().isEmpty()) return null;
        if (!OTP_CONTEXT_PATTERN.matcher(body).find()) return null;
        Matcher m = OTP_DIGITS_PATTERN.matcher(body);
        if (m.find()) {
            return m.group(1);
        }
        return null;
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context == null) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes audioAttrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        if (manager.getNotificationChannel(CHANNEL_MESSAGES) == null) {
            NotificationChannel messages = new NotificationChannel(
                CHANNEL_MESSAGES,
                "Messages",
                NotificationManager.IMPORTANCE_HIGH
            );
            messages.setDescription("Incoming SMS and Postline chat notifications");
            messages.enableVibration(true);
            messages.setVibrationPattern(new long[] { 0, 180, 100, 180 });
            messages.setShowBadge(true);
            messages.setLockscreenVisibility(NotificationCompat.VISIBILITY_PRIVATE);
            if (soundUri != null) {
                messages.setSound(soundUri, audioAttrs);
            }
            manager.createNotificationChannel(messages);
        }

        if (manager.getNotificationChannel(CHANNEL_CALLS) == null) {
            NotificationChannel calls = new NotificationChannel(
                CHANNEL_CALLS,
                "Incoming calls",
                NotificationManager.IMPORTANCE_HIGH
            );
            calls.setDescription("Audio and video call alerts");
            calls.enableVibration(true);
            calls.setShowBadge(true);
            manager.createNotificationChannel(calls);
        }
    }

    public static boolean isDefaultSmsApp(Context context) {
        if (context == null) return false;
        String pkg = context.getPackageName();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            RoleManager roleManager = context.getSystemService(RoleManager.class);
            if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) {
                return roleManager.isRoleHeld(RoleManager.ROLE_SMS);
            }
        }
        String defaultPkg = Telephony.Sms.getDefaultSmsPackage(context);
        return pkg.equals(defaultPkg);
    }

    public static boolean canPostNotifications(Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    public static String normalizeKey(String handle) {
        if (handle == null) return "unknown";
        String trimmed = handle.trim().toLowerCase();
        String digits = trimmed.replaceAll("\\D", "");
        if (digits.length() >= 10) {
            return digits.substring(digits.length() - 10);
        }
        return trimmed.isEmpty() ? "unknown" : trimmed;
    }

    private static synchronized boolean shouldSkipDuplicate(String senderKey, String body, long timestamp) {
        long now = System.currentTimeMillis();
        Iterator<Map.Entry<String, Long>> it = recentNotifications.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, Long> entry = it.next();
            if (now - entry.getValue() > DEDUP_WINDOW_MS) {
                it.remove();
            }
        }
        String safeBody = body == null ? "" : body.trim();
        long bucket = timestamp / 3000L;
        String dedupKey = senderKey + "|" + bucket + "|" + safeBody.hashCode();
        if (recentNotifications.containsKey(dedupKey)) {
            return true;
        }
        recentNotifications.put(dedupKey, now);
        while (recentNotifications.size() > MAX_DEDUP_ENTRIES) {
            Iterator<String> keyIt = recentNotifications.keySet().iterator();
            if (keyIt.hasNext()) {
                keyIt.next();
                keyIt.remove();
            }
        }
        return false;
    }

    private static int getNotificationIdForSender(String senderKey) {
        return (Math.abs(senderKey.hashCode()) % 100000) + 1000;
    }

    private static String lookupContactName(Context context, String address) {
        if (address == null || address.trim().isEmpty()) return "";
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS)
            != PackageManager.PERMISSION_GRANTED) {
            return "";
        }
        Cursor c = null;
        try {
            Uri uri = Uri.withAppendedPath(
                ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                Uri.encode(address)
            );
            c = context.getContentResolver().query(
                uri,
                new String[] { ContactsContract.PhoneLookup.DISPLAY_NAME },
                null,
                null,
                null
            );
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(ContactsContract.PhoneLookup.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = c.getString(idx);
                    return name != null ? name.trim() : "";
                }
            }
        } catch (Exception ignored) {
            // Fall back to sender address
        } finally {
            if (c != null) c.close();
        }
        return "";
    }

    public static void showMessageNotification(
        Context context,
        String senderName,
        String senderHandle,
        String body,
        String channel,
        long timestamp,
        boolean skipDedup
    ) {
        if (context == null) return;
        ensureChannels(context);
        if (!canPostNotifications(context)) return;

        String safeHandle = (senderHandle == null || senderHandle.trim().isEmpty())
            ? "Unknown"
            : senderHandle.trim();
        String senderKey = normalizeKey(safeHandle);
        String safeBody = (body == null || body.trim().isEmpty())
            ? "New message"
            : body.trim();

        if (!skipDedup && shouldSkipDuplicate(senderKey, safeBody, timestamp)) {
            return;
        }

        String displayTitle = (senderName != null && !senderName.trim().isEmpty())
            ? senderName.trim()
            : lookupContactName(context, safeHandle);
        if (displayTitle.isEmpty()) {
            displayTitle = safeHandle;
        }

        String normalizedChannel = "chat".equalsIgnoreCase(channel) ? "chat" : "sms";
        String subLabel = "chat".equals(normalizedChannel) ? "Chat" : "SMS";
        int notifId = getNotificationIdForSender(senderKey);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra(EXTRA_OPEN_SENDER, safeHandle);
        openIntent.putExtra(EXTRA_OPEN_CHANNEL, normalizedChannel);

        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            immutableFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            notifId,
            openIntent,
            immutableFlags
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_stat_postline)
            .setColor(POSTLINE_TEAL)
            .setContentTitle(displayTitle)
            .setContentText(safeBody)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
            .setSubText(subLabel)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setGroup(GROUP_KEY_MESSAGES)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setWhen(timestamp > 0 ? timestamp : System.currentTimeMillis())
            .setShowWhen(true)
            .setContentIntent(contentIntent);

        // One-tap Copy OTP button when message contains an OTP code
        String otpCode = extractOtpCode(safeBody);
        if (otpCode != null) {
            Intent copyIntent = new Intent(context, NotificationActionReceiver.class);
            copyIntent.setAction(NotificationActionReceiver.ACTION_COPY_OTP);
            copyIntent.putExtra(NotificationActionReceiver.EXTRA_SENDER_HANDLE, safeHandle);
            copyIntent.putExtra(NotificationActionReceiver.EXTRA_CHANNEL, normalizedChannel);
            copyIntent.putExtra(NotificationActionReceiver.EXTRA_NOTIF_ID, notifId);
            copyIntent.putExtra(NotificationActionReceiver.EXTRA_OTP_CODE, otpCode);
            PendingIntent copyPendingIntent = PendingIntent.getBroadcast(
                context,
                notifId + 200000,
                copyIntent,
                immutableFlags
            );
            builder.addAction(0, "Copy " + otpCode, copyPendingIntent);
        }

        // Mark as read button
        Intent readIntent = new Intent(context, NotificationActionReceiver.class);
        readIntent.setAction(NotificationActionReceiver.ACTION_MARK_READ);
        readIntent.putExtra(NotificationActionReceiver.EXTRA_SENDER_HANDLE, safeHandle);
        readIntent.putExtra(NotificationActionReceiver.EXTRA_CHANNEL, normalizedChannel);
        readIntent.putExtra(NotificationActionReceiver.EXTRA_NOTIF_ID, notifId);
        PendingIntent readPendingIntent = PendingIntent.getBroadcast(
            context,
            notifId + 100000,
            readIntent,
            immutableFlags
        );
        builder.addAction(0, "Mark as read", readPendingIntent);

        // Inline reply button (RemoteInput requires FLAG_MUTABLE on Android 12+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            RemoteInput remoteInput = new RemoteInput.Builder(NotificationActionReceiver.KEY_TEXT_REPLY)
                .setLabel("Reply")
                .build();
            Intent replyIntent = new Intent(context, NotificationActionReceiver.class);
            replyIntent.setAction(NotificationActionReceiver.ACTION_INLINE_REPLY);
            replyIntent.putExtra(NotificationActionReceiver.EXTRA_SENDER_HANDLE, safeHandle);
            replyIntent.putExtra(NotificationActionReceiver.EXTRA_CHANNEL, normalizedChannel);
            replyIntent.putExtra(NotificationActionReceiver.EXTRA_NOTIF_ID, notifId);
            int mutableFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                mutableFlags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent replyPendingIntent = PendingIntent.getBroadcast(
                context,
                notifId + 300000,
                replyIntent,
                mutableFlags
            );
            NotificationCompat.Action replyAction = new NotificationCompat.Action.Builder(
                0,
                "Reply",
                replyPendingIntent
            )
                .addRemoteInput(remoteInput)
                .setAllowGeneratedReplies(true)
                .build();
            builder.addAction(replyAction);
        }

        try {
            NotificationManagerCompat nm = NotificationManagerCompat.from(context);
            nm.notify(notifId, builder.build());

            Intent summaryOpen = new Intent(context, MainActivity.class);
            summaryOpen.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent summaryPi = PendingIntent.getActivity(
                context,
                SUMMARY_NOTIFICATION_ID,
                summaryOpen,
                immutableFlags
            );
            NotificationCompat.Builder summary = new NotificationCompat.Builder(context, CHANNEL_MESSAGES)
                .setSmallIcon(R.drawable.ic_stat_postline)
                .setColor(POSTLINE_TEAL)
                .setContentTitle("Postline")
                .setContentText("New messages")
                .setGroup(GROUP_KEY_MESSAGES)
                .setGroupSummary(true)
                .setAutoCancel(true)
                .setContentIntent(summaryPi);
            nm.notify(SUMMARY_NOTIFICATION_ID, summary.build());
        } catch (SecurityException ignored) {
            // Permission revoked concurrently
        }
    }

    public static void clearNotificationForSender(Context context, String senderHandle) {
        if (context == null || senderHandle == null || senderHandle.trim().isEmpty()) return;
        String senderKey = normalizeKey(senderHandle);
        NotificationManagerCompat.from(context).cancel(getNotificationIdForSender(senderKey));
    }
}
