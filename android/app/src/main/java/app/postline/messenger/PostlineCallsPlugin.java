package app.postline.messenger;

import android.Manifest;
import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CallLog;
import android.provider.ContactsContract;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "PostlineCalls",
    permissions = {
        @Permission(
            alias = "callLog",
            strings = { Manifest.permission.READ_CALL_LOG }
        ),
        @Permission(
            alias = "contacts",
            strings = { Manifest.permission.READ_CONTACTS }
        )
    }
)
public class PostlineCallsPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("callLog", getPermissionState("callLog").toString());
        result.put("contacts", getPermissionState("contacts").toString());
        call.resolve(result);
    }

    @PluginMethod
    public void requestCallLogPermissions(PluginCall call) {
        if (getPermissionState("callLog") == PermissionState.GRANTED) {
            if (getPermissionState("contacts") != PermissionState.GRANTED) {
                requestPermissionForAlias("contacts", call, "permissionsCallback");
                return;
            }
            getPermissionStatus(call);
            return;
        }
        requestPermissionForAliases(new String[] { "callLog", "contacts" }, call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        getPermissionStatus(call);
    }

    @PluginMethod
    public void readCallLog(PluginCall call) {
        if (getPermissionState("callLog") != PermissionState.GRANTED) {
            call.reject("READ_CALL_LOG permission not granted. Call requestCallLogPermissions first.");
            return;
        }

        if (getContext() == null) {
            call.reject("Android context unavailable.");
            return;
        }

        int requestedLimit = call.getInt("limit", 100);
        final int limit = requestedLimit < 1 ? 100 : Math.min(requestedLimit, 500);
        final ContentResolver resolver = getContext().getContentResolver();

        executor.execute(() -> {
            JSArray list = new JSArray();
            Map<String, String> contactCache = new HashMap<>();
        String[] projection = new String[] {
            CallLog.Calls._ID,
            CallLog.Calls.NUMBER,
            CallLog.Calls.CACHED_NAME,
            CallLog.Calls.DATE,
            CallLog.Calls.DURATION,
            CallLog.Calls.TYPE,
            CallLog.Calls.NEW,
            CallLog.Calls.CACHED_NUMBER_TYPE,
            CallLog.Calls.CACHED_NUMBER_LABEL
        };

        Cursor cursor = null;
        try {
            cursor = resolver.query(
                CallLog.Calls.CONTENT_URI,
                projection,
                null,
                null,
                CallLog.Calls.DATE + " DESC"
            );
            if (cursor != null) {
                int idIdx = cursor.getColumnIndex(CallLog.Calls._ID);
                int numberIdx = cursor.getColumnIndex(CallLog.Calls.NUMBER);
                int cachedNameIdx = cursor.getColumnIndex(CallLog.Calls.CACHED_NAME);
                int dateIdx = cursor.getColumnIndex(CallLog.Calls.DATE);
                int durationIdx = cursor.getColumnIndex(CallLog.Calls.DURATION);
                int typeIdx = cursor.getColumnIndex(CallLog.Calls.TYPE);
                int newIdx = cursor.getColumnIndex(CallLog.Calls.NEW);

                int count = 0;
                while (cursor.moveToNext() && count < limit) {
                    String number = numberIdx >= 0 ? cursor.getString(numberIdx) : "Unknown";
                    if (number == null || number.trim().isEmpty()) number = "Unknown";

                    String contactName = contactCache.get(number);
                    if (contactName == null) {
                        String cachedName = cachedNameIdx >= 0 ? cursor.getString(cachedNameIdx) : null;
                        if (cachedName != null && !cachedName.isEmpty()) {
                            contactName = cachedName;
                        } else {
                            contactName = resolveContactName(number);
                        }
                        contactCache.put(number, contactName != null ? contactName : "");
                    }

                    long timestamp = dateIdx >= 0 ? cursor.getLong(dateIdx) : System.currentTimeMillis();
                    int duration = durationIdx >= 0 ? cursor.getInt(durationIdx) : 0;
                    int type = typeIdx >= 0 ? cursor.getInt(typeIdx) : CallLog.Calls.MISSED_TYPE;
                    boolean isNew = newIdx >= 0 && cursor.getInt(newIdx) == 1;

                    String typeStr;
                    switch (type) {
                        case CallLog.Calls.INCOMING_TYPE:
                            typeStr = "incoming";
                            break;
                        case CallLog.Calls.OUTGOING_TYPE:
                            typeStr = "outgoing";
                            break;
                        case CallLog.Calls.MISSED_TYPE:
                            typeStr = "missed";
                            break;
                        case CallLog.Calls.REJECTED_TYPE:
                            typeStr = "rejected";
                            break;
                        case CallLog.Calls.BLOCKED_TYPE:
                            typeStr = "blocked";
                            break;
                        case CallLog.Calls.VOICEMAIL_TYPE:
                            typeStr = "voicemail";
                            break;
                        default:
                            typeStr = "unknown";
                    }

                    JSObject item = new JSObject();
                    item.put("id", idIdx >= 0 ? cursor.getString(idIdx) : String.valueOf(count));
                    item.put("number", number);
                    if (contactName != null && !contactName.isEmpty()) {
                        item.put("contactName", contactName);
                    }
                    item.put("timestamp", timestamp);
                    item.put("duration", duration);
                    item.put("type", typeStr);
                    item.put("isNew", isNew);
                    list.put(item);
                    count++;
                }
            }
            JSObject result = new JSObject();
            result.put("calls", list);
            call.resolve(result);
        } catch (SecurityException se) {
            call.reject("Missing READ_CALL_LOG permission: " + se.getMessage(), se);
        } catch (Exception e) {
            call.reject("Failed to read call log: " + e.getMessage(), e);
            } finally {
                if (cursor != null) {
                    cursor.close();
                }
            }
        });
    }

    private String resolveContactName(String number) {
        if (number == null || number.trim().isEmpty()) return "";
        if (getPermissionState("contacts") != PermissionState.GRANTED) return "";
        Cursor c = null;
        try {
            Uri uri = Uri.withAppendedPath(
                ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                Uri.encode(number)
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
        } finally {
            if (c != null) c.close();
        }
        return "";
    }
}