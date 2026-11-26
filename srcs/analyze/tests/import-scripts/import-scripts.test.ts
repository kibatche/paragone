import {
  type BaseTestCase,
  createBaseTest,
  loadExpectedResults,
} from "../base";

const testCases: BaseTestCase[] = [
  {
    jsFileName: "1.js",
    expectedResults: loadExpectedResults("import-scripts", 1),
  },
];

testCases.forEach((testCase, i) => {
  createBaseTest("import-scripts", testCase, "import-scripts", i + 1);
});
