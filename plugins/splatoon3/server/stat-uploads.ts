function reply(status: number, ids?: string[]) {
  return Response.json(ids ?? null, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

async function readIds(response: Response, key: string) {
  const type = response.headers.get("content-type")?.split(";")[0].trim();
  if (type !== "application/json" || !response.body) {
    await response.body?.cancel();
    return reply(502);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let json = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 128 * 1024) {
      await reader.cancel();
      return reply(502);
    }
    json += decoder.decode(value, { stream: true });
  }
  const ids: unknown = JSON.parse(json + decoder.decode());
  if (
    !Array.isArray(ids) ||
    ids.some(
      (id) =>
        typeof id !== "string" ||
        id === key ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
    )
  )
    return reply(502);
  return reply(200, ids);
}

export async function handleStatUploads(
  request: Request,
  options?: { omitCredentials?: boolean },
) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/stat-uploads") return reply(404);
  if (request.method !== "POST") return reply(405);
  const headers = request.headers;
  const source = headers.get("sec-fetch-site");
  if (
    url.protocol !== "https:" ||
    headers.get("origin") !== url.origin ||
    (source && source !== "same-origin")
  )
    return reply(403);
  if (
    url.search ||
    Number(headers.get("content-length")) !== 0 ||
    headers.has("transfer-encoding")
  )
    return reply(400);
  const kind = headers.get("x-matchstamp-kind");
  if (kind !== "vs" && kind !== "coop") return reply(400);
  const auth = headers.get("authorization");
  if (!auth || !/^Bearer [!-~]{1,2048}$/.test(auth) || auth.includes(","))
    return reply(401);
  const path = kind === "vs" ? "s3s" : "salmon";
  const target = ["https:", "", "stat.ink", "api", "v3", path, "uuid-list"].join(
    "/",
  );
  const timeout = AbortSignal.timeout(15_000);
  const init: RequestInit = {
    method: "GET",
    headers: { Authorization: auth, Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([timeout, request.signal]),
  };
  if (!options?.omitCredentials) init.credentials = "omit";
  try {
    const response = await fetch(target, init);
    if (!response.ok) {
      await response.body?.cancel();
      return reply(
        [401, 403, 429].includes(response.status) ? response.status : 502,
      );
    }
    return await readIds(response, auth.slice(7));
  } catch {
    return reply(timeout.aborted ? 504 : 502);
  }
}

export default {
  fetch(request: Request) {
    return handleStatUploads(request);
  },
};
