/**
 * @author [A likely boring stuff made by] Shevek
 * @desc scope.test.ts : un hostname est confronté aux seuls assets in_scope.
 */
import { describe, expect, it } from "vitest";
import { isInScope } from "../scope";

const rules = {
  scope: {
    in_scope: [
      {
        asset: "https://app.test/login",
        type: "web_application",
        criticality: null,
      },
      { asset: "*.api.test", type: "api", criticality: null },
      { asset: "Cdn.Test:8443", type: "web_application", criticality: null },
    ],
    out_of_scope: ["Tout le reste"],
  },
};

describe("isInScope", () => {
  it.each([
    ["app.test", true],
    ["APP.test", true],
    ["v1.api.test", true],
    ["a.b.api.test", true],
    ["cdn.test", true],
    ["api.test", false],
    ["evilapp.test", false],
    ["app.test.evil.com", false],
  ])("%s → %s", (hostname, expected) => {
    expect(isInScope(hostname, rules)).toBe(expected);
  });
});
