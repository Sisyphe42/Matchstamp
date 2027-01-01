if (import.meta.env.MODE === "browser" && !crypto.randomUUID) {
  Object.defineProperty(crypto, "randomUUID", {
    value() {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      return Array.from(
        bytes,
        (n, i) =>
          ([4, 6, 8, 10].includes(i) ? "-" : "") +
          n.toString(16).padStart(2, "0"),
      ).join("");
    },
  });
}

// Existing plugin binaries omit credentials even for the host's own service.
if (
  import.meta.env.MODE === "browser" ||
  (import.meta.env.MODE === "client" &&
    document.documentElement.dataset.desktop)
) {
  const request = window.fetch.bind(window);
  window.fetch = (input, init) =>
    typeof input === "string" &&
    input.startsWith("/__matchstamp/") &&
    init?.credentials === "omit"
      ? request(input, {
          ...init,
          mode: "same-origin",
          credentials: "same-origin",
          redirect: "error",
        })
      : request(input, init);
}
