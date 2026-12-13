import { describe, expect, it } from "vitest";
import { THREE_VERSION, withThree } from "../src/three-engine.js";

describe("motor 3D (Three.js) de la sección WebGL", () => {
  it("versión fijada", () => {
    expect(THREE_VERSION).toMatch(/^0\.\d+\.\d+$/);
  });
  it("se inyecta tras <head> solo si la escena usa THREE (las 2D no cargan el motor)", async () => {
    const two = "<!doctype html><html><head></head><body><script>ctx.fillRect(0,0,1,1)</script></body></html>";
    expect(await withThree(two)).toBe(two);
    const three =
      "<!doctype html><html><head><title>x</title></head><body><script>new THREE.Scene()</script></body></html>";
    const out = await withThree(three);
    expect(out.indexOf("<head>")).toBeLessThan(out.indexOf("WebGLRenderer"));
    expect(out.indexOf("WebGLRenderer")).toBeLessThan(out.indexOf("<title>"));
    expect(out.length).toBeGreaterThan(300_000);
  });
});
