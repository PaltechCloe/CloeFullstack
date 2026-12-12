package com.cloe.contacts;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.app.RemoteInput;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract;
import android.provider.Telephony;
import android.telephony.PhoneNumberUtils;
import android.telephony.SmsMessage;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

public final class SmsNotificationReceiver extends BroadcastReceiver {
        private static final String CHANNEL_ID = "incoming_sms_v5";

    @Override
    public void onReceive(Context context, Intent intent) {
                if (intent == null) return;
                String action = intent.getAction();
                if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(action)
                        && !Telephony.Sms.Intents.SMS_DELIVER_ACTION.equals(action)) return;
        SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
                if (messages == null || messages.length == 0) {
                        android.util.Log.e("Cloe", "SMS broadcast contained no parseable messages");
                        return;
                }
                android.util.Log.i("Cloe", "Parsed " + messages.length + " message part(s) from " + action);
        Map<String, StringBuilder> grouped = new LinkedHashMap<>();
                Map<String, Long> timestamps = new LinkedHashMap<>();
        for (SmsMessage message : messages) {
            String address = message.getOriginatingAddress();
            if (address == null || address.trim().isEmpty()) continue;
                        StringBuilder body = grouped.computeIfAbsent(address, ignored -> new StringBuilder());
                        if (body.length() == 0) timestamps.put(address, message.getTimestampMillis());
                        body.append(message.getMessageBody());
                }

                if (Telephony.Sms.Intents.SMS_DELIVER_ACTION.equals(action)) {
                        for (Map.Entry<String, StringBuilder> entry : grouped.entrySet()) {
                                storeIncomingMessage(context, entry.getKey(), entry.getValue().toString(), timestamps.get(entry.getKey()));
                        }
        }

                if (Build.VERSION.SDK_INT >= 33
                                && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                                != android.content.pm.PackageManager.PERMISSION_GRANTED) return;

        NotificationManager notificationManager = context.getSystemService(NotificationManager.class);
        for (Map.Entry<String, StringBuilder> entry : grouped.entrySet()) {
            String address = entry.getKey();
            String body = entry.getValue().toString();
            boolean canReply = PhoneNumberUtils.isWellFormedSmsAddress(address);
            long threadId = Telephony.Threads.getOrCreateThreadId(context, address);
            int notificationId = address.hashCode();
            String shortcutId = "sms_" + threadId;
            Intent openIntent = new Intent(context, MainActivity.class)
                    .setAction(Intent.ACTION_VIEW)
                    .putExtra("open_thread", Long.toString(threadId))
                    .putExtra("notification_id", notificationId)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent contentIntent = PendingIntent.getActivity(context, notificationId,
                    openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Intent readIntent = new Intent(context, MainActivity.class)
                    .putExtra("open_thread", Long.toString(threadId))
                    .putExtra("notification_id", notificationId)
                    .putExtra("dismiss_notification", true)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent markReadIntent = PendingIntent.getActivity(context, notificationId + 1,
                    readIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Intent replyIntent = new Intent(context, RespondViaMessageService.class)
                    .setAction("android.intent.action.RESPOND_VIA_MESSAGE")
                    .setData(Uri.fromParts("smsto", address, null));
            int replyPendingIntentFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                replyPendingIntentFlags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent replyPendingIntent = PendingIntent.getService(context, notificationId + 2,
                    replyIntent, replyPendingIntentFlags);

            Person sender = null;
            Icon senderIcon = null;
                        Bitmap senderAvatar = loadContactPhoto(context, address);
                        if (senderAvatar == null) {
                                senderAvatar = createFallbackSenderAvatar(!canReply);
                        } else if (!canReply) {
                                senderAvatar = createRoundedSquareAvatar(senderAvatar);
                        }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                                senderIcon = Icon.createWithBitmap(senderAvatar);
                sender = new Person.Builder().setName(address).setIcon(senderIcon).build();
                publishConversationShortcut(context, shortcutId, address, openIntent, sender, senderIcon);
            }
            String channelId = createConversationChannel(context, shortcutId, address);
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, channelId)
                    : new Notification.Builder(context);
            builder
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setWhen(System.currentTimeMillis())
                    .setShowWhen(true)
                    .setContentText(body)
                    .setLargeIcon(senderAvatar)
                    .setCategory(Notification.CATEGORY_MESSAGE)
                    .setPriority(Notification.PRIORITY_HIGH)
                    .setAutoCancel(true)
                    .setContentIntent(contentIntent);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && sender != null) {
                Person self = new Person.Builder().setName("You").build();
                builder.setStyle(new Notification.MessagingStyle(self)
                                .addMessage(body, System.currentTimeMillis(), sender));
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setStyle(new Notification.MessagingStyle("You")
                        .addMessage(body, System.currentTimeMillis(), address));
            } else {
                builder.setStyle(new Notification.BigTextStyle().bigText(body));
            }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setShortcutId(shortcutId);
            }
            if (canReply) {
                RemoteInput remoteInput = new RemoteInput.Builder(RespondViaMessageService.EXTRA_REMOTE_INPUT)
                        .setLabel("Reply")
                        .build();
                                Notification.Action.Builder replyActionBuilder = new Notification.Action.Builder(
                                                R.drawable.notification_reply, "Reply", replyPendingIntent)
                                                .addRemoteInput(remoteInput);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                                        replyActionBuilder.setAllowGeneratedReplies(true);
                }
                                builder.addAction(replyActionBuilder.build());
            }
            Notification notification = builder
                                        .addAction(R.drawable.notification_read, "Mark as read", markReadIntent)
                    .build();
            notificationManager.notify(notificationId, notification);
        }
    }

        private static Bitmap createFallbackSenderAvatar(boolean roundedSquare) {
                Bitmap bitmap = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bitmap);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
                paint.setColor(0xFFFFC928);
                if (roundedSquare) {
                        canvas.drawRoundRect(new RectF(0, 0, 128, 128), 22, 22, paint);
                } else {
                        canvas.drawCircle(64, 64, 64, paint);
                }
                paint.setColor(0xFF252525);
                canvas.drawCircle(64, 43, 19, paint);
                canvas.drawOval(29, 68, 99, 120, paint);
                return bitmap;
        }

        private static Bitmap createRoundedSquareAvatar(Bitmap source) {
                int size = 128;
                Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bitmap);
                Path clip = new Path();
                clip.addRoundRect(new RectF(0, 0, size, size), 22, 22, Path.Direction.CW);
                canvas.save();
                canvas.clipPath(clip);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
                float scale = Math.max((float) size / source.getWidth(), (float) size / source.getHeight());
                float width = source.getWidth() * scale;
                float height = source.getHeight() * scale;
                float left = (size - width) / 2;
                float top = (size - height) / 2;
                canvas.drawBitmap(source, null, new RectF(left, top, left + width, top + height), paint);
                canvas.restore();
                return bitmap;
        }

        private static Bitmap loadContactPhoto(Context context, String address) {
                if (context.checkSelfPermission(android.Manifest.permission.READ_CONTACTS)
                                != android.content.pm.PackageManager.PERMISSION_GRANTED) return null;
                Uri lookupUri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                                Uri.encode(address));
                String[] projection = { ContactsContract.PhoneLookup.PHOTO_THUMBNAIL_URI };
                try (Cursor cursor = context.getContentResolver().query(lookupUri, projection, null, null, null)) {
                        if (cursor == null || !cursor.moveToFirst()) return null;
                        String photoUri = cursor.getString(0);
                        if (photoUri == null || photoUri.isEmpty()) return null;
                        try (java.io.InputStream stream = context.getContentResolver()
                                        .openInputStream(Uri.parse(photoUri))) {
                                return stream == null ? null : BitmapFactory.decodeStream(stream);
                        }
                } catch (Exception exception) {
                        android.util.Log.w("Chatme", "Could not load sender contact photo", exception);
                        return null;
                }
        }

        private static void storeIncomingMessage(Context context, String address, String body, long timestamp) {
                try {
                        ContentValues values = new ContentValues();
                        values.put(Telephony.Sms.ADDRESS, address);
                        values.put(Telephony.Sms.BODY, body);
                        values.put(Telephony.Sms.DATE, timestamp);
                        values.put(Telephony.Sms.READ, 0);
                        values.put(Telephony.Sms.SEEN, 0);
                        values.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_INBOX);
                        values.put(Telephony.Sms.THREAD_ID, Telephony.Threads.getOrCreateThreadId(context, address));
                        values.put(Telephony.Sms.CREATOR, context.getPackageName());
                        Uri inserted = context.getContentResolver().insert(Telephony.Sms.CONTENT_URI, values);
                        if (inserted == null) {
                                android.util.Log.e("Chatme", "SMS provider rejected an incoming message insert");
                        } else {
                                android.util.Log.i("Chatme", "Saved incoming SMS row " + inserted);
                        }
                } catch (Exception exception) {
                        android.util.Log.e("Chatme", "Could not save an incoming SMS", exception);
                }
        }

        private static void publishConversationShortcut(Context context, String shortcutId, String address,
                        Intent openIntent, Person sender, Icon senderIcon) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return;
                ShortcutManager shortcutManager = context.getSystemService(ShortcutManager.class);
                ShortcutInfo.Builder shortcutBuilder = new ShortcutInfo.Builder(context, shortcutId)
                                .setShortLabel(address)
                                .setLongLabel(address)
                                .setIcon(senderIcon)
                                .setIntent(openIntent)
                                .setLongLived(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        shortcutBuilder.setPerson(sender);
                }
                try {
                        shortcutManager.addDynamicShortcuts(Collections.singletonList(shortcutBuilder.build()));
                } catch (IllegalArgumentException ignored) {
                        shortcutManager.updateShortcuts(Collections.singletonList(shortcutBuilder.build()));
                }
        }

        private static String createConversationChannel(Context context, String shortcutId, String address) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return CHANNEL_ID;
                NotificationManager notificationManager = context.getSystemService(NotificationManager.class);
                NotificationChannel baseChannel = new NotificationChannel(
                                CHANNEL_ID, "Incoming messages", NotificationManager.IMPORTANCE_HIGH);
                baseChannel.setDescription("Notifications for incoming text messages");
                notificationManager.createNotificationChannel(baseChannel);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return CHANNEL_ID;

                String conversationChannelId = "conversation_" + shortcutId;
                NotificationChannel conversationChannel = new NotificationChannel(
                                conversationChannelId, address, NotificationManager.IMPORTANCE_HIGH);
                conversationChannel.setConversationId(CHANNEL_ID, shortcutId);
                conversationChannel.setAllowBubbles(true);
                notificationManager.createNotificationChannel(conversationChannel);
                return conversationChannelId;
        }
}