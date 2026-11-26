import {
  type BaseTestCase,
  createBaseTest,
  loadExpectedResults,
} from "../base";

const testCases: BaseTestCase[] = [
  {
    jsFileName: "1.js",
    expectedResults: loadExpectedResults("angular-expression", 1),
  },
];

testCases.forEach((testCase, i) => {
  createBaseTest("angular-expression", testCase, "angular-expression", i + 1);
});
