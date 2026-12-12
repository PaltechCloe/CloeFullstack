package com.cloe.contacts;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Telephony;

public final class SmsStatusReceiver extends BroadcastReceiver {
    public static final String ACTION_SMS_SENT = "com.paltech.cloe.SMS_SENT";
    public static final String ACTION_SMS_DELIVERED = "com.paltech.cloe.SMS_DELIVERED";
    public static final String EXTRA_MESSAGE_ID = "message_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        long messageId = intent.getLongExtra(EXTRA_MESSAGE_ID, -1);
        if (messageId <= 0) return;

        ContentValues values = new ContentValues();
        if (ACTION_SMS_SENT.equals(intent.getAction())) {
            if (getResultCode() == Activity.RESULT_OK) {
                values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_SENT);
                values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_PENDING);
            } else {
                values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_FAILED);
                values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_NONE);
            }
        } else if (ACTION_SMS_DELIVERED.equals(intent.getAction()) && getResultCode() == Activity.RESULT_OK) {
            values.put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_COMPLETE);
        } else {
            return;
        }

        Uri messageUri = Uri.withAppendedPath(Telephony.Sms.CONTENT_URI, Long.toString(messageId));
        context.getContentResolver().update(messageUri, values, null, null);
    }
}