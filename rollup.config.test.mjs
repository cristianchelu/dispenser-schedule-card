import typescript from "@rollup/plugin-typescript";
import nodeResolve from "@rollup/plugin-node-resolve";
import json from "@rollup/plugin-json";

/** The parts of the card that run without a browser, for `npm test`. */
export default {
  input: "test/subjects.ts",
  output: { file: "node_modules/.cache/test/subjects.mjs", format: "esm" },
  plugins: [nodeResolve({}), typescript(), json()],
};
