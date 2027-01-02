package com.fedwastafid.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RadioPlugin.class);
        registerPlugin(ScreenPlugin.class);
        Intent start = getIntent();
        boolean again =
            savedInstanceState != null || (start != null && (start.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0);
        // Opened from the recent apps: what was shared last time is not shared again.
        if (again && start != null && Intent.ACTION_SEND.equals(start.getAction())) setIntent(new Intent(Intent.ACTION_MAIN));
        else setIntent(asLink(start));
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(asLink(intent));
    }

    /** «مشاركة» from another app becomes one of our links, which the app's page reads (src/state/shareIn.ts). */
    private static Intent asLink(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return intent;
        Uri.Builder link = new Uri.Builder().scheme("https").authority("rontab.com").path("/");
        add(link, "share_text", intent.getCharSequenceExtra(Intent.EXTRA_TEXT));
        add(link, "share_title", intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT));
        link.appendQueryParameter("share_id", String.valueOf(System.currentTimeMillis()));
        return new Intent(Intent.ACTION_VIEW, link.build());
    }

    private static void add(Uri.Builder link, String name, CharSequence value) {
        if (value == null) return;
        String text = value.toString();
        link.appendQueryParameter(name, text.length() > 2000 ? text.substring(0, 2000) : text);
    }
}
