package app.postline.messenger;

import android.Manifest;
import android.app.Activity;
import android.app.role.RoleManager;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.ContentObserver;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract;
import android.provider.Telephony;
import android.telephony.SmsManager;
import android.telephony.SmsMessage;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;

import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "PostlineSms",
    permissions = {
        @Permission(
            alias = "sms",
            strings = {
                Manifest.permission.READ_SMS,
                Manifest.permission.RECEIVE_SMS,
                Manifest.permission.SEND_SMS
            }
        ),
        @Permission(
            alias = "contacts",
            strings = { Manifest.permission.READ_CONTACTS }
        ),
        @Permission(
            alias = "phone",
            strings = { Manifest.permission.READ_PHONE_STATE }
        ),
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class PostlineSmsPlugin extends Plugin {
    private static PostlineSmsPlugin activeInstance;
    private static volatile boolean appInForeground = false;
    private static volatile String activeSenderKey = null;
    private static volatile String pendingOpenSender = null;
    private static volatile String pendingOpenChannel = null;
    private BroadcastReceiver smsReceiver;
    private ContentObserver inboxObserver;
    private final ExecutorService smsExecutor = Executors.newSingleThreadExecutor();
    private final Map<String, String> contactCache = new HashMap<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable notifyInboxChangedRunnable = () -> {
        JSObject payload = new JSObject();
        payload.put("timestamp", System.currentTimeMillis());
        notifyListeners("smsInboxChanged", payload, true);
    };

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        appInForeground = true;
        PostlineNotificationHelper.ensureChannels(getContext());
        registerIncomingReceiver();
        ensureInboxObserver();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        appInForeground = true;
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            ensureInboxObserver();
            mainHandler.removeCallbacks(notifyInboxChangedRunnable);
            mainHandler.post(notifyInboxChangedRunnable);
        }
    }

    @Override
    protected void handleOnPause() {
        appInForeground = false;
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        appInForeground = false;
        if (activeInstance == this) {
            activeInstance = null;
        }
        mainHandler.removeCallbacks(notifyInboxChangedRunnable);
        if (inboxObserver != null) {
            try {
                getContext().getContentResolver().unregisterContentObserver(inboxObserver);
            } catch (Exception ignored) {
                // Already unregistered
            }
            inboxObserver = null;
        }
        if (smsReceiver != null) {
            try {
                getContext().unregisterReceiver(smsReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered
            }
            smsReceiver = null;
        }
        smsExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private void ensureInboxObserver() {
        if (inboxObserver != null) return;
        if (getPermissionState("sms") != PermissionState.GRANTED) return;
        inboxObserver = new ContentObserver(mainHandler) {
            @Override
            public void onChange(boolean selfChange) {
                super.onChange(selfChange);
                mainHandler.removeCallbacks(notifyInboxChangedRunnable);
                mainHandler.postDelayed(notifyInboxChangedRunnable, 250);
            }
        };
        try {
            getContext().getContentResolver().registerContentObserver(
                Telephony.Sms.CONTENT_URI,
                true,
                inboxObserver
            );
        } catch (SecurityException ignored) {
            inboxObserver = null;
        }
    }

    static boolean isActivelyViewingSender(String address) {
        if (!appInForeground || activeSenderKey == null || address == null) return false;
        return activeSenderKey.equals(PostlineNotificationHelper.normalizeKey(address));
    }

    static void handleNotificationTap(String senderHandle, String channel) {
        pendingOpenSender = senderHandle;
        pendingOpenChannel = channel;
        PostlineSmsPlugin instance = activeInstance;
        if (instance != null) {
            JSObject payload = new JSObject();
            payload.put("senderHandle", senderHandle);
            payload.put("channel", channel != null ? channel : "sms");
            instance.notifyListeners("notificationTapped", payload, true);
        }
    }

    static void handleNotificationMarkRead(String senderHandle, String channel) {
        PostlineSmsPlugin instance = activeInstance;
        if (instance != null) {
            JSObject payload = new JSObject();
            payload.put("senderHandle", senderHandle);
            payload.put("channel", channel != null ? channel : "sms");
            instance.notifyListeners("notificationMarkedRead", payload, true);
        }
    }

    static void handleNotificationInlineReply(String senderHandle, String channel, String text) {
        PostlineSmsPlugin instance = activeInstance;
        if (instance != null) {
            JSObject payload = new JSObject();
            payload.put("senderHandle", senderHandle);
            payload.put("channel", channel != null ? channel : "sms");
            payload.put("text", text);
            instance.notifyListeners("notificationInlineReply", payload, true);
        }
    }

    static void emitIncomingFromDeliver(String address, String body, long timestamp) {
        PostlineSmsPlugin instance = activeInstance;
        if (instance == null) return;
        String resolvedName = instance.resolveContactName(address);
        if (!isActivelyViewingSender(address)) {
            PostlineNotificationHelper.showMessageNotification(
                instance.getContext(),
                resolvedName,
                address,
                body,
                "sms",
                timestamp,
                false
            );
        }
        JSObject payload = new JSObject();
        payload.put("id", "sms-live-" + timestamp + "-" + Math.abs((address + body).hashCode()));
        payload.put("address", address);
        payload.put("contactName", resolvedName);
        payload.put("body", body);
        payload.put("timestamp", timestamp);
        payload.put("direction", "incoming");
        instance.notifyListeners("smsReceived", payload, true);
    }

    private void registerIncomingReceiver() {
        if (smsReceiver != null) return;
        smsReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) {
                    return;
                }
                SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
                if (messages == null || messages.length == 0) return;

                Map<String, StringBuilder> groupedBodies = new HashMap<>();
                Map<String, Long> groupedTimestamps = new HashMap<>();
                for (SmsMessage msg : messages) {
                    String sender = msg.getDisplayOriginatingAddress();
                    if (sender == null || sender.isEmpty()) sender = "Unknown";
                    StringBuilder sb = groupedBodies.get(sender);
                    if (sb == null) {
                        sb = new StringBuilder();
                        groupedBodies.put(sender, sb);
                        groupedTimestamps.put(sender, msg.getTimestampMillis());
                    }
                    sb.append(msg.getMessageBody() != null ? msg.getMessageBody() : "");
                }

                for (Map.Entry<String, StringBuilder> entry : groupedBodies.entrySet()) {
                    String sender = entry.getKey();
                    String body = entry.getValue().toString();
                    long ts = groupedTimestamps.getOrDefault(sender, System.currentTimeMillis());
                    emitIncomingFromDeliver(sender, body, ts);
                }
            }
        };

        IntentFilter filter = new IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION);
        ContextCompat.registerReceiver(
            getContext(),
            smsReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED
        );
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("sms", getPermissionState("sms").toString());
        result.put("contacts", getPermissionState("contacts").toString());
        result.put("isDefaultSmsApp", checkIsDefaultSmsApp());
        call.resolve(result);
    }

    @PluginMethod
    public void requestSmsPermissions(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            if (getPermissionState("contacts") != PermissionState.GRANTED) {
                requestPermissionForAlias("contacts", call, "permissionsCallback");
                return;
            }
            getPermissionStatus(call);
            return;
        }
        requestPermissionForAliases(new String[] { "sms", "contacts" }, call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        ensureInboxObserver();
        getPermissionStatus(call);
    }

    private JSObject buildNotificationStatus() {
        boolean systemEnabled = NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        String state;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState perm = getPermissionState("notifications");
            if (perm == PermissionState.GRANTED) {
                state = systemEnabled ? "granted" : "denied";
            } else if (perm == PermissionState.DENIED) {
                state = "denied";
            } else {
                state = "default";
            }
        } else {
            state = systemEnabled ? "granted" : "denied";
        }
        JSObject res = new JSObject();
        res.put("state", state);
        res.put("enabledInSystem", systemEnabled);
        return res;
    }

    @PluginMethod
    public void getNotificationPermissionStatus(PluginCall call) {
        call.resolve(buildNotificationStatus());
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        PostlineNotificationHelper.ensureChannels(getContext());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
                return;
            }
        }
        call.resolve(buildNotificationStatus());
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        call.resolve(buildNotificationStatus());
    }

    @PluginMethod
    public void showMessageNotification(PluginCall call) {
        String senderName = call.getString("senderName", "");
        String senderHandle = call.getString("senderHandle", "Postline");
        String body = call.getString("body", "New message");
        String channel = call.getString("channel", "chat");
        Long timestamp = call.getLong("timestamp", System.currentTimeMillis());
        Boolean skipDedup = call.getBoolean("skipDedup", false);
        PostlineNotificationHelper.showMessageNotification(
            getContext(),
            senderName,
            senderHandle,
            body,
            channel,
            timestamp != null ? timestamp : System.currentTimeMillis(),
            Boolean.TRUE.equals(skipDedup)
        );
        JSObject res = new JSObject();
        res.put("shown", PostlineNotificationHelper.canPostNotifications(getContext()));
        call.resolve(res);
    }

    @PluginMethod
    public void clearNotification(PluginCall call) {
        String senderHandle = call.getString("senderHandle", "");
        PostlineNotificationHelper.clearNotificationForSender(getContext(), senderHandle);
        call.resolve();
    }

    @PluginMethod
    public void setActiveConversation(PluginCall call) {
        String senderHandle = call.getString("senderHandle");
        Boolean visible = call.getBoolean("visible", true);
        appInForeground = Boolean.TRUE.equals(visible);
        if (senderHandle != null && !senderHandle.trim().isEmpty()) {
            activeSenderKey = PostlineNotificationHelper.normalizeKey(senderHandle);
        } else {
            activeSenderKey = null;
        }
        call.resolve();
    }

    @PluginMethod
    public void consumePendingNotificationTap(PluginCall call) {
        JSObject res = new JSObject();
        if (pendingOpenSender != null && !pendingOpenSender.trim().isEmpty()) {
            res.put("senderHandle", pendingOpenSender);
            res.put("channel", pendingOpenChannel != null ? pendingOpenChannel : "sms");
            pendingOpenSender = null;
            pendingOpenChannel = null;
        }
        call.resolve(res);
    }

    @PluginMethod
    public void isDefaultSmsApp(PluginCall call) {
        JSObject result = new JSObject();
        result.put("isDefault", checkIsDefaultSmsApp());
        call.resolve(result);
    }

    private boolean checkIsDefaultSmsApp() {
        String pkg = getContext().getPackageName();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            RoleManager roleManager = getContext().getSystemService(RoleManager.class);
            if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) {
                return roleManager.isRoleHeld(RoleManager.ROLE_SMS);
            }
        }
        String defaultPkg = Telephony.Sms.getDefaultSmsPackage(getContext());
        return pkg.equals(defaultPkg);
    }

    @PluginMethod
    public void requestDefaultSmsRole(PluginCall call) {
        if (checkIsDefaultSmsApp()) {
            JSObject res = new JSObject();
            res.put("isDefault", true);
            call.resolve(res);
            return;
        }
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            RoleManager roleManager = getContext().getSystemService(RoleManager.class);
            if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) {
                intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_SMS);
                startActivityForResult(call, intent, "defaultSmsRoleCallback");
                return;
            }
        }
        intent = new Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT);
        intent.putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, getContext().getPackageName());
        startActivityForResult(call, intent, "defaultSmsRoleCallback");
    }

    @ActivityCallback
    private void defaultSmsRoleCallback(PluginCall call, ActivityResult result) {
        JSObject res = new JSObject();
        res.put("isDefault", checkIsDefaultSmsApp());
        res.put("resultCode", result != null ? result.getResultCode() : Activity.RESULT_CANCELED);
        call.resolve(res);
    }

    @PluginMethod
    public void readInbox(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("SMS permission not granted. Call requestSmsPermissions first.");
            return;
        }

        int requestedLimit = call.getInt("limit", 500);
        int requestedOffset = call.getInt("offset", 0);
        final int offset = Math.max(0, requestedOffset);
        final int limit = requestedLimit <= 0 ? Integer.MAX_VALUE : Math.min(requestedLimit, 2000);

        smsExecutor.execute(() -> {
            if (offset == 0) {
                synchronized (contactCache) {
                    contactCache.clear();
                }
            }

            JSArray list = new JSArray();
            ContentResolver resolver = getContext().getContentResolver();
            String[] projection = new String[] {
                Telephony.Sms._ID,
                Telephony.Sms.THREAD_ID,
                Telephony.Sms.ADDRESS,
                Telephony.Sms.BODY,
                Telephony.Sms.DATE,
                Telephony.Sms.TYPE,
                Telephony.Sms.READ,
                Telephony.Sms.SUBSCRIPTION_ID
            };
            String selection = Telephony.Sms.TYPE + " IN (?, ?, ?)";
            String[] selectionArgs = new String[] {
                String.valueOf(Telephony.Sms.MESSAGE_TYPE_INBOX),
                String.valueOf(Telephony.Sms.MESSAGE_TYPE_SENT),
                String.valueOf(Telephony.Sms.MESSAGE_TYPE_OUTBOX)
            };

            Cursor cursor = null;
            int total = 0;
            int count = 0;
            try {
                cursor = resolver.query(
                    Telephony.Sms.CONTENT_URI,
                    projection,
                    selection,
                    selectionArgs,
                    Telephony.Sms.DATE + " DESC"
                );
                if (cursor != null) {
                    total = cursor.getCount();
                    int idIdx = cursor.getColumnIndex(Telephony.Sms._ID);
                    int threadIdx = cursor.getColumnIndex(Telephony.Sms.THREAD_ID);
                    int addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS);
                    int bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY);
                    int dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE);
                    int typeIdx = cursor.getColumnIndex(Telephony.Sms.TYPE);
                    int readIdx = cursor.getColumnIndex(Telephony.Sms.READ);
                    int subIdx = cursor.getColumnIndex(Telephony.Sms.SUBSCRIPTION_ID);

                    if (offset < total && cursor.moveToPosition(offset)) {
                        do {
                            int type = typeIdx >= 0 ? cursor.getInt(typeIdx) : Telephony.Sms.MESSAGE_TYPE_INBOX;
                            String address = addrIdx >= 0 ? cursor.getString(addrIdx) : "Unknown";
                            if (address == null || address.trim().isEmpty()) address = "Unknown";

                            String contactName;
                            synchronized (contactCache) {
                                contactName = contactCache.get(address);
                            }
                            if (contactName == null) {
                                contactName = resolveContactName(address);
                                synchronized (contactCache) {
                                    contactCache.put(address, contactName != null ? contactName : "");
                                }
                            }

                            JSObject item = new JSObject();
                            item.put("id", idIdx >= 0 ? cursor.getString(idIdx) : String.valueOf(offset + count));
                            item.put("threadId", threadIdx >= 0 ? cursor.getString(threadIdx) : address);
                            item.put("address", address);
                            if (contactName != null && !contactName.isEmpty()) {
                                item.put("contactName", contactName);
                            }
                            item.put("body", bodyIdx >= 0 && cursor.getString(bodyIdx) != null ? cursor.getString(bodyIdx) : "");
                            item.put("timestamp", dateIdx >= 0 ? cursor.getLong(dateIdx) : System.currentTimeMillis());
                            item.put(
                                "direction",
                                (type == Telephony.Sms.MESSAGE_TYPE_SENT || type == Telephony.Sms.MESSAGE_TYPE_OUTBOX)
                                    ? "outgoing"
                                    : "incoming"
                            );
                            item.put("read", readIdx < 0 || cursor.getInt(readIdx) == 1);
                            if (subIdx >= 0 && !cursor.isNull(subIdx)) {
                                int subId = cursor.getInt(subIdx);
                                if (subId >= 0) {
                                    item.put("subId", subId);
                                }
                            }
                            list.put(item);
                            count++;
                        } while (count < limit && cursor.moveToNext());
                    }
                }
                JSObject result = new JSObject();
                result.put("messages", list);
                result.put("total", total);
                result.put("offset", offset);
                result.put("hasMore", (offset + count) < total);
                call.resolve(result);
            } catch (SecurityException se) {
                call.reject("Missing READ_SMS permission: " + se.getMessage(), se);
            } catch (Exception e) {
                call.reject("Failed to read SMS inbox: " + e.getMessage(), e);
            } finally {
                if (cursor != null) {
                    cursor.close();
                }
            }
        });
    }

    @PluginMethod
    public void sendSms(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("SMS permission not granted.");
            return;
        }
        String phoneNumber = call.getString("phoneNumber");
        String text = call.getString("text");
        if (phoneNumber == null || phoneNumber.trim().isEmpty()) {
            call.reject("Missing phoneNumber");
            return;
        }
        if (text == null || text.trim().isEmpty()) {
            call.reject("Missing message text");
            return;
        }

        Integer subscriptionId = call.getInt("subscriptionId");
        try {
            SmsManager smsManager;
            if (subscriptionId != null && subscriptionId >= 0) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    SmsManager base = getContext().getSystemService(SmsManager.class);
                    smsManager = base != null ? base.createForSubscriptionId(subscriptionId) : null;
                } else {
                    smsManager = SmsManager.getSmsManagerForSubscriptionId(subscriptionId);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                smsManager = getContext().getSystemService(SmsManager.class);
            } else {
                smsManager = SmsManager.getDefault();
            }
            if (smsManager == null) {
                call.reject("SmsManager is unavailable on this device.");
                return;
            }
            ArrayList<String> parts = smsManager.divideMessage(text);
            if (parts.size() > 1) {
                smsManager.sendMultipartTextMessage(phoneNumber.trim(), null, parts, null, null);
            } else {
                smsManager.sendTextMessage(phoneNumber.trim(), null, text, null, null);
            }
            JSObject res = new JSObject();
            res.put("sent", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to send SMS: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void getSimSubscriptions(PluginCall call) {
        JSArray sims = new JSArray();
        try {
            if (getPermissionState("phone") == PermissionState.GRANTED) {
                SubscriptionManager sm = (SubscriptionManager) getContext().getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
                if (sm != null) {
                    List<SubscriptionInfo> list = sm.getActiveSubscriptionInfoList();
                    if (list != null) {
                        for (SubscriptionInfo info : list) {
                            JSObject item = new JSObject();
                            item.put("subscriptionId", info.getSubscriptionId());
                            item.put("slotIndex", info.getSimSlotIndex());
                            CharSequence display = info.getDisplayName();
                            CharSequence carrier = info.getCarrierName();
                            item.put("displayName", display != null ? display.toString() : ("SIM " + (info.getSimSlotIndex() + 1)));
                            item.put("carrierName", carrier != null ? carrier.toString() : "Carrier");
                            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                                String num = info.getNumber();
                                if (num != null && !num.trim().isEmpty()) {
                                    item.put("phoneNumber", num.trim());
                                }
                            }
                            sims.put(item);
                        }
                    }
                }
            }
        } catch (SecurityException ignored) {
            // Optional READ_PHONE_STATE permission not granted
        } catch (Exception ignored) {
            // Gracefully return empty list on single-SIM/emulator devices
        }
        JSObject result = new JSObject();
        result.put("sims", sims);
        call.resolve(result);
    }

    @PluginMethod
    public void deleteSmsThread(PluginCall call) {
        if (!checkIsDefaultSmsApp()) {
            JSObject res = new JSObject();
            res.put("deleted", 0);
            call.resolve(res);
            return;
        }
        String address = call.getString("address");
        if (address == null || address.trim().isEmpty()) {
            JSObject res = new JSObject();
            res.put("deleted", 0);
            call.resolve(res);
            return;
        }
        int deleted = 0;
        try {
            deleted = getContext().getContentResolver().delete(
                Telephony.Sms.CONTENT_URI,
                Telephony.Sms.ADDRESS + " = ?",
                new String[] { address.trim() }
            );
        } catch (Exception ignored) {
            deleted = 0;
        }
        JSObject res = new JSObject();
        res.put("deleted", deleted);
        call.resolve(res);
    }

    @PluginMethod
    public void deleteSmsMessage(PluginCall call) {
        if (!checkIsDefaultSmsApp()) {
            JSObject res = new JSObject();
            res.put("deleted", 0);
            call.resolve(res);
            return;
        }
        String id = call.getString("id");
        if (id == null || !id.trim().matches("\\d+")) {
            JSObject res = new JSObject();
            res.put("deleted", 0);
            call.resolve(res);
            return;
        }
        int deleted = 0;
        try {
            deleted = getContext().getContentResolver().delete(
                Telephony.Sms.CONTENT_URI,
                Telephony.Sms._ID + " = ?",
                new String[] { id.trim() }
            );
        } catch (Exception ignored) {
            deleted = 0;
        }
        JSObject res = new JSObject();
        res.put("deleted", deleted);
        call.resolve(res);
    }

    @PluginMethod
    public void requestContactsPermission(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("contacts", call, "contactsPermissionCallback");
    }

    @PermissionCallback
    private void contactsPermissionCallback(PluginCall call) {
        JSObject res = new JSObject();
        res.put("granted", getPermissionState("contacts") == PermissionState.GRANTED);
        call.resolve(res);
    }

    @PluginMethod
    public void readContacts(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("Contacts permission not granted. Call requestContactsPermission first.");
            return;
        }

        smsExecutor.execute(() -> {
            JSArray list = new JSArray();
            Map<String, Boolean> seenDigits = new HashMap<>();
            Cursor cursor = null;
            try {
                cursor = getContext().getContentResolver().query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[] {
                        ContactsContract.CommonDataKinds.Phone._ID,
                        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                        ContactsContract.CommonDataKinds.Phone.NUMBER
                    },
                    null,
                    null,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
                );
                if (cursor != null) {
                    int idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone._ID);
                    int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                    int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                    while (cursor.moveToNext()) {
                        String rawPhone = numIdx >= 0 ? cursor.getString(numIdx) : "";
                        if (rawPhone == null) continue;
                        String phone = rawPhone.trim();
                        if (phone.isEmpty()) continue;
                        String digits = phone.replaceAll("\\D", "");
                        if (digits.length() < 7) continue;
                        String dedupKey = digits.length() > 10 ? digits.substring(digits.length() - 10) : digits;
                        if (seenDigits.containsKey(dedupKey)) continue;
                        seenDigits.put(dedupKey, Boolean.TRUE);

                        String displayName = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                        if (displayName == null || displayName.trim().isEmpty()) {
                            displayName = phone;
                        }

                        JSObject item = new JSObject();
                        item.put("id", idIdx >= 0 ? cursor.getString(idIdx) : dedupKey);
                        item.put("name", displayName.trim());
                        item.put("phone", phone);
                        list.put(item);
                    }
                }
                JSObject result = new JSObject();
                result.put("contacts", list);
                call.resolve(result);
            } catch (SecurityException se) {
                call.reject("Missing READ_CONTACTS permission: " + se.getMessage(), se);
            } catch (Exception e) {
                call.reject("Failed to read device contacts: " + e.getMessage(), e);
            } finally {
                if (cursor != null) {
                    cursor.close();
                }
            }
        });
    }

    private String resolveContactName(String address) {
        if (address == null || address.trim().isEmpty()) return "";
        if (getPermissionState("contacts") != PermissionState.GRANTED) return "";
        Cursor c = null;
        try {
            Uri uri = Uri.withAppendedPath(
                ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                Uri.encode(address)
            );
            c = getContext().getContentResolver().query(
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
                    return name != null ? name : "";
                }
            }
        } catch (Exception ignored) {
            // Fall back to sender address
        } finally {
            if (c != null) c.close();
        }
        return "";
    }
}
