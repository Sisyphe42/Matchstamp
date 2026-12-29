export const runtimePath = "/__matchstamp/runtime";
export const mcpPath = "/mcp";
export const host = "127.0.0.1";
export const defaultPort = 4175;
export const originFor = (port: number) =>
  ["http:", "", host + ":" + port].join("/");
