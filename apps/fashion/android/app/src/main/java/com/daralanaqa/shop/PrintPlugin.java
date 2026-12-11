package com.daralanaqa.shop;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android WebView does not run window.print(). This plugin lays the sheet out in
 * a hidden WebView that is part of the activity, then opens the system print
 * dialog. That dialog also offers "Save as PDF".
 */
@CapacitorPlugin(name = "Printer")
public class PrintPlugin extends Plugin {

    private WebView sheet;
    private PluginCall pending;

    @PluginMethod
    public void print(PluginCall call) {
        final String html = call.getString("html", "");
        if (html == null || html.trim().isEmpty()) {
            call.reject("لا يوجد ما يُطبع");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                pending = call;
                removeSheet();

                Context context = getContext();
                ViewGroup root = getActivity().findViewById(android.R.id.content);
                int width = root.getWidth() > 0 ? root.getWidth() : 1080;
                int height = root.getHeight() > 0 ? root.getHeight() : 1920;

                WebView view = new WebView(context);
                sheet = view;
                view.setLayoutParams(new ViewGroup.LayoutParams(width, height));
                // Laid out for pagination, but painted with zero alpha.
                view.setAlpha(0f);
                view.setBackgroundColor(0xFFFFFFFF);
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView web, String url) {
                        web.postDelayed(() -> startPrint(web), 500);
                    }
                });
                root.addView(view);
                view.loadDataWithBaseURL("https://dar-alanaqa.local/", html, "text/html", "UTF-8", null);
            } catch (Exception error) {
                reject(error.getMessage());
            }
        });
    }

    private void startPrint(WebView web) {
        try {
            PrintManager manager = (PrintManager) getContext().getSystemService(Context.PRINT_SERVICE);
            if (manager == null) {
                reject("خدمة الطباعة غير متوفرة على هذا الجهاز");
                return;
            }
            String jobName = "دار الأناقة";
            PrintDocumentAdapter adapter = web.createPrintDocumentAdapter(jobName);
            PrintAttributes attributes = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .build();
            manager.print(jobName, adapter, attributes);
            if (pending != null) {
                pending.resolve();
                pending = null;
            }
        } catch (Exception error) {
            reject(error.getMessage());
        }
    }

    private void reject(String message) {
        if (pending != null) {
            pending.reject(message == null ? "تعذر فتح الطباعة" : message);
            pending = null;
        }
    }

    private void removeSheet() {
        WebView old = sheet;
        sheet = null;
        if (old == null) return;
        ViewGroup parent = (ViewGroup) old.getParent();
        if (parent != null) parent.removeView(old);
        old.destroy();
    }
}
