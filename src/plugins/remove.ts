import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { removeDeadCode } from './removeDeadcode.js';
import { remove } from 'node_modules/cheerio/dist/commonjs/api/manipulation.js';
//import { webcrack } from 'webcrack';
const types = require("@babel/types");
const parser = require("@babel/parser");
import { webcrack as wc} from "webcrack";
const fs = require('fs');
const template = require("@babel/template").default;
const traverse = require("@babel/traverse").default;
const generator = require("@babel/generator").default;

export default async (code: string): Promise<string> =>{
    //const codeor = fs.readFileSync('./deadcode.js', 'utf8');
    // Parse code string to AST
    
    let ast = parser.parse(code);
    //console.log("remove parse success")
    //console.log(ast);
    traverse(ast, removeDeadCode);
    var remove_code  = generator(ast, {
        compact: false,  // Compact format
        comments: false,  // Comments
        jsescOption: {
            minimal: false // Escape
        }
    });
    const cracked_code = await wc(remove_code.code);
    // Write result to file
    //fs.writeFileSync('output.js', cracked_code, 'utf8');
    //console.log(remove_code.code);
    return cracked_code.code;
}