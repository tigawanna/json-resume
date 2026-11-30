import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(
    new URL(
        "../../../node_modules/.pnpm/@tanstack+router-plugin@1.168.42_@tanstack+react-router@1.170.41_react-dom@19.2.5_react_6ddff01d0e3a0be300d10ab7fc4d5da5/node_modules/@tanstack/router-plugin/package.json",
        import.meta.url,
    ),
);
const generatorPath = require.resolve("@tanstack/router-generator");
const { Generator, getConfig } = await import(pathToFileURL(generatorPath).href);
const root = new URL("..", import.meta.url).pathname;
const config = getConfig({ routeToken: "layout" }, root);
const generator = new Generator({ config, root });
await generator.run();
console.log("generated", config.generatedRouteTree);
