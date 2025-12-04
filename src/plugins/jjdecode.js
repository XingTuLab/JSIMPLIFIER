export function jjdecode(text) {
  const lines = text.split('\n');
  let jjBlock = [];
  let inBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inBlock && isJJEncodedLine(line)) {
      inBlock = true;
    }
    if (inBlock) {
      jjBlock.push(line);
      // JJEncode usually ends with ');' or '))();'
      if (line.trim().endsWith(');') || line.trim().endsWith('))();')) {
        break;
      }
    }
  }

  if (jjBlock.length === 0) return { decoded: '', rest: text };

  const jjCode = jjBlock.join('\n');
  const decoded = decodeSingleJJLine(jjCode);

  // Rest of content
  const rest = lines.slice(jjBlock.length).join('\n');
  if (decoded) {
    return { decoded, rest };
  } else {
    return { decoded: '', rest: text };
  }
}
function isJJEncodedLine(line) {

  const jjencodePatterns = [

      /\$=~\[\];/,
      /\$\$=\{___:\+\+\$,/,
      /\$\$\$=\(\$\[\$\]\+\"\"\)\[\$\]/,

      /[\$_]{3,}.*[\[\]]{2,}.*[\+\!]{2,}/,

      /^.*[\$_]+.*[\[\]]+.*[\+\!]+.*;\s*$/,

  ];
  return jjencodePatterns.some(pattern => pattern.test(line));
}
function decodeSingleJJLine(line) {
  try {
      // Find all semicolon positions
      const semicolonIndices = [...line.matchAll(/;(?!"|')(?<!"|')/g)].map(match => match.index);
      // Ensure there are at least two semicolons
      if (semicolonIndices.length < 2) {
          //console.log('No enough semicolons to extract code');
          return null;
      }
      // Get second-to-last semicolon position
      const secondLastSemicolonIndex = semicolonIndices[semicolonIndices.length - 2];
      const lastSemicolonIndex = semicolonIndices[semicolonIndices.length - 1];
      // Extract code to execute
      const codeToExecute = line.slice(0, secondLastSemicolonIndex);
      // Extract last line of code
      let lastLineCode = line.slice(secondLastSemicolonIndex + 1, lastSemicolonIndex).trim();
      //console.log(`Last line code: ${lastLineCode}`);
      // Find first valid identifier  
      const firstIdentifierMatch = line.match(/([a-zA-Z_$][0-9a-zA-Z_$]*)/);
      const firstIdentifier = firstIdentifierMatch ? firstIdentifierMatch[0] : null;
      if (!firstIdentifier) {
          return null;
      }
      //console.log('codeToExecute:', codeToExecute);
      //console.log('firstIdentifier:', firstIdentifier);
      try {
          // Check syntax
          new Function(codeToExecute + '; return ' + firstIdentifier + ';');
      } catch (e) {
          //console.log('JJDecode syntax check failed:', e.message);
          return null;
      }
      // Execute code to get identifier value
      const identifierValue = eval('(function(){ var ' + codeToExecute + ';return ' + firstIdentifier + '; })()');
      // Traverse object and replace
      for (const [key, value] of Object.entries(identifierValue)) {
          if (String(value).includes("function") || String(value) === 'constructor') {
              const searchValue = `${firstIdentifier}.${key}`;
              lastLineCode = lastLineCode.split(searchValue).join('');
          }
          else {
              const searchValue = `${firstIdentifier}.${key}+`;
              const replacementValue = `${value}+`;
              lastLineCode = lastLineCode.split(searchValue).join(replacementValue);
          }
          // General replacement
          const searchValue = `${firstIdentifier}.${key}`;
          const replacementValue = `${value}`;
          lastLineCode = lastLineCode.split(searchValue).join(replacementValue);
      }
      // Remove last parentheses
      lastLineCode = removeLastParentheses(lastLineCode);
      // Process array expressions
      const regexarray = /\(\s*!\[\]\s*\+\s*""\)\[\d+\]/g;
      const matches = lastLineCode.match(regexarray);
      if (matches) {
          matches.forEach(match => {
              lastLineCode = lastLineCode.replace(match, eval(match));
          });
      }
      // Remove plus signs
      const regexplus = /\+/g;
      lastLineCode = lastLineCode.replace(regexplus, "");
      // Process octal escapes
      let rs = lastLineCode.split("\\");
      let t = '';
      for (let i of rs.slice(0)) {
          const matchesnum = i.match(/\d+/g);
          if (matchesnum) {
              matchesnum.forEach(num => {
                  const charCode = parseInt(num, 8);
                  if (charCode >= 32 && charCode <= 126) {
                      const character = String.fromCharCode(charCode);
                      i = i.replace(num, character);
                  }
              });
          }
          if (i === '\"') {
              t += i;
          }
          else if (i.includes('\"') && i !== '\"') {
              i = i.replace(/\"(?!\))/g, '');
              t += i;
          }
      }
      // Extract final result
      const regexreturn = /\(\(return(.*?)"\)\(\)\)/;
      const matchesreturn = t.match(regexreturn);
      if (matchesreturn && matchesreturn[1]) {
          t = matchesreturn[1];
          t = t.replace(/12/g, "\n");
          return t;
      }
      return null;
  }
  catch (error) {
      //console.log(`Decode single line failed: ${error.message}`);
      return null;
  }
}
function removeLastParentheses(str) {
  let lastLeftIndex = -1;
  let stack = [];

  for (let i = str.length - 1; i >= 0; i--) {
      if (str[i] === ')') {
          stack.push(')');
      }
      else if (str[i] === '(') {
          if (stack.length > 0 && stack.length !== 1) {
              stack.pop();
          }
          else if (stack.length === 1) {
              lastLeftIndex = i;
              break;
          }
      }
  }

  if (lastLeftIndex !== -1 && stack.length === 1) {
      return str.slice(0, lastLeftIndex).trim();
  }
  return str;
}
