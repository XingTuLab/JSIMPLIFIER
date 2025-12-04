//const esdeob = require("./jsimplifier-core.js");
//import esdeob = require("./jsimplifier-core.js");
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { jsimplifier, astFromCode } from './jsimplifier-core.js';
//import { jsimplifier, astFromCode } from './jsimplifier-core-backup/jstiller-3.js';
import { file, traverse } from '@babel/types';
import { parse } from '@babel/parser';
var esprima = require("esprima");
var escodegen = require("escodegen");
const acorn = require('acorn');
var esmangle = require("esmangle");
const generator = require("@babel/generator").default;
import { webcrack as wc } from "webcrack";
import { PluginItem } from "@babel/core";
import * as t from "@babel/types";
const fs = require('fs');
const circular = require('circular-json');
import { stringify } from 'flatted';
import { webcrack } from "./webcrack.js";
// New transformation logic

function checkAstNodes(node: any, path: string = 'root', visited = new WeakSet()) {
    if (node && typeof node === 'object') {
      if (visited.has(node)) {
        console.error(`Circular reference detected at ${path}`);
        return;
      }
      visited.add(node);
  
      if (!Array.isArray(node)) {
        if (node.type === undefined) {
          console.error(`Found node without type at ${path}:`, node);
        }
        for (let key in node) {
          if (node.hasOwnProperty(key)) {
            checkAstNodes(node[key], `${path}.${key}`, visited);
          }
        }
      } else {
        node.forEach((childNode, index) => {
          checkAstNodes(childNode, `${path}[${index}]`, visited);
        });
      }
      visited.delete(node); // Delete visited node if need to traverse other paths further
    }
  }
  
// Static analysis version - does not use vm.runInNewContext
function staticAnalysisOnly(code: string): string {
    console.log("Executing static analysis (no dynamic execution)...");
    
    // Parse code
    var ast = astFromCode(code, true);
    jsimplifier.init();
    
    try {
        // Create a version that disables dynamic analysis
        const originalVm = require('vm');
        const mockVm = {
            runInNewContext: () => {
                console.log("Static analysis mode: skipping dynamic execution");
                return undefined;
            }
        };
        
        // Temporarily replace vm module
        const originalRequire = require;
        require.cache[require.resolve('vm')] = {
            exports: mockVm,
            loaded: true,
            isPreloading: false,
            require: originalRequire,
            id: require.resolve('vm'),
            filename: require.resolve('vm'),
            children: [],
            parent: null,
            paths: []
        } as any;
        
        ast = jsimplifier.deobfuscate(ast, null, false); // Third parameter set to false to disable dynamic analysis
        
        // Restore original vm module
        require.cache[require.resolve('vm')] = {
            exports: originalVm,
            loaded: true,
            isPreloading: false,
            require: originalRequire,
            id: require.resolve('vm'),
            filename: require.resolve('vm'),
            children: [],
            parent: null,
            paths: []
        } as any;
        
    } catch (e) {
        console.log("Static analysis error:", e);
    }
    
    let deobfuscated_code;
    try {
        deobfuscated_code = escodegen.generate(ast, {
            comment: true
        });
    } catch (error) {
        deobfuscated_code = code; // Return original code on error
    }
    
    return deobfuscated_code;
}

// Dynamic analysis version - uses vm.runInNewContext
function dynamicAnalysisOnly(code: string): string {
    console.log("Executing dynamic analysis (includes code execution)...");
    
    // Parse code
    var ast = astFromCode(code, true);
    jsimplifier.init();
    
    try {
        ast = jsimplifier.deobfuscate(ast, null, true); // Third parameter set to true to enable dynamic analysis
    } catch (e) {
        console.log("Dynamic analysis error:", e);
    }
    
    let deobfuscated_code;
    try {
        deobfuscated_code = escodegen.generate(ast, {
            comment: true
        });
    } catch (error) {
        deobfuscated_code = code; // Return original code on error
    }
    
    return deobfuscated_code;
}

// Mixed analysis version - original version
function mixedAnalysis(code: string): string {
    console.log("Executing mixed analysis (static + dynamic)...");
    
    // Parse code
    var ast = astFromCode(code, true);
    jsimplifier.init();
    
    try {
        ast = jsimplifier.deobfuscate(ast, null, true);
    } catch (e) {
        console.log("Mixed analysis error:", e);
    }
    
    let deobfuscated_code;
    try {
        deobfuscated_code = escodegen.generate(ast, {
            comment: true
        });
    } catch (error) {
        deobfuscated_code = code; // Return original code on error
    }
    
    return deobfuscated_code;
}

export default async (code: string, analysisType: 'static' | 'dynamic' | 'mixed' = 'mixed'): Promise<string> => {
    // Regular expression to match 'webpack'  
    //const regex = /webpack/;  

    // Check if code contains 'webpack'  
    const extractedFiles = await webcrack(code, "./webpack/");
    if (extractedFiles.length > 1) {
        //console.log(extractedFiles.length)
        const dir = './webpack/';
        
        if (fs.existsSync(dir)) {
            try {
                const files = await fs.promises.readdir(dir);
                
                for (const file of files) {
                    const filePath = `${dir}/${file}`;
                    
                    try {
                        const stats = await fs.promises.stat(filePath);
                        
                        if (stats.isDirectory()) {
                            // If it's a directory, use recursive deletion
                            await fs.promises.rm(filePath, { recursive: true, force: true });
                            console.log(`Deleted directory: ${filePath}`);
                        } else {
                            // If it's a read-only file, change permissions first
                            if (!(stats.mode & parseInt('200', 8))) {
                                await fs.promises.chmod(filePath, stats.mode | parseInt('200', 8));
                            }
                            
                            await fs.promises.unlink(filePath);
                            console.log(`Deleted file: ${filePath}`);
                        }
                    } catch (fileError: any) {
                        if (fileError.code === 'ENOENT') {
                            console.log(`File does not exist (skipped): ${filePath}`);
                        } else if (fileError.code === 'EPERM' || fileError.code === 'EBUSY') {
                            console.warn(`Unable to delete file (may be in use): ${filePath} - ${fileError.message}`);
                        } else {
                            console.error(`Error deleting file: ${filePath}`, fileError.message);
                        }
                    }
                }
            } catch (dirError: any) {
                console.error(`Error reading directory: ${dir}`, dirError.message);
            }
        }
        
        return code;
    }

    // Select different analysis methods based on analysis type
    switch (analysisType) {
        case 'static':
            return staticAnalysisOnly(code);
        case 'dynamic':
            return dynamicAnalysisOnly(code);
        case 'mixed':
        default:
            return mixedAnalysis(code);
    }
}
