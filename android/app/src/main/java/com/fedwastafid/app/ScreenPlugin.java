package com.fedwastafid.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The screen of the phone for «البث المباشر» (src/features/live/screen/phoneScreen.ts): Android's
 * own question, then pictures and the sound of games to the page, which sends them out.
 */
@CapacitorPlugin(name = "ScreenShare")
public class ScreenPlugin extends Plugin {

    private static ScreenPlugin current;
    /** Waiting for ScreenService to start, which Android wants before the screen is taken. */
    private PluginCall waiting;

    @Override
    public void load() {
        current = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (current == this) current = null;
        getContext().stopService(new Intent(getContext(), ScreenService.class));
    }

    @PluginMethod
    public void start(PluginCall call) {
        MediaProjectionManager manager = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (manager == null) {
            call.reject("no screen");
            return;
        }
        startActivityForResult(call, manager.createScreenCaptureIntent(), "answered");
    }

    @ActivityCallback
    private void answered(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("refused", "refused");
            return;
        }
        Intent intent = new Intent(getContext(), ScreenService.class)
            .putExtra(ScreenService.ALLOWED, result.getData())
            .putExtra(ScreenService.TITLE, call.getString("title", ""))
            .putExtra(ScreenService.TEXT, call.getString("text", ""))
            .putExtra(ScreenService.STOP, call.getString("stop", ""));
        waiting = call;
        try {
            ContextCompat.startForegroundService(getContext(), intent);
        } catch (RuntimeException e) {
            failed();
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ScreenService.quiet();
        getContext().stopService(new Intent(getContext(), ScreenService.class));
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        ScreenService.refresh();
        call.resolve();
    }

    static boolean mayRecord(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean mayFilm(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    static void started(boolean sound) {
        ScreenPlugin plugin = current;
        if (plugin == null || plugin.waiting == null) return;
        plugin.waiting.resolve(new JSObject().put("sound", sound));
        plugin.waiting = null;
    }

    static void failed() {
        ScreenPlugin plugin = current;
        if (plugin == null || plugin.waiting == null) return;
        plugin.waiting.reject("no screen");
        plugin.waiting = null;
    }

    static void send(String event, JSObject data) {
        ScreenPlugin plugin = current;
        if (plugin != null) plugin.notifyListeners(event, data);
    }
}
