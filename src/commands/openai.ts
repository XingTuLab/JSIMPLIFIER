import { cli } from "../cli.js";
import prettier from "../plugins/prettier.js";
import { unminify } from "../unminify.js";
import babel from "../plugins/babel/babel.js";
import { openaiRename } from "../plugins/openai/openai-rename.js";
import { verbose } from "../verbose.js";
import { env } from "../env.js";
import { parseNumber } from "../number-utils.js";
import { DEFAULT_CONTEXT_WINDOW_SIZE } from "./default-args.js";
import * as path from "path";

export const openai = cli()
  .name("openai")
  .description("Use OpenAI's API to unminify code")
  .option("-m, --model <model>", "The model to use", "gpt-4o-mini")
  .option("-o, --outputDir <output>", "The output directory", "output")
  .option(
    "-k, --apiKey <apiKey>",
    "The OpenAI API key. Alternatively use OPENAI_API_KEY environment variable"
  )
  .option(
    "--baseURL <baseURL>",
    "The OpenAI base server URL.",
    env("BASE_URL") ?? "https://api.zhizengzeng.com/v1"
  )
  .option("--verbose", "Show verbose output")
  .option(
    "--contextSize",
    "The context size to use for the LLM",
    `${DEFAULT_CONTEXT_WINDOW_SIZE}`
  )
  .argument("input", "The input minified Javascript file")
  .action(async (filename, opts) => {
    if (opts.verbose) {
      verbose.enabled = true;
    }
    console.log(opts);
    console.log(opts.apiKey);
    console.log(opts.model);
    const apiKey = opts.apiKey ?? env("OPENAI_API_KEY");
    console.log(apiKey);
    const baseURL = opts.baseURL;
    const contextWindowSize = parseNumber(opts.contextSize);
    // Extract sampleId from filename (remove extension)
    const fileNameWithoutExt = path.basename(filename, path.extname(filename));
    await unminify(filename, opts.outputDir, [
      babel,
      openaiRename({
        apiKey,
        baseURL,
        model: opts.model,
        contextWindowSize,
        sampleId: fileNameWithoutExt,
        logDir: "api_logs"
      }),
      prettier
    ]);
  });
