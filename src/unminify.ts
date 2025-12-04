import fs from "fs/promises";
import { ensureFileExists } from "./file-utils.js";
import { webcrack } from "./plugins/webcrack.js";
import { replaceope } from "./plugins/replceop/replaceope.js";
import { replace_keyword } from "./plugins/replace_key/replace_keyword.js";
import { verbose } from "./verbose.js";
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const babelcore = require('@babel/core');
const fssync = require('fs');
const esprima = require('esprima');

const escodegen = require('escodegen');
import { avoidReDeclare } from './plugins/avoidReDeclare.js';
const recast = require('recast');
const meriyah = require('meriyah');
import { standard } from "src/plugins/standardrize.js";
function logErrorWithContext(code: string, error: { lineNumber: any; column: any; description: any; }, contextSize = 5) {
  const lines = code.split('\n');
  const errorLineNumber = error.lineNumber; // Error line number (starts from 1)
  const errorColumn = error.column;         // Error column number (starts from 0)

  const startLine = Math.max(0, errorLineNumber - contextSize - 1);
  const endLine = Math.min(lines.length, errorLineNumber + contextSize);

  // Build context code snippet
  const contextLines = lines.slice(startLine, endLine);

  console.log(`Error at line ${errorLineNumber}, column ${errorColumn + 1}: ${error.description}`);
  console.log('---- Code Context ----');

  contextLines.forEach((line, index) => {
    const currentLineNumber = startLine + index + 1;
    const linePrefix = (currentLineNumber === errorLineNumber) ? '>> ' : '   ';
    console.log(`${linePrefix}${currentLineNumber}: ${line}`);
  });

  // Add indicator at error column position
  if (errorLineNumber >= 1 && errorLineNumber <= lines.length) {
    const errorIndicator = ' '.repeat(errorColumn + String(errorLineNumber).length + 4) + '^';
    console.log(errorIndicator);
  }

  console.log('----------------------');
}
export async function unminify(
  filename: string,
  outputDir: string,
  plugins: ((code: string) => Promise<string>)[] = []
) {
  //console.log(filename, outputDir, plugins);
  ensureFileExists(filename);
  const bundledCode = await fs.readFile(filename, "utf-8");
  //console.log(bundledCode)
  const extractedFiles = await webcrack(bundledCode, outputDir);
  //console.log("wbecrack")
  //var esdeob = true
  for (let i = 0; i < extractedFiles.length; i++) {
    // if(extractedFiles.length>1){
    //   esdeob = false
    // }
    console.log(`Processing file ${i + 1}/${extractedFiles.length}`);

    const file = extractedFiles[i];
    console.log(file.path);
    const code = await fs.readFile(file.path, "utf-8");
    const replace_reservedkeyword = await replace_keyword(code)
    //console.log(code)
    const precode = await replaceope(replace_reservedkeyword, file.path) 
    var ast;
    try{
    ast = meriyah.parseModule(precode, { next: true, ranges: true });
    }catch(error:any) {
      logErrorWithContext(precode, error);
    }
    var standardedcode = standard(ast)
    try{
    ast = esprima.parseScript(standardedcode, { tolerant: true });
    }catch (error:any) {
      logErrorWithContext(standardedcode, error);
    }
    //console.log(ast)
    // // let ast = parser.parse(code, {
    // //     sourceType: 'module',
    // //     plugins: [
    // //       // Add parsing plugins as needed
    // //     ],
    // //   });
    //const ast = recast.parse(code);
    //   // Use removeDeadCode for AST traversal and modification
    //   //traverse(ast, avoidReDeclare);
    
    //   // Use avoidReDeclare for AST traversal and modification
    var process_ast = avoidReDeclare(ast);
    
    //   // Generate modified code
    const transformedCode  = escodegen.generate(process_ast);
    // Use Babel for transformation  
    //console.log(transformedCode)
    const result = babelcore.transformSync(transformedCode, {  
      presets: ['@babel/preset-env', '@babel/preset-react'],  
    });
    //console.log(result.code);
    //fssync.writeFileSync(file.path, result.code);
    if (result.code.trim().length === 0) {
      verbose.log(`Skipping empty file ${file.path}`);
      continue;
    }
   

    // console.log(bundledCode);
    // console.log(code);
    //const formattedCode = "";
    //if(scriptCode.trim().length === 0) {
    const formattedCode = await plugins.reduce(
      (p, next) => p.then(next),
      Promise.resolve(result.code),
      
    );
    //console.log(formattedCode)
    // const escapedString = formattedCode
    // .replace(/"/g, '\\"') // Escape double quotes
    // .replace(/'/g, "\\'") // Escape single quotes
    // .replace(/\//g, '\\/'); // Escape slashes 
    // }else{
    //   const formattedCode = await plugins.reduce(
    //     (p, next) => p.then(next),
    //     Promise.resolve(scriptCode)
    //   );
    // }

    // console.log("Input: ", code);
    // console.log("Output: ", formattedCode);
    //verbose.log("Output: ", scriptCode);

        // Convert octal numbers to new notation
    // const updatedCode = formattedCode.replace(/\b0([0-7]+)\b/g, (match, octal) => {
    //       //eighttrans++;
    //       //const message = '0o' + octal;
    //       //errorFiles.push({ file, reason: 'Syntax error (base encoding error)',message }); 
    //       return '0o' + octal; // Replace with new octal notation
    //   });
    //console.log(formattedCode);
    await fs.writeFile(file.path, formattedCode);
  }

  console.log(`Done! You can find your unminified code in ${outputDir}`);
}