import { webServices } from "../plugins/webServices";

export interface WorkerEnv {
  ASSETS: {
    fetch(input: Request | string): Promise<Response>;
  };
}

const WEB_CSP = "frame-ancestors 'none'; connect-src 'self' https:";

const WEB_SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=0, must-revalidate, no-transform",
  "Content-Security-Policy": WEB_CSP,
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function plain(status: number, body: string, extra?: Record<string, string>) {
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const service = webServices.get(url.pathname);
    if (service) return service(request);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      if (request.method !== "GET" && request.method !== "HEAD")
        return plain(405, "Method Not Allowed", { Allow: "GET, HEAD" });
      const assetRequest = new Request(
        new URL("/index.html", url.origin),
        request,
      );
      const asset = await env.ASSETS.fetch(assetRequest);
      const headers = new Headers(asset.headers);
      for (const [key, value] of Object.entries(WEB_SECURITY_HEADERS))
        headers.set(key, value);
      const empty = asset.status === 304 || request.method === "HEAD";
      return new Response(empty ? null : asset.body, {
        status: asset.status,
        statusText: asset.statusText,
        headers,
      });
    }
    return plain(404, "Not Found");
  },
};
