package com.fedwastafid.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.Surface;
import android.view.WindowManager;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.Locale;

/** The screen as H.264 and the sound of games and apps as samples, piece by piece to the page. */
class ScreenCapture {

    /** The longer side: what the broadcast sends anyway. */
    private static final int LONGEST = 1280;
    private static final int FPS = 24;
    /** It only goes from the app to its own page, so it can be better than what goes out. */
    private static final int BITS = 3_000_000;
    private static final int RATE = 48_000;
    /** 40 ms, in bytes of 16 bits. */
    private static final int PIECE = (RATE / 25) * 2;

    private final Context context;
    private final MediaProjection projection;
    private final Runnable broken;
    private final HandlerThread thread = new HandlerThread("screen");
    private Handler handler;
    private int density;

    // Only on `thread`.
    private VirtualDisplay display;
    private MediaCodec encoder;
    private Surface surface;
    private int width;
    private int height;
    private byte[] head = new byte[0];
    private String codec;
    private boolean codecSent;

    private volatile AudioRecord recorder;
    private volatile boolean on = true;

    ScreenCapture(Context context, MediaProjection projection, Runnable broken) {
        this.context = context;
        this.projection = projection;
        this.broken = broken;
    }

    void start() throws IOException {
        int[] size = screenSize();
        fit(size[0], size[1]);
        thread.start();
        handler = new Handler(thread.getLooper());
        openEncoder();
        display = projection.createVirtualDisplay(
            "fedwastafid",
            width,
            height,
            density,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            surface,
            null,
            handler
        );
        if (display == null) throw new IOException("no display");
    }

    @SuppressWarnings("deprecation")
    private int[] screenSize() {
        DisplayMetrics m = new DisplayMetrics();
        ((WindowManager) context.getSystemService(Context.WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(m);
        density = m.densityDpi;
        return new int[] { m.widthPixels, m.heightPixels };
    }

    /** Sixteens: every phone's encoder takes them. */
    private boolean fit(int w, int h) {
        double k = Math.min(1.0, (double) LONGEST / Math.max(w, h));
        int toWidth = Math.max(16, ((int) Math.round(w * k) / 16) * 16);
        int toHeight = Math.max(16, ((int) Math.round(h * k) / 16) * 16);
        if (toWidth == width && toHeight == height) return false;
        width = toWidth;
        height = toHeight;
        return true;
    }

    private void openEncoder() throws IOException {
        MediaFormat format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_BIT_RATE, BITS);
        format.setInteger(MediaFormat.KEY_FRAME_RATE, FPS);
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 5);
        format.setInteger(MediaFormat.KEY_PRIORITY, 0);
        // A screen where nothing moves gives no pictures by itself.
        format.setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 500_000);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) format.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, FPS);
        codecSent = false;
        MediaCodec next = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        try {
            next.setCallback(new Pictures(), handler);
            next.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            surface = next.createInputSurface();
            next.start();
        } catch (RuntimeException e) {
            next.release();
            throw e;
        }
        encoder = next;
    }

    private void closeEncoder() {
        MediaCodec old = encoder;
        encoder = null;
        if (old != null) {
            try {
                old.stop();
            } catch (IllegalStateException e) {
                // It had already broken down.
            }
            old.release();
        }
        if (surface != null) surface.release();
        surface = null;
    }

    private class Pictures extends MediaCodec.Callback {

        @Override
        public void onInputBufferAvailable(MediaCodec c, int index) {}

        @Override
        public void onOutputBufferAvailable(MediaCodec c, int index, MediaCodec.BufferInfo info) {
            if (c != encoder) return;
            try {
                ByteBuffer buffer = c.getOutputBuffer(index);
                if (buffer != null && info.size > 0) {
                    buffer.position(info.offset).limit(info.offset + info.size);
                    byte[] bytes = new byte[info.size];
                    buffer.get(bytes);
                    send(bytes, info);
                }
                c.releaseOutputBuffer(index, false);
            } catch (IllegalStateException e) {
                // Closed meanwhile.
            }
        }

        @Override
        public void onOutputFormatChanged(MediaCodec c, MediaFormat format) {}

        @Override
        public void onError(MediaCodec c, MediaCodec.CodecException e) {
            if (c == encoder) broken.run();
        }
    }

    private void send(byte[] bytes, MediaCodec.BufferInfo info) {
        if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
            head = bytes;
            codec = codecOf(bytes);
            return;
        }
        boolean key = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;
        JSObject frame = new JSObject();
        if (key) {
            // The page can start from any whole picture.
            byte[] all = new byte[head.length + bytes.length];
            System.arraycopy(head, 0, all, 0, head.length);
            System.arraycopy(bytes, 0, all, head.length, bytes.length);
            bytes = all;
            if (!codecSent && codec != null) {
                frame.put("codec", codec);
                codecSent = true;
            }
        }
        frame.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
        frame.put("key", key);
        frame.put("ts", info.presentationTimeUs);
        ScreenPlugin.send("frame", frame);
    }

    /** «avc1.42E01F»: the three bytes after the start of the first parameter set. */
    private static String codecOf(byte[] b) {
        for (int i = 0; i + 6 < b.length; i++) {
            if (b[i] == 0 && b[i + 1] == 0 && b[i + 2] == 1 && (b[i + 3] & 0x1f) == 7) return String.format(
                Locale.ROOT,
                "avc1.%02X%02X%02X",
                b[i + 4] & 0xff,
                b[i + 5] & 0xff,
                b[i + 6] & 0xff
            );
        }
        return "avc1.42E01F";
    }

    void wholePicture() {
        handler.post(() -> {
            if (encoder == null) return;
            Bundle ask = new Bundle();
            ask.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            try {
                encoder.setParameters(ask);
            } catch (IllegalStateException e) {
                // Closed meanwhile.
            }
        });
    }

    void turned() {
        int[] size = screenSize();
        resize(size[0], size[1]);
    }

    /** The phone was turned, or the chosen app changed its size: a new encoder on the same screen. */
    void resize(int w, int h) {
        handler.post(() -> {
            if (!on || display == null || w <= 0 || h <= 0 || !fit(w, h)) return;
            try {
                display.setSurface(null);
                closeEncoder();
                openEncoder();
                display.resize(width, height, density);
                display.setSurface(surface);
            } catch (IOException | RuntimeException e) {
                broken.run();
            }
        });
    }

    /** Only what other apps allow: games and videos do, calls never. Android 10 and later. */
    boolean startSound() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        try {
            AudioRecord r = openSound();
            if (r.getState() != AudioRecord.STATE_INITIALIZED) {
                r.release();
                return false;
            }
            r.startRecording();
            recorder = r;
            new Thread(() -> readSound(r), "screen-sound").start();
            return true;
        } catch (RuntimeException | IOException e) {
            return false;
        }
    }

    /** The caller has checked the permission (ScreenPlugin.mayRecord). */
    @SuppressLint("MissingPermission")
    @RequiresApi(Build.VERSION_CODES.Q)
    private AudioRecord openSound() throws IOException {
        AudioPlaybackCaptureConfiguration what = new AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
            // The guests of the broadcast go to the viewers by themselves.
            .excludeUid(context.getApplicationInfo().uid)
            .build();
        return new AudioRecord.Builder()
            .setAudioPlaybackCaptureConfig(what)
            .setAudioFormat(
                new AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RATE)
                    .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                    .build()
            )
            .setBufferSizeInBytes(PIECE * 4)
            .build();
    }

    private void readSound(AudioRecord r) {
        byte[] piece = new byte[PIECE];
        while (on) {
            int n = r.read(piece, 0, piece.length);
            if (n < 0) break;
            if (n > 0) ScreenPlugin.send("sound", new JSObject().put("data", Base64.encodeToString(piece, 0, n, Base64.NO_WRAP)));
        }
        r.release();
    }

    void stop() {
        on = false;
        AudioRecord r = recorder;
        recorder = null;
        if (r != null) {
            try {
                r.stop();
            } catch (IllegalStateException e) {
                // It had already stopped.
            }
        }
        if (handler == null) return;
        handler.post(() -> {
            if (display != null) display.release();
            display = null;
            closeEncoder();
            thread.quitSafely();
        });
    }
}
