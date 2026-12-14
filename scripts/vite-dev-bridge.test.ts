// @harvaaja-test-tier: fast
import { createServer, type ConfigEnv, type UserConfig } from "vite";
import { describe, expect, it, vi } from "vitest";
import { bridgeLaunchUrl, devBridge, lookupPr } from "../vite.config";

const ENV: ConfigEnv = { command: "serve", mode: "development" };
const BRIDGE = { TIILI_BRIDGE_PORT: "4000", TIILI_BRIDGE_TOKEN: "secret" };
const PROXY = { server: { proxy: { "/pty": { target: "ws://127.0.0.1:4000", ws: true } } } };

function run(env: Record<string, string | undefined>, host: string | boolean | undefined) {
  const plugin = devBridge(env);
  const config = plugin.config as (user: UserConfig, env: ConfigEnv) => unknown;
  return config({ server: { host } }, ENV);
}

describe("dev bridge host check", () => {
  it.each([undefined, false, "localhost", "127.0.0.1", "::1"])(
    "Bridge is local: host %s keeps the proxy",
    (host) => {
      expect(run(BRIDGE, host)).toEqual(PROXY);
    },
  );

  it.each([true, "0.0.0.0", "192.168.1.20"])("Bridge is local: host %s is refused", (host) => {
    expect(() => run(BRIDGE, host)).toThrow(
      `tiili dev bridge: refusing to serve a shell on host ${String(host)}; use 127.0.0.1 or localhost`,
    );
  });

  it.each([{}, { TIILI_BRIDGE_PORT: "4000" }, { TIILI_BRIDGE_TOKEN: "secret" }])(
    "Bridge is local: without port and token (%j) any host is left alone",
    (env) => {
      expect(run(env, "0.0.0.0")).toEqual({});
    },
  );
});

describe("lookupPr", () => {
  it.each([
    ["Dev build with a pull request: the number is found", "0.0.0-dev", {}, "123\n", 1, "123"],
    ["Release: gh is not asked", "1.2.3", {}, "123\n", 0, ""],
    ["Tests: gh is not asked, so no GitHub request is made", "0.0.0-dev", { VITEST: "true" }, "123\n", 0, ""],
    ["Dev build without a pull request: the number is empty", "0.0.0-dev", {}, "", 1, ""],
  ])("%s", (_name, version, env, output, calls, expected) => {
    let asked = 0;
    const ask = () => {
      asked += 1;
      return output;
    };
    expect(lookupPr(version, env, ask)).toBe(expected);
    expect(asked).toBe(calls);
  });

  it("Dev build where gh fails: the number is empty", () => {
    const ask = () => {
      throw new Error("gh: not found");
    };
    expect(lookupPr("0.0.0-dev", {}, ask)).toBe("");
  });
});


describe("private browser bridge launch", () => {
  it("Uses the actual selected origin, port and base in a fragment", () => {
    expect(bridgeLaunchUrl("http://[::1]:54321/preview/", "abc")).toBe(
      "http://[::1]:54321/preview/#tiili-bridge-token=abc",
    );
  });

  it("Public HTML and frontend source do not disclose the token; the console launch URL does", async () => {
    const token = "0123456789abcdef".repeat(3);
    const server = await createServer({
      configFile: false,
      plugins: [devBridge({ TIILI_BRIDGE_PORT: "4000", TIILI_BRIDGE_TOKEN: token })],
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    try {
      await server.listen();
      const origin = server.resolvedUrls!.local[0];
      const page = await fetch(origin);
      const module = await fetch(new URL("src/backend-ws.ts", origin));
      expect(page.status).toBe(200);
      expect(module.status).toBe(200);
      const html = await page.text();
      const source = await module.text();
      expect(html).not.toContain(token);
      expect(html).not.toContain('name="tiili-bridge-token"');
      expect(source).not.toContain(token);
      const info = vi.spyOn(server.config.logger, "info").mockImplementation(() => undefined);
      server.printUrls();
      expect(info).toHaveBeenCalledWith(`  Private shell preview: ${bridgeLaunchUrl(origin, token)}`);
      info.mockRestore();
    } finally {
      await server.close();
    }
  });
});
