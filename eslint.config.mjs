import { library, patterns } from "@handijitcom/config/eslint";

// One layer per entry (section 21). The pure entry loads in every process, so it stays off Node,
// Electron, React and the DOM; the node and sqlite entries run in the data process (Node, never
// Electron); the react entry runs in the renderer. An entry reaches another only by its published
// name, so a process that loads several holds one copy of each (one texts object, one registry).
const ENTRIES = ["node", "sqlite", "react"];

const otherEntries = (own) => ({
  group: [
    ...ENTRIES.filter((entry) => entry !== own).flatMap((entry) => [
      `../${entry}`,
      `../${entry}/*`,
      `../../${entry}/*`,
    ]),
    "../shared/*",
    "../../shared/*",
    "../types/*",
    "../../types/*",
    "../index",
    "../../index",
    `@handijitcom/access/${own}`,
  ],
  message:
    "Import another entry by its published name: @handijitcom/access or @handijitcom/access/<entry>.",
});

const NO_ELECTRON = {
  ...patterns.electron,
  message:
    "The package never imports Electron: the program passes the bridge and the processes in.",
};

const NO_REACT = {
  regex: "^react(-dom)?(/.*)?$",
  message: "Only the react entry carries React.",
};

const NO_COMPONENTS = {
  group: ["@handijitcom/ui", "@handijitcom/ui/*", "@handijitcom/app-kit/react"],
  message: "Only the react entry carries components.",
};

export default [
  ...library({
    rootDir: import.meta.dirname,
    react: ["lib/react/**/*.{ts,tsx}"],
    layers: {
      index: {
        environment: "shared",
        files: ["lib/index.ts", "lib/shared/**/*.ts", "lib/types/**/*.ts"],
        zod: "forbid",
        restrict: [
          {
            group: ["@handijitcom/access", "@handijitcom/access/*"],
            message:
              "The pure entry stands alone; it depends on no other entry.",
          },
          NO_ELECTRON,
          NO_REACT,
          NO_COMPONENTS,
        ],
      },
      node: {
        environment: "main",
        zod: "forbid",
        restrict: [otherEntries("node"), NO_ELECTRON, NO_REACT, NO_COMPONENTS],
      },
      sqlite: {
        environment: "main",
        zod: "forbid",
        restrict: [
          otherEntries("sqlite"),
          NO_ELECTRON,
          NO_REACT,
          NO_COMPONENTS,
        ],
      },
      react: {
        environment: "renderer",
        restrict: [otherEntries("react"), NO_ELECTRON],
      },
    },
  }),
  {
    files: ["scripts/**/*.mjs"],
    rules: { "no-console": "off" },
  },
  {
    // Test harnesses capture what a hook returned from inside components; the React Compiler
    // rules guard library code, not that.
    files: ["__tests__/**"],
    rules: {
      "react-hooks/globals": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react-hooks/purity": "off",
    },
  },
];
