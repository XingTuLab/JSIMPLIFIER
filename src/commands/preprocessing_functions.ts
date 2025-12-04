// Helper function definitions - copied from original deobfuscate.ts
export function cleanDeleteStatements(code: string): string {
  // If code doesn't contain delete keyword, return directly
  if (!code.includes('delete')) {
    return code;
  }

  let result = code;
  const protectionMap = new Map<string, string>();

  // Generate unique marker
  function generateUniqueMarker(prefix: string): string {
    let marker;
    do {
      marker = `__${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}__`;
    } while (result.includes(marker) || protectionMap.has(marker));
    return marker;
  }

  // Use intelligent parser to handle strings and regular expressions simultaneously
  result = protectLiteralsIntelligently(result, protectionMap, generateUniqueMarker);

  // Handle void delete expressions
  result = result.replace(/\bvoid\s+delete\s+([^;,)}\]:]+)/g, (match, target) => {
    const cleanTarget = target.trim();
    return `(${cleanTarget} = null, void 0)`;
  });

  // Handle regular delete statements
  while (true) {
    const deleteMatch = result.match(/(?<![.\w])\bdelete\s+/);
    if (!deleteMatch) break;

    const deleteStart = deleteMatch.index!;
    const exprStart = deleteStart + deleteMatch[0].length;
    let exprEnd = findDeleteExpressionEnd(result, exprStart);

    const beforeDelete = result.slice(0, deleteStart);
    const afterDelete = result.slice(exprEnd);
    const targetExpr = result.slice(exprStart, exprEnd);

    const beforeTrimmed = beforeDelete.trim();
    const afterTrimmed = afterDelete.trim();

    // Comma expression related processing
    // Process different contexts by priority
    if (/&&\s*$/.test(beforeTrimmed)) {
      // Logical AND: a && delete b → a && (b = null, true)
      result = beforeDelete + `(${targetExpr} = null, true)` + afterDelete;
    } else if (/\|\|\s*$/.test(beforeTrimmed)) {
      // Logical OR: a || delete b → a || (b = null, false)
      result = beforeDelete + `(${targetExpr} = null, false)` + afterDelete;
    } else if (/\?\s*$/.test(beforeTrimmed)) {
      // Ternary operator true branch: a ? delete b : c → a ? (b = null) : c
      result = beforeDelete + `(${targetExpr} = null)` + afterDelete;
    } else if (/:\s*$/.test(beforeTrimmed)) {
      // Ternary operator false branch: a ? b : delete c → a ? b : (c = null)
      result = beforeDelete + `(${targetExpr} = null)` + afterDelete;
    } else if (isInParenthesesExpression(beforeDelete, afterDelete)) {
      // Special handling in parentheses expressions
      result = handleParenthesesDelete(beforeDelete, afterDelete, targetExpr);
    } else if (beforeTrimmed.endsWith('(') && afterTrimmed.startsWith(',')) {
      // Comma expression at parentheses start: (delete expr, rest → (expr = null, rest
      result = beforeDelete + `${targetExpr} = null` + afterDelete;
    } else if (beforeTrimmed.endsWith(',') && afterTrimmed.startsWith(')')) {
      // Comma expression at parentheses end: prev, delete expr) → prev, expr = null)
      result = beforeDelete + `${targetExpr} = null` + afterDelete;
    } else if (beforeTrimmed.endsWith(',') && afterTrimmed.startsWith(',')) {
      // Comma expression middle: prev, delete expr, rest → prev, expr = null, rest
      result = beforeDelete + `${targetExpr} = null` + afterDelete;
    } else if (afterTrimmed.startsWith(',')) {
      // Comma expression start: delete expr, rest → rest
      // In this case, delete expression is at the start of comma expression, delete it directly
      result = beforeDelete + afterDelete.replace(/^\s*,\s*/, '');
    } else if (beforeTrimmed.endsWith(',')) {
      // Comma expression end: prev, delete expr → prev
      result = beforeDelete.replace(/,\s*$/, '') + afterDelete;
    } else if (isControlFlowStatement(beforeTrimmed) && !afterTrimmed.startsWith(',')) {
      // Control flow statement and no comma after: for(...) delete expr → for(...);
      // Only replace with empty statement if there's no comma after
      result = beforeDelete + ';' + afterDelete;
    } else {
      // Standalone statement: delete directly
      result = beforeDelete + afterDelete;
    }
  }

  // Restore all protected content
  for (const [marker, original] of protectionMap) {
    if (result.includes(marker)) {
      result = result.split(marker).join(original);
    }
  }

  // Simple cleanup
  result = result
    .replace(/,{2,}/g, ',')  // Remove consecutive commas
    .replace(/[ \t]+/g, ' ')    // Remove extra spaces
    .trim();

  return result;
}

export function isInParenthesesExpression(before: string, after: string): boolean {
  // Check if it's in a parentheses expression
  const beforeTrimmed = before.trim();
  const afterTrimmed = after.trim();
  
  // Check if there's an opening parenthesis before and closing parenthesis after
  const hasOpenParen = beforeTrimmed.endsWith('(');
  const hasCloseParen = afterTrimmed.startsWith(')');
  
  // Check if parentheses match
  if (hasOpenParen && hasCloseParen) {
    // Calculate parenthesis depth
    let depth = 0;
    let foundMatching = false;
    
    for (let i = beforeTrimmed.length - 1; i >= 0; i--) {
      if (beforeTrimmed[i] === ')') {
        depth++;
      } else if (beforeTrimmed[i] === '(') {
        depth--;
        if (depth === 0) {
          foundMatching = true;
          break;
        }
      }
    }
    
    return foundMatching;
  }
  
  return false;
}

export function handleParenthesesDelete(before: string, after: string, targetExpr: string): string {
  // Handle delete in parentheses expression
  const beforeTrimmed = before.trim();
  const afterTrimmed = after.trim();
  
  if (beforeTrimmed.endsWith('(') && afterTrimmed.startsWith(')')) {
    // Empty parentheses expression: (delete expr) → ()
    return before + after;
  } else if (beforeTrimmed.endsWith('(') && afterTrimmed.startsWith(',')) {
    // Parentheses start: (delete expr, rest → (rest
    return before + after.replace(/^\s*,\s*/, '');
  } else if (beforeTrimmed.endsWith(',') && afterTrimmed.startsWith(')')) {
    // Parentheses end: prev, delete expr) → prev)
    return before.replace(/,\s*$/, '') + after;
  } else if (beforeTrimmed.endsWith(',') && afterTrimmed.startsWith(',')) {
    // Parentheses middle: prev, delete expr, rest → prev, rest
    return before + after.replace(/^\s*,\s*/, '');
  }
  
  // Default case
  return before + after;
}

export function protectLiteralsIntelligently(code: string, protectionMap: Map<string, string>, generateMarker: (prefix: string) => string): string {
  let result = code;
  
  // Protect string literals
  result = result.replace(/(["'`])(?:(?!\1)[^\\]|\\.)*\1/g, (match) => {
    const marker = generateMarker('STR');
    protectionMap.set(marker, match);
    return marker;
  });
  
  // Protect regular expressions
  result = result.replace(/\/(?:(?!\*|\/)[^\/\n\\]|\\.)*\/[gimuy]*/g, (match) => {
    const marker = generateMarker('REG');
    protectionMap.set(marker, match);
    return marker;
  });
  
  return result;
}

export function findDeleteExpressionEnd(text: string, start: number): number {
  let position = start;
  let depth = 0;
  let inString = false;
  let stringChar = '';
  
  while (position < text.length) {
    const char = text[position];
    
    if (!inString) {
      if (char === '"' || char === "'" || char === '`') {
        inString = true;
        stringChar = char;
      } else if (char === '(' || char === '[' || char === '{') {
        depth++;
      } else if (char === ')' || char === ']' || char === '}') {
        depth--;
      } else if (depth === 0 && (char === ',' || char === ';' || char === ')' || char === ']' || char === '}')) {
        return position;
      }
    } else {
      if (char === stringChar && text[position - 1] !== '\\') {
        inString = false;
      }
    }
    
    position++;
  }
  
  return position;
}

export function isControlFlowStatement(beforeCode: string): boolean {
  const trimmed = beforeCode.trim();
  
  // Check if it's a control flow statement
  return /^(if|for|while|do|switch|try|catch|finally)\s*\(/.test(trimmed) ||
         /^(if|for|while|do|switch|try|catch|finally)\s*\{/.test(trimmed);
}

export function evaluateCondition(condition: string): boolean {
  // Simplified condition evaluation
  const trimmed = condition.trim();
  
  // Handle common JScript conditions
  if (trimmed === 'true' || trimmed === '1') return true;
  if (trimmed === 'false' || trimmed === '0') return false;
  
  // Handle browser detection
  if (trimmed.includes('@_jscript_version')) return true;
  if (trimmed.includes('@_win32')) return true;
  
  // Default return false
  return false;
}

export function handleMixedEscapes(str: string): string {
  // Completely avoid regex protection, only handle explicit escape sequences
  let result = str;
  
  try {
    // Only process escape sequences inside string literals
    result = result.replace(/(["'`])(?:(?!\1)[^\\]|\\.)*\1/g, (stringMatch) => {
      return stringMatch
        // Convert octal escapes to hexadecimal
        .replace(/\\([0-3][0-7][0-7])/g, (_, oct) => {
          const decimal = parseInt(oct, 8);
          return '\\x' + decimal.toString(16).toUpperCase().padStart(2, '0');
        })
        .replace(/\\([0-7][0-7])(?![0-7])/g, (_, oct) => {
          const decimal = parseInt(oct, 8);
          return '\\x' + decimal.toString(16).toUpperCase().padStart(2, '0');
        })
        .replace(/\\([1-7])(?![0-9a-fA-FxX])/g, (_, digit) => {
          const decimal = parseInt(digit, 8);
          return '\\x' + decimal.toString(16).toUpperCase().padStart(2, '0');
        });
    });
  } catch (e) {
    console.error('handleMixedEscapes error:', e);
    return str; // Return original string on error
  }
  
  return result;
}

export function fixOctalEscapes(code: string): string {
  let result = code;
  
  // Use handleMixedEscapes function to process escape sequences in strings
  result = handleMixedEscapes(result);
  
  return result;
}

export function fixMultiByteEscape(str: string): string {
  let result = '';
  let position = 0;

  // State machine parsing each character
  while (position < str.length) {
    // Detected \x escape sequence
    if (str[position] === '\\' && str[position + 1] === 'x') {
      // Capture consecutive \xHH sequences (max 4 bytes, for handling 4-byte UTF-8)
      const hexSequence: string[] = [];
      while (position < str.length && 
             str[position] === '\\' && 
             str[position + 1] === 'x' &&
             hexSequence.length < 4) { // Limit maximum processing length
        
        // Check if there are two hexadecimal characters after
        if (position + 3 < str.length && /^[0-9A-Fa-f]{2}$/.test(str.substr(position + 2, 2))) {
          hexSequence.push(str.substr(position + 2, 2));
          position += 4; // Skip \xHH
        } else {
          // If not complete \xHH format, stop processing
          break;
        }
      }

      if (hexSequence.length > 0) {
        // Convert byte sequence
        const bytes = hexSequence.map(h => parseInt(h, 16));

        // Decode UTF-8 byte stream
        try {
          const decoder = new TextDecoder('utf-8', { fatal: true });
          const decoded = decoder.decode(new Uint8Array(bytes));
          // Convert to Unicode escape
          result += Array.from(decoded).map(c => 
            c.codePointAt(0)! <= 0xFFFF
              ? `\\u${c.codePointAt(0)!.toString(16).padStart(4, '0')}`
              : `\\u{${c.codePointAt(0)!.toString(16)}}`
          ).join('');
        } catch { // Keep original on decode failure
          result += bytes.map(b => `\\x${b.toString(16).padStart(2, '0')}`).join('');
        }
      } else {
        // If not complete \xHH format, keep original character
        result += str[position];
        position++;
      }
    } else {
      // Add ordinary character directly
      result += str[position];
      position++;
    }
  }
  return result;
}

export function convertLegacyJScript(code: string): string {
  let result = code;
  
  // Process JScript conditional compilation comments
  result = result.replace(/\/\*@cc_on([\s\S]*?)@\*\//g, (match, content) => {
    return processConditionalCompilation(content);
  });
  
  return result;
}

export function processConditionalCompilation(content: string): string {
  let result = '';
  const lines = content.split('\n');
  
  let inCondition = false;
  let conditionMet = false;
  let skipUntilEnd = false;
  
  for (let line of lines) {
    const trimmed = line.trim();
    
    // Handle @if statement
    if (trimmed.startsWith('@if')) {
      inCondition = true;
      const condition = trimmed.match(/@if\s*\(([^)]+)\)/);
      if (condition) {
        conditionMet = evaluateCondition(condition[1].trim());
        skipUntilEnd = false;
      }
      continue;
    }
    
    // Handle @elif statement
    if (trimmed.startsWith('@elif')) {
      if (inCondition && !conditionMet && !skipUntilEnd) {
        const condition = trimmed.match(/@elif\s*\(([^)]+)\)/);
        if (condition) {
          conditionMet = evaluateCondition(condition[1].trim());
        }
      }
      continue;
    }
    
    // Handle @else statement
    if (trimmed.startsWith('@else')) {
      if (inCondition && !conditionMet && !skipUntilEnd) {
        conditionMet = true;
      } else {
        conditionMet = false;
      }
      continue;
    }
    
    // Handle @end statement
    if (trimmed.startsWith('@end')) {
      inCondition = false;
      conditionMet = false;
      skipUntilEnd = false;
      continue;
    }
    
    // Handle code lines
    if (inCondition) {
      if (conditionMet && !skipUntilEnd) {
        result += line + '\n';
      }
    } else {
      result += line + '\n';
    }
  }
  
  return result;
}
