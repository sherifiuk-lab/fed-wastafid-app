package com.fedwastafid.app;

import android.content.Context;
import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Keeps the app awake while «إذاعاتي» plays (src/features/khawater/radio/background.ts). */
@CapacitorPlugin(name = "RadioService")
public class RadioPlugin extends Plugin {

    private static RadioPlugin current;

    @Override
    public void load() {
        current = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (current == this) current = null;
        getContext().stopService(new Intent(getContext(), RadioService.class));
    }

    /** «وقّف» in the notifications. */
    static void stoppedByHand() {
        RadioPlugin plugin = current;
        if (plugin != null) plugin.notifyListeners("stopped", null);
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(context, RadioService.class)
            .putExtra(RadioService.TITLE, call.getString("title", ""))
            .putExtra(RadioService.TEXT, call.getString("text", ""))
            .putExtra(RadioService.STOP, call.getString("stop", ""));
        try {
            context.startService(intent);
            call.resolve();
        } catch (IllegalStateException e) {
            // Started from the background, which Android refuses: the radio plays while it can.
            call.reject("background");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), RadioService.class));
        call.resolve();
    }
}
