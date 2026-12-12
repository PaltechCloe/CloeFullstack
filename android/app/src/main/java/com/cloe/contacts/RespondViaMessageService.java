package com.cloe.contacts;

import android.app.IntentService;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.provider.Telephony;
import android.telephony.SmsManager;
import android.util.Log;

import java.util.ArrayList;

public final class RespondViaMessageService extends IntentService {
    public static final String EXTRA_REMOTE_INPUT = "reply_text";

    public RespondViaMessageService() {
        super("RespondViaMessageService");
    }

    @Override
    protected void onHandleIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        String phone = intent.getData().getSchemeSpecificPart();
        CharSequence remoteReply = RemoteInput.getResultsFromIntent(intent) == null
                ? null
                : RemoteInput.getResultsFromIntent(intent).getCharSequence(EXTRA_REMOTE_INPUT);
        String body = remoteReply == null ? intent.getStringExtra(Intent.EXTRA_TEXT) : remoteReply.toString();
        if (body == null) body = intent.getStringExtra("sms_body");
        if (phone == null || phone.trim().isEmpty() || body == null || body.trim().isEmpty()) return;

        long messageId = -1;
        try {
            long threadId = Telephony.Threads.getOrCreateThreadId(this, phone);
            ContentValues values = new ContentValues();
            values.put(Telephony.Sms.ADDRESS, phone);
            values.put(Telephony.Sms.BODY, body);
            values.put(Telephony.Sms.DATE, System.currentTimeMillis());
            values.put(Telephony.Sms.READ, 1);
            values.put(Telephony.Sms.SEEN, 1);
            values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_QUEUED);
            values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_PENDING);
            values.put(Telephony.Sms.THREAD_ID, threadId);
            values.put(Telephony.Sms.CREATOR, getPackageName());
            Uri messageUri = getContentResolver().insert(Telephony.Sms.CONTENT_URI, values);
            if (messageUri == null) {
                Log.e("Cloe", "SMS provider rejected a notification reply");
                return;
            }
            messageId = ContentUris.parseId(messageUri);

            SmsManager smsManager = SmsManager.getDefault();
            ArrayList<String> parts = smsManager.divideMessage(body);
            if (parts.size() == 1) {
                smsManager.sendTextMessage(phone, null, body,
                        createSmsStatusPendingIntent(SmsStatusReceiver.ACTION_SMS_SENT, messageId, 0),
                        createSmsStatusPendingIntent(SmsStatusReceiver.ACTION_SMS_DELIVERED, messageId, 0));
            } else {
                ArrayList<PendingIntent> sentIntents = new ArrayList<>();
                ArrayList<PendingIntent> deliveryIntents = new ArrayList<>();
                for (int index = 0; index < parts.size(); index++) {
                    sentIntents.add(createSmsStatusPendingIntent(
                            SmsStatusReceiver.ACTION_SMS_SENT, messageId, index));
                    deliveryIntents.add(createSmsStatusPendingIntent(
                            SmsStatusReceiver.ACTION_SMS_DELIVERED, messageId, index));
                }
                smsManager.sendMultipartTextMessage(phone, null, parts, sentIntents, deliveryIntents);
            }
        } catch (SecurityException exception) {
            markSmsSendFailed(messageId);
            Log.e("Chatme", "Notification reply SMS sending was denied", exception);
        } catch (Exception exception) {
            markSmsSendFailed(messageId);
            Log.e("Cloe", "Could not send quick-reply SMS", exception);
        }
    }

    private PendingIntent createSmsStatusPendingIntent(String action, long messageId, int partIndex) {
        Intent statusIntent = new Intent(this, SmsStatusReceiver.class)
                .setAction(action)
                .setData(Uri.parse("cloe-sms://status/" + messageId + "/" + action + "/" + partIndex))
                .putExtra(SmsStatusReceiver.EXTRA_MESSAGE_ID, messageId);
        int requestCode = (int) ((messageId + partIndex) & 0x7fffffff);
        return PendingIntent.getBroadcast(this, requestCode, statusIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void markSmsSendFailed(long messageId) {
        if (messageId <= 0) return;
        ContentValues values = new ContentValues();
        values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_FAILED);
        values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_NONE);
        Uri messageUri = ContentUris.withAppendedId(Telephony.Sms.CONTENT_URI, messageId);
        getContentResolver().update(messageUri, values, null, null);
    }
}
