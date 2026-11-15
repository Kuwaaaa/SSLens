import { describe, expect, test } from "bun:test";

import { messages, translate } from "./i18n";

describe("internationalization", () => {
  test("localizes the Lens creation action", () => {
    expect(translate("en", "lens.add")).toBe("Add a Lens");
    expect(translate("zh-CN", "lens.add")).toBe("添加 Lens");
  });

  test("keeps Chinese and English dictionaries in sync", () => {
    expect(Object.keys(messages["zh-CN"]).sort()).toEqual(Object.keys(messages.en).sort());
  });

  test("translates Chinese messages and interpolates parameters", () => {
    expect(translate("zh-CN", "readingMode.full")).toBe("完整");
    expect(translate("zh-CN", "popup.loggedInAs", { handle: "alice" })).toBe("当前账号：alice");
  });

  test("translates English messages and interpolates parameters", () => {
    expect(translate("en", "readingMode.full")).toBe("Full");
    expect(translate("en", "popup.loggedInAs", { handle: "alice" })).toBe("Logged in as alice");
  });
});
