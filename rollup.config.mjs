import { copyFileSync, mkdirSync } from "node:fs";

import typescript from "@rollup/plugin-typescript";
import { dts } from "rollup-plugin-dts";

// One build per entry and no chunks shared between them (section 21). The node, sqlite and react
// entries import the pure one (sqlite also node) by the package's own name, so a process that
// loads several holds one texts object and one copy of each registry.
const ENTRIES = [
  { name: "index", input: "./lib/index.ts", isClient: false },
  { name: "node", input: "./lib/node.ts", isClient: false },
  { name: "sqlite", input: "./lib/sqlite.ts", isClient: false },
  // Components: client modules for React Server Components bundlers.
  { name: "react", input: "./lib/react.ts", isClient: true },
];

// The stylesheet ships as written; the consumer imports it after ui's and app-kit's.
const STYLESHEETS = [["./lib/react/styles.css", "./build/styles.css"]];

// The peers, Node's modules and the package's own entry names are never bundled.
const external = [
  /^react($|\/)/,
  /^react-dom($|\/)/,
  /^@handijitcom\//,
  /^node:/,
];

// TypeScript alone downlevels to the tsconfig target; no Babel anywhere.
const ts = () =>
  typescript({ tsconfig: "./tsconfig.json", noEmitOnError: true });

const copyStylesheets = () => ({
  name: "copy-stylesheets",
  writeBundle() {
    mkdirSync("./build", { recursive: true });
    for (const [from, to] of STYLESHEETS) copyFileSync(from, to);
  },
});

export default ENTRIES.flatMap(({ name, input, isClient }, index) => {
  // Rollup drops module-level directives, so the boundary is written on the output files.
  const banner = isClient ? '"use client";' : undefined;
  return [
    {
      input,
      external,
      output: [
        { file: `./build/${name}.mjs`, format: "es", sourcemap: true, banner },
        {
          file: `./build/${name}.cjs`,
          format: "cjs",
          exports: "named",
          sourcemap: true,
          banner,
        },
      ],
      plugins: index === 0 ? [ts(), copyStylesheets()] : [ts()],
    },
    {
      // One bundled declaration per entry, written twice: TypeScript reads the format of a
      // declaration file from its extension, so the ESM entry needs a .d.mts next to the .d.ts.
      input,
      external,
      output: [
        { file: `./build/${name}.d.ts`, format: "es" },
        { file: `./build/${name}.d.mts`, format: "es" },
      ],
      plugins: [dts({ tsconfig: "./tsconfig.json" })],
    },
  ];
});
