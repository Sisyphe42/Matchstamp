(() => {
  const { port1: port, port2 } = new MessageChannel();
  const listeners = new Set();
  let context;
  let previousHeight = 0;
  const notify = (type, value) => port.postMessage({ type, value });

  function measure() {
    if (!document.body) return;
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height !== previousHeight) {
      previousHeight = height;
      notify("height", height);
    }
  }
  const report = () => notify("error");
  window.addEventListener("error", report);
  window.addEventListener("unhandledrejection", report);
  window.addEventListener("securitypolicyviolation", report);
  window.addEventListener("DOMContentLoaded", () => {
    new ResizeObserver(measure).observe(document.body);
    measure();
  });
  port.onmessage = ({ data }) => {
    const root = document.documentElement;
    context = data.context;
    root.dataset.theme = context.theme;
    root.dataset.motion = context.reducedMotion ? "off" : "on";
    root.style.colorScheme = context.theme;
    for (const [name, value] of Object.entries(data.colors))
      root.style.setProperty("--mr-" + name, value);
    for (const render of listeners) render(context);
    measure();
    notify("ready");
  };
  const api = {
    apiVersion: 2,
    subscribe(render) {
      listeners.add(render);
      if (context) render(context);
      return () => listeners.delete(render);
    },
    navigate(destination) {
      notify("navigate", destination);
    },
    createMatch() {
      notify("create");
    },
    openMatch(id) {
      notify("open", id);
    },
    saveState(value) {
      if (!context?.canSave) throw new Error("插件未开启本地存储");
      const json = JSON.stringify(value);
      if (
        typeof json !== "string" ||
        new TextEncoder().encode(json).length > __STATE_BYTES__
      )
        throw new Error("插件存储需要不超过 64 KiB 的 JSON");
      notify("save", json);
    },
  };
  Object.freeze(api);
  Object.defineProperties(window, {
    matchstamp: { value: api },
    matchreel: { value: api },
  });
  parent.postMessage("matchreel:connect:2", "*", [port2]);
})();
