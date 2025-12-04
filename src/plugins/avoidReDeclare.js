import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const estraverse = require('estraverse');

function isNameInScopeStack(name, scopeStack) {
  for (let i = scopeStack.length - 1; i >= 0; i--) {
    const scope = scopeStack[i];
    // Add type check to ensure scope is an object
    if (typeof scope !== 'object' || scope === null) {
      // return false;
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(scope, name)) {
      return true;
    }
  }
  return false;
}

function getUniqueName(name, scopeStack) {
  let index = 1;
  let newName = `${name}_${index}`;
  while (isNameInScopeStack(newName, scopeStack)) {
    index++;
    newName = `${name}_${index}`;
  }
  return newName;
}

export function avoidReDeclare(ast) {
  const scopeStack = [{}];

  estraverse.traverse(ast, {
    enter(node, parent) {
      if (
        //node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'BlockStatement'
      ) {
        scopeStack.push({});
      }

      const currentScope = scopeStack[scopeStack.length - 1];

      if (node.type === 'VariableDeclaration') {
        node.declarations.forEach((decl) => {
          const name = decl.id.name;
          //console.log('VariableDeclaration', name);
          if (isNameInScopeStack(name, scopeStack)) {
            const newName = getUniqueName(name, scopeStack);
            decl.id.name = newName;
            currentScope[name] = newName;
          } else {
            currentScope[name] = name;
          }
        });
      } else if (node.type === 'FunctionDeclaration') {
        const name = node.id.name;
        // console.log('FunctionDeclaration', name);
        // console.log('scopeStack', scopeStack);
        if (isNameInScopeStack(name, scopeStack)) {
          //console.log('FunctionDeclaration', name, 'is already declared in the scope stack');
          const newName = getUniqueName(name, scopeStack);
          node.id.name = newName;
          currentScope[name] = newName;
        } else {
          currentScope[name] = name;
        }
      } else if (node.type === 'Identifier') {
        // Skip identifier types for declarations
        if (
          (parent.type === 'VariableDeclarator' && parent.id === node) ||
          (parent.type === 'FunctionDeclaration' && parent.id === node) ||
          (parent.type === 'FunctionExpression' && parent.id === node) ||
          (parent.type === 'ClassDeclaration' && parent.id === node) ||
          (parent.type === 'ClassExpression' && parent.id === node) ||
                    // Skip label identifiers (Label, Break, Continue)
          (parent.type === 'LabeledStatement' && parent.label === node) ||
          (parent.type === 'BreakStatement' && parent.label === node) ||
          (parent.type === 'ContinueStatement' && parent.label === node)
        ) {
          return;
        }
        // if(parent.type === 'FunctionDeclaration' && parent.id === node) {
        //   const name = node.id.name;
        //   if (isNameInScopeStack(name, scopeStack)) {
        //     const newName = getUniqueName(name, scopeStack);
        //     node.id.name = newName;
        //     currentScope[name] = newName;
        //   } else {
        //     currentScope[name] = name;
        //   }
        // }
        const name = node.name;
        for (let i = scopeStack.length - 1; i >= 0; i--) {
          const scope = scopeStack[i];
          // Add type check to ensure scope is an object
          if (typeof scope !== 'object' || scope === null) {
            continue;
          }
          if (Object.prototype.hasOwnProperty.call(scope, name) && name !== 'undefined') {
            node.name = scope[name];
            break;
          }
        }
      } else if (
        node.type === 'MemberExpression' &&
        !node.computed
      ) {
        return;
      } else if (node.type === 'Property' && !node.computed) {
        return;
      }
    },

    leave(node, parent) {
      if (
        //node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'BlockStatement'
      ) {
        if (scopeStack.length > 0) {
          scopeStack.pop();
        }
      }
    },
  });

  return ast;
}