import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { replaceWhile } from './newdecodecon.js';
const parse = require("@babel/parser"); // Parse to AST
const traverse = require('@babel/traverse').default;// Traverse nodes
const t = require('@babel/types');// Types
const generator = require('@babel/generator').default;// AST to code
// New transformation logic

export default async (code: string): Promise<string> =>{
      // Parse code

    let ast = parse.parse(code);// JS to AST
    //console.log("controlflowdecode parse success")
    traverse(ast, {WhileStatement: {exit: [replaceWhile]},});   // Reverse control flow flattening

    //console.log(ast)
    var con_code = generator(ast, {jsescOption:{"minimal":true}})
    // console.log(`con_Original:
    //   ====================
    //   ${code}
    //   ====================
    //   ____________________
    //   con_Deobfuscated Code
    //   ${con_code.code}
    //   `);
    return con_code.code;
}