package com.cloe.contacts;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebResourceResponse;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public final class OtaBundleManager {
    private static final String TAG = "CloeOta";
    private static final String BUCKET_NAME = "cloe-ota";
    private static final String PREFERENCES = "cloe_ota_preferences_v1";
    private static final String ACTIVE_VERSION = "active_version";
    private static final long MAX_DOWNLOAD_BYTES = 100L * 1024L * 1024L;
    private static final long MAX_EXTRACTED_BYTES = 250L * 1024L * 1024L;
    private static final int MAX_ARCHIVE_ENTRIES = 20000;

    private final Context context;
    private final String supabaseUrl;
    private final String publicKey;
    private final SharedPreferences preferences;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "cloe-ota-updater");
        thread.setDaemon(true);
        return thread;
    });
    private final AtomicBoolean checkInProgress = new AtomicBoolean();

    public OtaBundleManager(Context context) {
        this.context = context.getApplicationContext();
        this.supabaseUrl = BuildConfig.OTA_SUPABASE_URL == null
                ? ""
                : BuildConfig.OTA_SUPABASE_URL.replaceAll("/+$", "");
        this.publicKey = BuildConfig.OTA_SIGNING_PUBLIC_KEY == null
                ? ""
                : BuildConfig.OTA_SIGNING_PUBLIC_KEY;
        this.preferences = this.context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    public void checkForUpdate(Runnable onActivated) {
        if (supabaseUrl.isEmpty() || publicKey.isEmpty() || !supabaseUrl.startsWith("https://")
                || !checkInProgress.compareAndSet(false, true)) return;

        executor.execute(() -> {
            boolean activated = false;
            try {
                activated = downloadAndActivateLatest();
            } catch (Exception error) {
                Log.w(TAG, "OTA update check skipped", error);
            } finally {
                checkInProgress.set(false);
            }
            if (activated && onActivated != null) onActivated.run();
        });
    }

    public WebResourceResponse openAsset(String assetPath) {
        String version = preferences.getString(ACTIVE_VERSION, "");
        if (!version.matches("\\d{13}") || assetPath == null || !assetPath.startsWith("www/")) return null;

        try {
            File bundleDirectory = new File(new File(context.getFilesDir(), "cloe-ota"), version).getCanonicalFile();
            String relativePath = assetPath.substring("www/".length());
            File asset = new File(bundleDirectory, relativePath).getCanonicalFile();
            if (!asset.getPath().startsWith(bundleDirectory.getPath() + File.separator) || !asset.isFile()) return null;

            String mimeType = getMimeType(asset.getName());
            String encoding = mimeType.startsWith("text/") || mimeType.contains("javascript")
                    || mimeType.contains("json") || mimeType.contains("svg") ? "UTF-8" : null;
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mimeType, encoding, 200, "OK", headers, new FileInputStream(asset));
        } catch (Exception error) {
            Log.w(TAG, "Could not serve OTA asset", error);
            return null;
        }
    }

    public void shutdown() {
        executor.shutdownNow();
    }

    private boolean downloadAndActivateLatest() throws Exception {
        String manifestUrl = supabaseUrl + "/storage/v1/object/public/" + BUCKET_NAME
                + "/latest.json?ts=" + System.currentTimeMillis();
        JSONObject envelope = new JSONObject(new String(readUrl(manifestUrl, 1024 * 1024), StandardCharsets.UTF_8));
        byte[] payload = Base64.decode(envelope.getString("payload"), Base64.DEFAULT);
        byte[] signatureBytes = Base64.decode(envelope.getString("signature"), Base64.DEFAULT);
        byte[] encodedKey = Base64.decode(publicKey, Base64.DEFAULT);
        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(encodedKey)));
        verifier.update(payload);
        if (!verifier.verify(signatureBytes)) throw new SecurityException("OTA manifest signature is invalid");

        JSONObject manifest = new JSONObject(new String(payload, StandardCharsets.UTF_8));
        String version = manifest.getString("version");
        String checksum = manifest.getString("checksum");
        if (manifest.getInt("schemaVersion") != 1 || !version.matches("\\d{13}")
                || !checksum.matches("(?i)[a-f0-9]{64}")) {
            throw new SecurityException("OTA manifest fields are invalid");
        }
        String activeVersion = preferences.getString(ACTIVE_VERSION, "");
        if (version.equals(activeVersion)
                || (activeVersion.matches("\\d{13}") && Long.parseLong(version) <= Long.parseLong(activeVersion))) {
            return false;
        }

        File archive = File.createTempFile("cloe-ota-", ".zip", context.getCacheDir());
        try {
            String bundleUrl = supabaseUrl + "/storage/v1/object/public/" + BUCKET_NAME
                    + "/bundles/" + version + ".zip";
            downloadUrl(bundleUrl, archive);
            if (!checksum.equalsIgnoreCase(sha256(archive))) throw new SecurityException("OTA bundle checksum does not match");
            installArchive(archive, version);
        } finally {
            archive.delete();
        }
        return true;
    }

    private byte[] readUrl(String url, int maxBytes) throws Exception {
        HttpURLConnection connection = openConnection(url);
        try {
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IllegalStateException("OTA request returned HTTP " + connection.getResponseCode());
            }
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > maxBytes) throw new IllegalStateException("OTA response is too large");
                    output.write(buffer, 0, count);
                }
                return output.toByteArray();
            }
        } finally {
            connection.disconnect();
        }
    }

    private void downloadUrl(String url, File destination) throws Exception {
        HttpURLConnection connection = openConnection(url);
        try {
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IllegalStateException("OTA bundle request returned HTTP " + connection.getResponseCode());
            }
            long contentLength = connection.getContentLength();
            if (contentLength > MAX_DOWNLOAD_BYTES) throw new IllegalStateException("OTA bundle exceeds the download limit");
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(destination)) {
                byte[] buffer = new byte[16384];
                long total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > MAX_DOWNLOAD_BYTES) throw new IllegalStateException("OTA bundle exceeds the download limit");
                    output.write(buffer, 0, count);
                }
            }
        } finally {
            connection.disconnect();
        }
    }

    private HttpURLConnection openConnection(String url) throws Exception {
        if (!url.startsWith("https://")) throw new SecurityException("OTA connections must use HTTPS");
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept", "application/json, application/zip");
        return connection;
    }

    private void installArchive(File archive, String version) throws Exception {
        File otaDirectory = new File(context.getFilesDir(), "cloe-ota");
        if (!otaDirectory.exists() && !otaDirectory.mkdirs()) throw new IllegalStateException("Could not create OTA directory");
        File stagingDirectory = new File(otaDirectory, version + ".pending");
        File installedDirectory = new File(otaDirectory, version);
        deleteRecursively(stagingDirectory);
        if (!stagingDirectory.mkdirs()) throw new IllegalStateException("Could not create OTA staging directory");

        long expandedBytes = 0;
        int entries = 0;
        try (ZipInputStream input = new ZipInputStream(new BufferedInputStream(new FileInputStream(archive)))) {
            ZipEntry entry;
            byte[] buffer = new byte[16384];
            while ((entry = input.getNextEntry()) != null) {
                if (++entries > MAX_ARCHIVE_ENTRIES) throw new SecurityException("OTA bundle contains too many files");
                String name = entry.getName();
                if (name.isEmpty() || name.startsWith("/") || name.contains("\\")) {
                    throw new SecurityException("OTA bundle contains an unsafe path");
                }
                File outputFile = new File(stagingDirectory, name).getCanonicalFile();
                String stagingPath = stagingDirectory.getCanonicalPath();
                boolean isStagingDirectory = outputFile.getPath().equals(stagingPath) && entry.isDirectory();
                if (!isStagingDirectory && !outputFile.getPath().startsWith(stagingPath + File.separator)) {
                    throw new SecurityException("OTA bundle contains a path traversal entry");
                }
                if (entry.isDirectory()) {
                    if (!outputFile.exists() && !outputFile.mkdirs()) throw new IllegalStateException("Could not create OTA directory entry");
                } else {
                    File parent = outputFile.getParentFile();
                    if (!parent.exists() && !parent.mkdirs()) throw new IllegalStateException("Could not create OTA asset directory");
                    try (FileOutputStream output = new FileOutputStream(outputFile)) {
                        int count;
                        while ((count = input.read(buffer)) != -1) {
                            expandedBytes += count;
                            if (expandedBytes > MAX_EXTRACTED_BYTES) throw new SecurityException("OTA bundle expands beyond the limit");
                            output.write(buffer, 0, count);
                        }
                    }
                }
                input.closeEntry();
            }
        } catch (Exception error) {
            deleteRecursively(stagingDirectory);
            throw error;
        }

        if (!new File(stagingDirectory, "index.html").isFile()) {
            deleteRecursively(stagingDirectory);
            throw new SecurityException("OTA bundle does not contain index.html");
        }
        deleteRecursively(installedDirectory);
        if (!stagingDirectory.renameTo(installedDirectory)) {
            deleteRecursively(stagingDirectory);
            throw new IllegalStateException("Could not activate downloaded OTA bundle");
        }
        if (!preferences.edit().putString(ACTIVE_VERSION, version).commit()) {
            deleteRecursively(installedDirectory);
            throw new IllegalStateException("Could not save active OTA bundle version");
        }
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[16384];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder result = new StringBuilder();
        for (byte value : digest.digest()) result.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return result.toString();
    }

    private String getMimeType(String fileName) {
        String lowerName = fileName.toLowerCase(Locale.ROOT);
        if (lowerName.endsWith(".js") || lowerName.endsWith(".mjs")) return "application/javascript";
        if (lowerName.endsWith(".css")) return "text/css";
        if (lowerName.endsWith(".json")) return "application/json";
        if (lowerName.endsWith(".svg")) return "image/svg+xml";
        if (lowerName.endsWith(".woff")) return "font/woff";
        if (lowerName.endsWith(".woff2")) return "font/woff2";
        if (lowerName.endsWith(".ttf")) return "font/ttf";
        if (lowerName.endsWith(".webp")) return "image/webp";
        if (lowerName.endsWith(".png")) return "image/png";
        if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
        if (lowerName.endsWith(".gif")) return "image/gif";
        if (lowerName.endsWith(".html")) return "text/html";
        if (lowerName.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    private void deleteRecursively(File file) {
        if (!file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) for (File child : children) deleteRecursively(child);
        }
        file.delete();
    }
}