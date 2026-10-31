import { mkdirSync } from "node:fs";
import { openApiYaml } from "./openapi";

mkdirSync("contract", { recursive: true });
await Bun.write("contract/openapi.yaml", openApiYaml());
console.log("contract/openapi.yaml actualizado");
