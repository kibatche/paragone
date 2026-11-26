import {
  type BaseTestCase,
  createBaseTest,
  loadExpectedResults,
} from "../base";

const testCases: BaseTestCase[] = [
  {
    jsFileName: "1.js",
    expectedResults: loadExpectedResults("location", 1),
  },
  {
    jsFileName: "2.js",
    expectedResults: loadExpectedResults("location", 2),
  },
  {
    jsFileName: "3.js",
    expectedResults: loadExpectedResults("location", 3),
  },
];

testCases.forEach((testCase, i) => {
  createBaseTest("location", testCase, "location", i + 1);
});
