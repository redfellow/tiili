import { describe, expect, it } from "vitest";
import { fromBase64 } from "./base64";

describe("fromBase64", () => {
  it.each([
    ["", []],
    ["Zg==", [0x66]],
    ["Zm8=", [0x66, 0x6f]],
    ["Zm9v", [0x66, 0x6f, 0x6f]],
    ["+/+/", [0xfb, 0xff, 0xbf]],
    ["G1szMW0=", [0x1b, 0x5b, 0x33, 0x31, 0x6d]],
  ])("decodes %j", (text, bytes) => {
    expect([...fromBase64(text)]).toEqual(bytes);
  });

  it("decodes without the native decoder too", () => {
    const native = Object.getOwnPropertyDescriptor(Uint8Array, "fromBase64");
    if (native) Reflect.deleteProperty(Uint8Array, "fromBase64");
    try {
      expect([...fromBase64("4pyz")]).toEqual([0xe2, 0x9c, 0xb3]);
    } finally {
      if (native) Object.defineProperty(Uint8Array, "fromBase64", native);
    }
  });
});
