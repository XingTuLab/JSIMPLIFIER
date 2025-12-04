

export async function replace_keyword(code: string) : Promise<string>{

    // Read unpacked code
    

    // Reserved keywords list
    const reservedKeywords: string[] = [
      'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
      'delete', 'do', 'else', 'export', 'extends', 'finally', 'for', 'function',
      'if', 'import', 'in', 'let', 'new', 'return', 'super',
      'switch', 'throw', 'try', 'var', 'void', 'while', 'yield',
      // And other ES6+ reserved words
      'enum', 'await', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'static',
    ];

    let fixedCode: string = code;

    // Use regular expressions to replace reserved keyword function names and variable names
    reservedKeywords.forEach((keyword: string) => {
      const regexFunction = new RegExp(`function\\s+${keyword}\\s*\\(`, 'g');
      const regexVariable = new RegExp(`(var|let|const)\\s+${keyword}\\b`, 'g');
      //const regexIdentifier = new RegExp(`([^\\w\\$])${keyword}([^\\w\\$])`, 'g');
      const keywordDotRegex = new RegExp(`\\b(${keyword})\\b(?=\\.)`, 'g');
      const varRegex = new RegExp(`(var|let|const)\\s+(${keyword})\\b`, 'g');
      // Replace function name
      fixedCode = fixedCode.replace(regexFunction, `function ${keyword}_ (`);

      // Replace variable name
      fixedCode = fixedCode.replace(regexVariable, `$1 ${keyword}_`);

      // Replace other identifiers (use with caution, may have side effects)
      fixedCode = fixedCode.replace(keywordDotRegex, `${keyword}_`);
      fixedCode = fixedCode.replace(varRegex, `${keyword}_`);
    });

    // Write fixed code back to file
    return fixedCode;

    console.log('Code fix completed.');

}

