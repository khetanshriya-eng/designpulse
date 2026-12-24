import "server-only";

/**
 * Tiny inline-styled pixel page for email links (unsubscribe, daily/weekly
 * switch): no app shell, loads instantly. `actions` is trusted HTML built by
 * our own routes (links and forms), never user input.
 */
export function emailLinkPage(title: string, message: string, status = 200, actions?: string): Response {
  const back = `<a href="https://www.designatorapp.com" style="display:inline-block;background:#d4ff3f;color:#1a1340;font-weight:bold;text-decoration:none;padding:9px 16px;border:2px solid #1a1340;font-size:13px;">Back to Designator →</a>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Designator</title></head>
<body style="margin:0;background:#f5f0e8;font-family:'Courier New',Courier,monospace;color:#1a1340;">
  <div style="max-width:480px;margin:12vh auto 0;border:3px solid #1a1340;background:#fffaf0;">
    <div style="background:#5b3df5;padding:16px 22px;font-size:22px;font-weight:bold;letter-spacing:-1px;color:#d4ff3f;border-bottom:3px solid #1a1340;">designator <span style="color:#fffaf0;">✦</span></div>
    <div style="padding:22px;">
      <h1 style="font-size:18px;margin:0 0 10px;">${title}</h1>
      <p style="font-size:14px;line-height:1.6;color:#5c5470;margin:0 0 18px;">${message}</p>
      ${actions ?? back}
    </div>
  </div>
</body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
