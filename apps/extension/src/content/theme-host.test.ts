import { describe, expect, test } from "bun:test";

import { applyRuntimeTheme, applyThemeAttributes, setThemeHostElement } from "./theme-host";

describe("theme-host", () => {
  test("applies theme and mode attributes to the current host", () => {
    const host = { dataset: {} } as HTMLElement;
    setThemeHostElement(host);

    applyThemeAttributes("paper", "full");
    expect(host.dataset.lumenTheme).toBe("paper");
    expect(host.dataset.lumenMode).toBe("full");

    applyThemeAttributes("linusbio");
    expect(host.dataset.lumenTheme).toBe("linusbio");
    expect(host.dataset.lumenMode).toBe("full");
  });

  test("keeps the host preset unchanged when a component style is overridden", () => {
    const host = { dataset: {} } as HTMLElement;
    setThemeHostElement(host);

    applyRuntimeTheme("linusbio", "brush", "full");

    expect(host.dataset.lumenTheme).toBe("linusbio");
    expect(host.dataset.lumenMode).toBe("full");
  });
});
