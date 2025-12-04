#!/usr/bin/env -S npx tsx
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const packageJson = JSON.parse(readFileSync(join(__dirname, "../package.json"), "utf-8"));
const version = packageJson.version;
import { openai } from "./commands/openai.js";
import { cli } from "./cli.js";
import { azure } from "./commands/gemini.js";
import { deobfuscate } from "./commands/deobfuscate.js";

cli()
  .name("jsimplifier")
  .description("JavaScript deobfuscation and simplification tool using LLMs and AST transformations")
  .version(version)
  .addCommand(openai)
  .addCommand(azure)
  .addCommand(deobfuscate)
  .parse(process.argv);
