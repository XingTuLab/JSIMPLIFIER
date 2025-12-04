import fs from 'fs';
import recast from 'recast';
import { parseModule } from 'meriyah';
import { namedTypes, builders as b, visit } from 'ast-types';


/**
 * Determine if parentheses are needed for expressions in object literal spread operators
 * @param node Expression node
 */
function needsParenthesesInSpread(
  node: recast.types.namedTypes.Expression
): boolean {
  // Expression types that don't need parentheses
  const typesNotNeedParentheses = [
    'Identifier', // Identifier, e.g., a, b, obj
    'Literal', // Literal, e.g., 123, "abc", true
    'ThisExpression', // this keyword
    'Super', // super keyword
    'ObjectExpression', // Object literal
    'ArrayExpression', // Array literal
  ];

  // Use type guard function
  if (isMemberExpression(node)) {
    return needsParenthesesInMemberExpression(node);
  }

  return !typesNotNeedParentheses.includes(node.type);
}

/**
 * Type guard function to determine if node is MemberExpression
 * @param node Expression node
 */
function isMemberExpression(
  node: recast.types.namedTypes.Expression
): node is recast.types.namedTypes.MemberExpression {
  return node.type === 'MemberExpression';
}

/**
 * Determine if object and property in member expression need parentheses
 * @param node Member expression node
 */
function needsParenthesesInMemberExpression(
  node: recast.types.namedTypes.MemberExpression
): boolean {
  // If property is computed e.g., obj[expr], need to check property expression
  if (node.computed && needsParenthesesInSpread(node.property)) {
    return true;
  }

  // Check if object part needs parentheses
  if (needsParenthesesInSpread(node.object)) {
    return true;
  }

  return false;
}


export async function replaceope(
  code: string,
  filePath: string
): Promise<string> {
  // Define custom parser options using Meriyah
  const parserOptions = {
    parser: {
      parse(source: string) {
        return parseModule(source, {
          next: true,            // Enable all next-generation syntax (latest features)
          loc: true,             // Preserve location information
          ranges: true,          // Preserve range information
          raw: true,             // Preserve raw strings
          //directives: true,      // Preserve directives (e.g., 'use strict')
          // tokens: true,        // Enable if token information needed
          // comments: true,      // Enable if comment information needed
        });
      },
    },
  };

  var ast;
  // Use Recast to parse code, passing custom parser options
  try{
    ast = recast.parse(code, parserOptions);
  }catch(error:any) {
    console.log(error);
    //console.log(code)
  }

  // Traverse AST, find and replace ||= and &&= operators
// Traverse AST, find and replace ||= and &&= operators
recast.types.visit(ast, {
  visitAssignmentExpression(path) {
    const node = path.node;
    const operator = node.operator;

    if (operator === '||=' || operator === '&&=') {
      const left = node.left;
      const right = node.right;

      // Replace logical assignment operators with regular assignment expressions
      // x ||= y -> x = x || y
      // x &&= y -> x = x && y
      const newOperator = '=';
      const logicalOperator = operator === '||=' ? '||' : '&&';

      const newRight = {
        type: 'LogicalExpression',
        operator: logicalOperator,
        left: left,
        right: right,
      };

      const newAssignment = {
        type: 'AssignmentExpression',
        operator: newOperator,
        left: left,
        right: newRight,
      };

      // Replace original assignment expression with new assignment expression
      path.replace(newAssignment);
    }

    // Continue traversal
    this.traverse(path);
  },
  // New: Handle spread operators in object literals
  visitObjectExpression(path) {
    const node = path.node;
    const properties = node.properties;

    properties.forEach((prop, index) => {
      if (prop.type === 'SpreadElement') {
        const argument = prop.argument;

        if (needsParenthesesInSpread(argument)) {
          // Wrap expression with parentheses if needed
          const newArgument = recast.types.builders.parenthesizedExpression(
            argument
          );
          prop.argument = newArgument;
          console.log(prop.argument)
        }
      }
    });

    // Continue traversal
    this.traverse(path);
  },
});
// Add necessary parentheses
//addNecessaryParentheses(ast);
//  console.log(ast.program.body[0].expression.properties[0].argument)
  // Convert AST back to code
  const output = recast.print(ast).code;
  //console.log(output)
  // Write modified code back to file
  fs.writeFileSync(filePath, output, 'utf8');
  return output;
}
