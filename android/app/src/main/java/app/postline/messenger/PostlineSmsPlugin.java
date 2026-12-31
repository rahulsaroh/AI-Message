package app.postline.messenger;

import android.Manifest;
import android.app.Activity;
import android.app.role.RoleManager;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract;
import android.provider.Telephony;
import android.telephony.SmsManager;
import android.telephony.SmsMessage;

import androidx.activity.result.ActivityResult;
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
import java.util.Map;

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
        )
    }
)
public class PostlineSmsPlugin extends Plugin {
    private static PostlineSmsPlugin activeInstance;
    private BroadcastReceiver smsReceiver;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        registerIncomingReceiver();
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        if (smsReceiver != null) {
            try {
                getContext().unregisterReceiver(smsReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered
            }
            smsReceiver = null;
        }
        super.handleOnDestroy();
    }

    static void emitIncomingFromDeliver(String address, String body, long timestamp) {
        PostlineSmsPlugin instance = activeInstance;
        if (instance == null) return;
        JSObject payload = new JSObject();
        payload.put("id", "sms-live-" + timestamp + "-" + Math.abs((address + body).hashCode()));
        payload.put("address", address);
        payload.put("contactName", instance.resolveContactName(address));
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
        getPermissionStatus(call);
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

        int limit = call.getInt("limit", 150);
        if (limit < 1) limit = 150;
        if (limit > 500) limit = 500;

        JSArray list = new JSArray();
        Map<String, String> contactCache = new HashMap<>();
        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = new String[] {
            Telephony.Sms._ID,
            Telephony.Sms.THREAD_ID,
            Telephony.Sms.ADDRESS,
            Telephony.Sms.BODY,
            Telephony.Sms.DATE,
            Telephony.Sms.TYPE,
            Telephony.Sms.READ
        };

        Cursor cursor = null;
        try {
            cursor = resolver.query(
                Telephony.Sms.CONTENT_URI,
                projection,
                null,
                null,
                Telephony.Sms.DATE + " DESC"
            );
            if (cursor != null) {
                int idIdx = cursor.getColumnIndex(Telephony.Sms._ID);
                int threadIdx = cursor.getColumnIndex(Telephony.Sms.THREAD_ID);
                int addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS);
                int bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY);
                int dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE);
                int typeIdx = cursor.getColumnIndex(Telephony.Sms.TYPE);
                int readIdx = cursor.getColumnIndex(Telephony.Sms.READ);

                int count = 0;
                while (cursor.moveToNext() && count < limit) {
                    int type = typeIdx >= 0 ? cursor.getInt(typeIdx) : Telephony.Sms.MESSAGE_TYPE_INBOX;
                    if (type != Telephony.Sms.MESSAGE_TYPE_INBOX && type != Telephony.Sms.MESSAGE_TYPE_SENT) {
                        continue;
                    }
                    String address = addrIdx >= 0 ? cursor.getString(addrIdx) : "Unknown";
                    if (address == null || address.trim().isEmpty()) address = "Unknown";

                    String contactName = contactCache.get(address);
                    if (contactName == null) {
                        contactName = resolveContactName(address);
                        contactCache.put(address, contactName != null ? contactName : "");
                    }

                    JSObject item = new JSObject();
                    item.put("id", idIdx >= 0 ? cursor.getString(idIdx) : String.valueOf(count));
                    item.put("threadId", threadIdx >= 0 ? cursor.getString(threadIdx) : address);
                    item.put("address", address);
                    if (contactName != null && !contactName.isEmpty()) {
                        item.put("contactName", contactName);
                    }
                    item.put("body", bodyIdx >= 0 && cursor.getString(bodyIdx) != null ? cursor.getString(bodyIdx) : "");
                    item.put("timestamp", dateIdx >= 0 ? cursor.getLong(dateIdx) : System.currentTimeMillis());
                    item.put("direction", type == Telephony.Sms.MESSAGE_TYPE_SENT ? "outgoing" : "incoming");
                    item.put("read", readIdx < 0 || cursor.getInt(readIdx) == 1);
                    list.put(item);
                    count++;
                }
            }
            JSObject result = new JSObject();
            result.put("messages", list);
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

        try {
            SmsManager smsManager;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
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
