// Runs on Cloudflare before any file is served. Not part of the app the phone downloads.
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  fetch(request: Request, env: Env): Promise<Response> | Response {
    const url = new URL(request.url);
    // The old address (shown in the demo video) moves to the new domain, keeping the path.
    // 302, not 301: browsers don't remember it, so it can be undone.
    if (url.hostname.endsWith('.workers.dev')) {
      return Response.redirect(`https://inkcast.xyz${url.pathname}${url.search}`, 302);
    }
    return env.ASSETS.fetch(request);
  },
};
