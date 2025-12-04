//const esdeob = require("./jsimplifier-core.js");
//import esdeob = require("./jsimplifier-core.js");
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { decode } from './vm_decode.js';

// New transformation logic

export default async (code: string): Promise<string> =>{
      // Parse code

    var deobfuscated_code = decode(code);
    console.log(`vm_Original:
      ====================
      ${code}
      ====================
      ____________________
      vm_Deobfuscated Code
      ${deobfuscated_code}
      `);
    return deobfuscated_code;
}