import { cli } from "../cli.js";
import { env } from "../env.js";
import { verbose } from "../verbose.js";
import { unminify } from "../unminify.js";
import { parseNumber } from "../number-utils.js";
import { DEFAULT_CONTEXT_WINDOW_SIZE } from "./default-args.js";
import { openaiRename } from "../plugins/openai/openai-rename.js";
import { geminiRename } from "../plugins/gemini-rename.js";
import { localReanme } from "../plugins/variable-rename/local-llm-rename.js";
import babel from "../plugins/babel/babel.js";
import controlflowflatten from "../plugins/decodecon.js";
import esdeob from "../plugins/esdeob.js";
import esdeobSeparated from "../plugins/esdeob.js";
import removeDeadCode from "../plugins/remove.js";
import prettier from "../plugins/prettier.js";
import { aaencodeInstance } from "../plugins/aadecode.js";
import { jjdecode } from "../plugins/jjdecode.js";
import { avoidReDeclare } from "../plugins/avoidReDeclare.js";
import { standard } from "../plugins/standardrize.js";
import fs from "fs/promises";
import path from "path";
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const meriyah = require('meriyah');
const esprima = require('esprima');
const escodegen = require('escodegen');

// Import complete preprocessing functions
import {
  cleanDeleteStatements,
  handleMixedEscapes,
  fixOctalEscapes,
  fixMultiByteEscape,
  convertLegacyJScript,
  isInParenthesesExpression,
  handleParenthesesDelete,
  protectLiteralsIntelligently,
  findDeleteExpressionEnd,
  isControlFlowStatement,
  evaluateCondition,
  processConditionalCompilation
} from "./preprocessing_functions.js";

// Other helper functions
function isWasmRelatedCode(code: string, filename: string): { isWasm: boolean } {
  // Simplified WASM detection
  return { isWasm: code.includes('WebAssembly') || filename.includes('.wasm') };
}

function logErrorWithContext(code: string, error: any): void {
  // Simplified error logging
  console.error('Error:', error.message);
}

function isOpenAIModel(model: string): boolean {
  return model === 'openai' || 
         model.startsWith('gpt-') ||
         model === 'gpt-4o-mini' ||
         model === 'gpt-4o' ||
         model === 'gpt-4-turbo' ||
         model === 'gpt-3.5-turbo';
}

function isGeminiModel(model: string): boolean {
  return model === 'gemini' || 
         model.startsWith('gemini-')
}

async function processSingleFile(filename: string, opts: any) {
    // Split path using backslash separator
    let parts = filename.split('\\');
    let lastPart = parts[parts.length - 1];
    
    // Create output directory path
    const outputDir = path.join(opts.outputDir, `deobfuscated_${lastPart}`);
    const code = await fs.readFile(filename, "utf-8");
    
    // Check if it's WASM-related code
    if(isWasmRelatedCode(code, lastPart).isWasm){
      await fs.mkdir(outputDir, { recursive: true });
      await fs.writeFile(
        `${outputDir}/deobfuscated.js`,
        code,
        'utf-8'
      );
      console.log("WASM code detected, skipping deobfuscation");
      return;
    }
    
    // Add module toggle checks
    const skipPreprocessing = opts.skipPreprocessing || false;
    const skipStaticAnalysis = opts.skipStaticAnalysis || false;
    const skipDynamicAnalysis = opts.skipDynamicAnalysis || false;
    const skipMixedAnalysis = opts.skipMixedAnalysis || false;
    const skipLLM = opts.skipLLM || false;
    
    // Preprocessing module
    if (!skipPreprocessing) {
        console.log("Executing preprocessing module...");
        const coderead = await fs.readFile(filename, 'utf8');
        const cleanedCode = cleanDeleteStatements(coderead);
        const normalized = handleMixedEscapes(cleanedCode);
        const octalFixedCode = fixOctalEscapes(normalized);
        const fixedCode = fixMultiByteEscape(octalFixedCode);
        const convertcode = convertLegacyJScript(fixedCode);
        await fs.writeFile(filename, convertcode);
    } else {
        console.log("Skipping preprocessing module");
    }
    
    // Static analysis module (including AA/JJ decoding and AST processing)
    if (!skipStaticAnalysis) {
        console.log("Executing static analysis module...");
        
        // AA/JJ decoding
        const coderead = await fs.readFile(filename, 'utf8');
        if (coderead.includes('(ﾟДﾟ)[ﾟεﾟ]+')) {
            const decoded_code = aaencodeInstance.decode(coderead);
            await fs.writeFile(filename, decoded_code);
        } else if (coderead.includes('$$$$') && coderead.includes('___') && coderead.includes('=~[]')){
            const jjResult = jjdecode(coderead);
            if (jjResult && jjResult.decoded) {
                await fs.writeFile(filename, jjResult.decoded + jjResult.rest);
            }
        } else {
            console.log('File does not contain specific elements, skipping AA/JJ decoding.');
        }
        
        // AST processing
        const codetoavoidre = await fs.readFile(filename, 'utf8');
        var ast = meriyah.parseModule(codetoavoidre, { next: true, ranges: true });
        var standardedcode = standard(ast)
        try {
            ast = esprima.parseScript(standardedcode, { tolerant: true });
        } catch (error:any) {
            logErrorWithContext(standardedcode, error);
        }
        var process_ast = avoidReDeclare(ast);
        const transformedCode = escodegen.generate(process_ast);
        await fs.writeFile(filename, transformedCode);
    } else {
        console.log("Skipping static analysis module");
    }
    
    // Build plugin list
    const plugins = [];
    
    // AST transformation part of static analysis module
    if (!skipStaticAnalysis) {
        plugins.push(babel);           // Babel AST transformation
        plugins.push(controlflowflatten); // Control flow flattening removal
        plugins.push(removeDeadCode);  // Dead code elimination
    }
    
    // Dynamic analysis module (using separated esdeob)
    if (!skipDynamicAnalysis) {
        console.log("Executing dynamic analysis module...");
        plugins.push(async (code: string) => {
            return await esdeobSeparated(code, 'dynamic');
        });
    } else {
        console.log("Skipping dynamic analysis module");
    }
    
    // Mixed analysis module (using separated esdeob)
    if (!skipMixedAnalysis) {
        console.log("Executing mixed analysis module...");
        plugins.push(async (code: string) => {
            return await esdeobSeparated(code, 'mixed');
        });
    } else {
        console.log("Skipping mixed analysis module");
    }
    
    // LLM renaming module
    if (!skipLLM) {
        console.log("Executing LLM renaming module...");
        // Determine processing method based on model type
        if (isOpenAIModel(opts.model)) {
            const apiKey = opts.apiKey ?? env("OPENAI_API_KEY");
            if (!apiKey) {
                throw new Error("OpenAI API key is required when using OpenAI model. Please provide --apiKey parameter or set OPENAI_API_KEY environment variable");
            }
            // Extract sampleId from filename (remove extension)
            const fileNameWithoutExt = lastPart.replace(/\.[^/.]+$/, "");
            plugins.splice(-1, 0, openaiRename({
                apiKey,
                baseURL: opts.baseURL,
                model: opts.model === 'openai' ? 'gpt-4o-mini' : opts.model,
                contextWindowSize: parseNumber(opts.contextSize),
                sampleId: fileNameWithoutExt,
                logDir: "api_logs"
            }));
            console.log(`Using OpenAI model (${opts.model}) for variable renaming`);
        } else if (isGeminiModel(opts.model)) {
            const apiKey = opts.apiKey ?? env("GEMINI_API_KEY");
            if (!apiKey) {
                throw new Error("Gemini API key is required when using Gemini model. Please provide --apiKey parameter or set GEMINI_API_KEY environment variable");
            }
            plugins.splice(-1, 0, geminiRename({
                apiKey,
                model: opts.model === 'gemini' ? 'gemini-1.5-flash' : opts.model,
                contextWindowSize: parseNumber(opts.contextSize)
            }));
            console.log(`Using Google Gemini model (${opts.model}) for variable renaming`);
        } else if (opts.model === 'none') {
            console.log("Using AST transformations only (no AI model)");
        } else {
            throw new Error(`Unknown model type '${opts.model}'. Supported models: gpt-4o-mini, gpt-4o, gpt-4-turbo, gpt-3.5-turbo, gemini-1.5-flash, gemini-1.5-pro, gemini-1.0-pro, none`);
        }
    } else {
        console.log("Skipping LLM renaming module");
    }
    
    // Add formatting plugin
    plugins.push(prettier);
    
    // Execute plugins
    if (plugins.length > 1) { // At least prettier
        await unminify(filename, outputDir, plugins);
    } else {
        // If no plugins, at least copy file to output directory
        await fs.mkdir(outputDir, { recursive: true });
        const code = await fs.readFile(filename, "utf-8");
        await fs.writeFile(`${outputDir}/deobfuscated.js`, code, 'utf-8');
    }
}

  const errorLogFolder = './error_js_files';

  async function logNodeError(filePath: string, error: any) {
    const fileName = path.basename(filePath);
    const errorLogFile = path.join(errorLogFolder, `${fileName}_error_log.txt`);
    const msg = `[${new Date().toISOString()}] ${error?.stack || error?.message || String(error)}\n`;
    try {
      await fs.mkdir(errorLogFolder, { recursive: true });
      await fs.appendFile(errorLogFile, msg, 'utf-8');
    } catch (e) {
      console.error('Failed to write node error log:', errorLogFile, e);
    }
  }

export async function deobfuscateFile(filename: string, opts: any = {}) {
  console.log('deobfuscateFile START:', filename, new Date().toISOString());
  try {
    let parts = filename.split('\\');
    let lastPart = parts[parts.length - 1];
    const apiKey = opts.apiKey ?? env("OPENAI_API_KEY") ?? env("GEMINI_API_KEY");
    const baseURL = opts.baseURL ?? (env("BASE_URL") ?? "https://api.zhizengzeng.com/v1");
    const contextWindowSize = opts.contextSize ? parseNumber(opts.contextSize) : DEFAULT_CONTEXT_WINDOW_SIZE;
    const outputDir = path.join(opts.outputDir || "output", `deobfuscated_${lastPart}`);
    const code = await fs.readFile(filename, "utf-8");
    
    if(isWasmRelatedCode(code, lastPart).isWasm){
      await fs.mkdir(outputDir, { recursive: true });
      await fs.writeFile(
        `${outputDir}/deobfuscated.js`,
        code,
        'utf-8'
      );
      return;
    }
    
    // Add module toggle checks
    const skipPreprocessing = opts.skipPreprocessing || false;
    const skipStaticAnalysis = opts.skipStaticAnalysis || false;
    const skipDynamicAnalysis = opts.skipDynamicAnalysis || false;
    const skipMixedAnalysis = opts.skipMixedAnalysis || false;
    const skipLLM = opts.skipLLM || false;
    
    // Preprocessing module
    if (!skipPreprocessing) {
        console.log("Executing preprocessing module...");
        const coderead = await fs.readFile(filename, 'utf8');
        const cleanedCode = cleanDeleteStatements(coderead);
        const normalized = handleMixedEscapes(cleanedCode);
        const octalFixedCode = fixOctalEscapes(normalized);
        const fixedCode = fixMultiByteEscape(octalFixedCode);
        const convertcode = convertLegacyJScript(fixedCode);
        await fs.writeFile(filename, convertcode);
    } else {
        console.log("Skipping preprocessing module");
    }
    
    // Static analysis module (including AA/JJ decoding and AST processing)
    if (!skipStaticAnalysis) {
        console.log("Executing static analysis module...");
        
        // AA/JJ decoding
        const coderead = await fs.readFile(filename, 'utf8');
        if (coderead.includes('(ﾟДﾟ)[ﾟεﾟ]+')) {
            const decoded_code = aaencodeInstance.decode(coderead);
            await fs.writeFile(filename, decoded_code);
        } else if (coderead.includes('$$$$') && coderead.includes('___') && coderead.includes('=~[]')){
            const jjResult = jjdecode(coderead);
            if (jjResult && jjResult.decoded) {
                await fs.writeFile(filename, jjResult.decoded + jjResult.rest);
            }
        } else {
            console.log('File does not contain specific elements, skipping AA/JJ decoding.');
        }
        
        // AST processing
        const codetoavoidre = await fs.readFile(filename, 'utf8');
        var ast = meriyah.parseModule(codetoavoidre, { next: true, ranges: true });
        var standardedcode = standard(ast)
        try {
            ast = esprima.parseScript(standardedcode, { tolerant: true });
        } catch (error:any) {
            logErrorWithContext(standardedcode, error);
        }
        var process_ast = avoidReDeclare(ast);
        const transformedCode = escodegen.generate(process_ast);
        await fs.writeFile(filename, transformedCode);
    } else {
        console.log("Skipping static analysis module");
    }
    
    // Build plugin list
    const plugins = [];
    
    // AST transformation part of static analysis module
    if (!skipStaticAnalysis) {
        plugins.push(babel);           // Babel AST transformation
        plugins.push(controlflowflatten); // Control flow flattening removal
        plugins.push(removeDeadCode);  // Dead code elimination
    }
    
    // Dynamic analysis module (using separated esdeob)
    if (!skipDynamicAnalysis) {
        console.log("Executing dynamic analysis module...");
        plugins.push(async (code: string) => {
            return await esdeobSeparated(code, 'dynamic');
        });
    } else {
        console.log("Skipping dynamic analysis module");
    }
    
    // Mixed analysis module (using separated esdeob)
    if (!skipMixedAnalysis) {
        console.log("Executing mixed analysis module...");
        plugins.push(async (code: string) => {
            return await esdeobSeparated(code, 'mixed');
        });
    } else {
        console.log("Skipping mixed analysis module");
    }
    
    // LLM renaming module
    if (!skipLLM) {
        console.log("Executing LLM renaming module...");
        // Extract sampleId from filename (remove extension)
        const fileNameWithoutExt = lastPart.replace(/\.[^/.]+$/, "");
        plugins.push(openaiRename({
            apiKey,
            baseURL,
            model: opts.model,
            contextWindowSize,
            sampleId: fileNameWithoutExt,
            logDir: "api_logs"
        }));
    } else {
        console.log("Skipping LLM renaming module");
    }
    
    // Add formatting plugin
    plugins.push(prettier);
    
    // Execute plugins
    if (plugins.length > 1) { // At least prettier
        await unminify(filename, outputDir, plugins);
    } else {
        // If no plugins, at least copy file to output directory
        await fs.mkdir(outputDir, { recursive: true });
        const code = await fs.readFile(filename, "utf-8");
        await fs.writeFile(`${outputDir}/deobfuscated.js`, code, 'utf-8');
    }
  } catch (e) {
    console.error('deobfuscateFile error:', filename, e);
    await logNodeError(filename, e);
    throw e;
  }
  console.log('deobfuscateFile END:', filename, new Date().toISOString());
}

export const deobfuscate = cli()
  .name("deobfuscate")
  .description("Use AI models or AST transformations to deobfuscate JavaScript code")
  .option("-m, --model <model>", "The AI model to use (gpt-4o-mini, gpt-4o, gpt-4-turbo, gpt-3.5-turbo, gemini-1.5-flash, gemini-1.5-pro, gemini-1.0-pro, none)", "none")
  .option("-o, --outputDir <output>", "The output directory", "output")
  .option(
    "-k, --apiKey <apiKey>",
    "The API key for OpenAI or Gemini. Alternatively use OPENAI_API_KEY or GEMINI_API_KEY environment variable"
  )
  .option(
    "--baseURL <baseURL>",
    "The OpenAI base server URL.",
        env("BASE_URL") ?? "https://api.zhizengzeng.com/v1"
  )
  .option("--verbose", "Show verbose output")
  .option(
    "--contextSize <size>",
    "The context size to use for the LLM",
    `${DEFAULT_CONTEXT_WINDOW_SIZE}`
  )
  .option("--batch", "Process all JavaScript files in the input directory")
  // New module toggle options
  .option("--skip-preprocessing", "Skip preprocessing module")
  .option("--skip-static-analysis", "Skip static analysis module")
  .option("--skip-dynamic-analysis", "Skip dynamic analysis module")
  .option("--skip-mixed-analysis", "Skip mixed analysis module")
  .option("--skip-llm", "Skip LLM renaming module")
  .argument("input", "The input JavaScript file or directory to deobfuscate")
  .action(async (input, opts) => {
    if (opts.verbose) {
      verbose.enabled = true;
    }
    
    console.log("Deobfuscation options:", opts);
    
    // Check if input is file or directory
    const inputStat = await fs.stat(input).catch(() => null);
    if (!inputStat) {
      console.error(`Error: Input path '${input}' does not exist`);
      process.exit(1);
    }
    
    if (inputStat.isDirectory()) {
      // Batch process directory
      if (!opts.batch) {
        console.error("Error: Input is a directory but --batch flag is not specified");
        console.error("Use --batch flag to process all JavaScript files in the directory");
        process.exit(1);
      }
      
      console.log(`Processing directory: ${input}`);
      const files = await fs.readdir(input);
      const jsFiles = files.filter(file => 
//        file.toLowerCase().endsWith('.js') && 
        !file.startsWith('.')
      );
      
      console.log(`Found ${jsFiles.length} files to process`);
      
      for (let i = 0; i < jsFiles.length; i++) {
        const file = jsFiles[i];
        const filePath = path.join(input, file);
        console.log(`Processing file ${i + 1}/${jsFiles.length}: ${file}`);
        
        try {
          await processSingleFile(filePath, opts);
        } catch (error) {
          console.error(`Error processing file ${file}:`, error);
          // Continue processing next file
        }
      }
      
      console.log("Batch processing completed");
    } else {
      // Process single file
      console.log(`Processing single file: ${input}`);
      await processSingleFile(input, opts);
    }
  });
