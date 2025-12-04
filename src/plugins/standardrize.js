import { unwatchFile } from 'fs';
import { createRequire } from 'module';
//import { elements } from 'webpack/83.js';
const require = createRequire(import.meta.url);
const meriyah = require('meriyah');
const estraverse = require('estraverse');
const escodegen = require('escodegen');
const builder = require('estree-builder');
const generator = require('@babel/generator').default;
function transformNode(node) {
    if (node.type === 'ChainExpression') {
      return transformChainExpression(node.expression);
    } else if (node.type === 'MemberExpression' || node.type === 'CallExpression') {

      return transformChainExpression(node);
    } else {

      return node;
    }
  }
// Transform ChainExpression
function transformChainExpression(node) {
    if (node.type === 'MemberExpression') {
      const object = transformNode(node.object);
      const property = node.property;
      const computed = node.computed;
  
      // Check if object is optional chain
    //   const transformedObject =
    //     object.type === 'ChainExpression'
    //       ? transformChainExpression(object.expression)
    //       : object;
  
      return {
        type: 'ConditionalExpression',
        test: {
          type: 'BinaryExpression',
          operator: '!=',
          left: object,
          right: {
            type: 'Literal',
            value: null,
            raw: 'null'
          },
        },
        consequent: {
          type: 'UnaryExpression',
          operator: 'void',
          argument: {
            type: 'Literal',
            value: 0,
            raw: 0
          },
          prefix:true
        },
        alternate: {
          type: 'MemberExpression',
          computed: computed,
          object: object,
          property: property,
        },
      };
    } else if (node.type === 'CallExpression') {
      const callee = transformNode(node.callee);
      const args = node.arguments.map(transformNode);
  
      // Check if caller is optional chain
    //   const transformedCallee =
    //     callee.type === 'ChainExpression'
    //       ? transformChainExpression(callee.expression)
    //       : callee;
  
    //   const leftnode = 
    //     callee.type === 'MemberExpression'
    //       ? callee.object
    //       : transformedCallee
    //   if(leftnode.type ==='ChainExpression'){
    //     leftnode = transformChainExpression(leftnode.expression)
    //   }
      return {
        type: 'ConditionalExpression',
        test: {
          type: 'BinaryExpression',
          operator: '!=',
          left: callee,
          right: {
            type: 'Literal',
            value: null,
          },
        },
        consequent: {
            type: 'UnaryExpression',
            operator: 'void',
            argument: {
              type: 'Literal',
              value: 0,
              raw: 0
            },
            prefix:true
          },
        alternate: {
          type: 'CallExpression',
        //   callee: {
        //     type: transformedCallee.type,
        //     computed: false,
        //     object: transformedCallee.object,
        //     property: transformedCallee.property
        //   },
          callee: callee,
          arguments: args,
        },
      };
    } else {
      // If not node in optional chain, return directly
      return transformNode(node);
    }
  }

// Function to replace '??' operators with ternary expressions
function replaceNullishCoalescing(ast) {
    estraverse.replace(ast, {
        enter(node, parent) {
            // Check if the node is a LogicalExpression with operator '??'
            if (node.type === 'LogicalExpression' && node.operator === '??') {
                let left = node.left;
                const right = node.right;

                // Avoid evaluating 'left' multiple times by storing it in a temporary variable if necessary
                const needTempVar = !(
                    left.type === 'Identifier' ||
                    left.type === 'MemberExpression' ||
                    left.type === 'ThisExpression'
                );

                let tempVarName;
                let tempVarDeclaration;

                if (needTempVar) {
                    // Generate a unique temporary variable name
                    tempVarName = `_temp${node.start}`;

                    // Create a variable declaration: const _tempN = left;
                    tempVarDeclaration = {
                        type: 'VariableDeclaration',
                        declarations: [
                            {
                                type: 'VariableDeclarator',
                                id: { type: 'Identifier', name: tempVarName },
                                init: left
                            }
                        ],
                        kind: 'const'
                    };

                    // Replace 'left' with the temporary variable
                    left = { type: 'Identifier', name: tempVarName };
                }

                // Create the test expression: left != null
                const test = {
                    type: 'BinaryExpression',
                    operator: '!=',
                    left: left,
                    right: { type: 'Literal', value: null, raw: 'null' }
                };

                // Create the ternary expression: left != null ? left : right
                const newNode = {
                    type: 'ConditionalExpression',
                    test: test,
                    consequent: left,
                    alternate: right
                };

                if (needTempVar) {
                    // Return a sequence expression to include the temp variable declaration
                    return {
                        type: 'CallExpression',
                        callee: {
                            type: 'ArrowFunctionExpression',
                            params: [],
                            body: {
                                type: 'BlockStatement',
                                body: [
                                    tempVarDeclaration,
                                    {
                                        type: 'ReturnStatement',
                                        argument: newNode
                                    }
                                ]
                            },
                            expression: false
                        },
                        arguments: []
                    };
                } else {
                    // Simply replace the '??' expression with the ternary expression
                    return newNode;
                }
            }
        }
    });
}
//Transform object destructuring assignment containing RestElement
function transformRestElement(declarator, objectPattern, restElement) {
  const assignments = [];
  const excludedKeys = [];

  const sourceObject = declarator.init; // e.g., this.props

  objectPattern.properties.forEach(function(prop) {
      if (prop.type !== 'RestElement') {
          const keyName = prop.key.name || prop.key.value; // e.g., 'cssPlaceholder'
          excludedKeys.push(keyName);

          let left, init;

          if (prop.value.type === 'AssignmentPattern') {
              // Handle properties with default values
              left = prop.value.left;
              const defaultValue = prop.value.right;

              const memberExpr = {
                  type: 'MemberExpression',
                  computed: false,
                  object: sourceObject,
                  property: prop.key
              };

              init = {
                  type: 'ConditionalExpression',
                  test: {
                      type: 'BinaryExpression',
                      operator: '===',
                      left: memberExpr,
                      right: { type: 'Identifier', name: 'undefined' }
                  },
                  consequent: defaultValue,
                  alternate: memberExpr
              };

          } else {
              // Handle properties without default values
              left = prop.value;
              init = {
                  type: 'MemberExpression',
                  computed: false,
                  object: sourceObject,
                  property: prop.key
              };
          }

          assignments.push({
              type: 'VariableDeclaration',
              declarations: [{
                  type: 'VariableDeclarator',
                  id: left,
                  init: init
              }],
              kind: 'const'
          });
      }
  });

  const restVarName = restElement.argument.name;
  const restVarDeclaration = {
      type: 'VariableDeclaration',
      declarations: [{
          type: 'VariableDeclarator',
          id: {
              type: 'Identifier',
              name: restVarName
          },
          init: {
              type: 'ObjectExpression',
              properties: []
          }
      }],
      kind: 'const'
  };

  const forInStatement = {
      type: 'ForInStatement',
      left: {
          type: 'VariableDeclaration',
          declarations: [{
              type: 'VariableDeclarator',
              id: {
                  type: 'Identifier',
                  name: 'key'
              },
              init: null
          }],
          kind: 'var'
      },
      right: sourceObject,
      body: {
          type: 'BlockStatement',
          body: [
              {
                  type: 'IfStatement',
                  test: {
                      type: 'LogicalExpression',
                      operator: '&&',
                      left: {
                          type: 'BinaryExpression',
                          operator: '===',
                          left: {
                              type: 'CallExpression',
                              callee: {
                                  type: 'MemberExpression',
                                  computed: false,
                                  object: {
                                      type: 'ArrayExpression',
                                      elements: excludedKeys.map(key => ({
                                          type: 'Literal',
                                          value: key
                                      }))
                                  },
                                  property: {
                                      type: 'Identifier',
                                      name: 'indexOf'
                                  }
                              },
                              arguments: [{
                                  type: 'Identifier',
                                  name: 'key'
                              }]
                          },
                          right: {
                              type: 'UnaryExpression',
                              operator: '-',
                              argument: {
                                  type: 'Literal',
                                  value: 1,
                                  raw: '1'
                              },
                              prefix: true
                          }
                      },
                      right: {
                          type: 'CallExpression',
                          callee: {
                              type: 'MemberExpression',
                              computed: false,
                              object: {
                                  type: 'MemberExpression',
                                  computed: false,
                                  object: {
                                      type: 'Identifier',
                                      name: 'Object'
                                  },
                                  property: {
                                      type: 'Identifier',
                                      name: 'prototype'
                                  }
                              },
                              property: {
                                  type: 'Identifier',
                                  name: 'hasOwnProperty'
                              }
                          },
                          arguments: [
                              sourceObject,
                              { type: 'Identifier', name: 'key' }
                          ]
                      }
                  },
                  consequent: {
                      type: 'ExpressionStatement',
                      expression: {
                          type: 'AssignmentExpression',
                          operator: '=',
                          left: {
                              type: 'MemberExpression',
                              computed: true,
                              object: {
                                  type: 'Identifier',
                                  name: restVarName
                              },
                              property: {
                                  type: 'Identifier',
                                  name: 'key'
                              }
                          },
                          right: {
                              type: 'MemberExpression',
                              computed: true,
                              object: sourceObject,
                              property: {
                                  type: 'Identifier',
                                  name: 'key'
                              }
                          }
                      }
                  }
              }
          ]
      }
  };

  return [...assignments, restVarDeclaration, forInStatement];
}



function transformSpreadElement(node) {
  if (node && typeof node === 'object') {
    //console.log("object")
    // Recursively traverse child nodes
    for (let key in node) {
      if (node.hasOwnProperty(key)) {
        const child = node[key];
        if (Array.isArray(child)) {
          child.forEach(transformSpreadElement);
        } else if (typeof child === 'object' && child !== null) {
          transformSpreadElement(child);
        }
      }
    }

    // Handle SpreadElement in object expressions
    if (node.type === 'ObjectExpression') {
      const properties = node.properties;
      const hasSpreadElement = properties?.some(
        (prop) => prop.type === 'SpreadElement'
      ) || false;

      if (hasSpreadElement) {
        // Build Object.assign argument list
        const args = [];
        let currentPlainProps = [];

        properties.forEach((prop) => {
          if (prop.type === 'SpreadElement') {
                // Get actual argument
            const argument = prop.argument;
            // If plain properties accumulated before, add them as an object argument to args first
            if (currentPlainProps.length > 0) {
              const firstPropLoc = currentPlainProps[0].loc || {};
              const lastPropLoc =
                currentPlainProps[currentPlainProps.length - 1].loc || {};
              args.push({
                type: 'ObjectExpression',
                properties: currentPlainProps,
                loc: {
                  start: firstPropLoc.start || null,
                  end: lastPropLoc.end || null,
                },
              });
              currentPlainProps = [];
            }
            // Add SpreadElement's argument to args
            args.push(prop.argument);
          } else {
            // Accumulate plain properties
            currentPlainProps.push(prop);
          }
        });

        // Handle remaining plain properties
        if (currentPlainProps.length > 0) {
          const firstPropLoc = currentPlainProps[0].loc || {};
          const lastPropLoc =
            currentPlainProps[currentPlainProps.length - 1].loc || {};
          args.push({
            type: 'ObjectExpression',
            properties: currentPlainProps,
            loc: {
              start: firstPropLoc.start || null,
              end: lastPropLoc.end || null,
            },
          });
        }

         const replacementNode = {
            type: 'CallExpression',
            callee: {
              type: 'MemberExpression',
              object: { type: 'Identifier', name: 'Object' },
              property: { type: 'Identifier', name: 'assign' },
              computed: false,
              optional: false,
            },
            arguments: [
              { type: 'ObjectExpression', properties: [] },
              ...args,
            ],
            optional: false,
          };
          Object.keys(node).forEach((key) => delete node[key]);
          Object.assign(node, replacementNode);
        }

      }
    

    if (node.type === 'ArrayExpression') {
      const elements = node.elements;
      const hasSpreadElement = elements.some(
        (el) => el && el.type === 'SpreadElement'
      );

      if (hasSpreadElement) {

        const args = [];
        elements.forEach((el) => {
          if (el && el.type === 'SpreadElement') {
            args.push(el.argument);
          } else {

            args.push(el);
          }
        });


        const replacementNode = {
          type: 'CallExpression',
          callee: {
            type: 'MemberExpression',
            object: {
              type: 'ArrayExpression',
              elements: [],
            },
            property: {
              type: 'Identifier',
              name: 'concat',
            },
            computed: false,
          },
          arguments: args,
        };


        Object.keys(node).forEach((key) => delete node[key]);
        Object.assign(node, replacementNode);
      }
    }
  }
}



export function standard(ast){

  estraverse.replace(ast, {
    enter(node, parent) {
      if (node.type === 'VariableDeclaration') {

        let shouldReplaceNode = false;
        let newNodes = [];
  

        node.declarations.forEach((declarator, index) => {
          if (declarator.id.type === 'ObjectPattern') {
            const objectPattern = declarator.id;
            const restElement = objectPattern.properties.find(
              prop => prop.type === 'RestElement'
            );
  
            if (restElement) {

              shouldReplaceNode = true;
  
              const transformedNodes = transformRestElement(declarator, objectPattern, restElement);
  
              newNodes = newNodes.concat(transformedNodes);
            } else {
              newNodes.push({
                type: 'VariableDeclaration',
                declarations: [declarator],
                kind: node.kind
              });
            }
          } else {
            newNodes.push({
              type: 'VariableDeclaration',
              declarations: [declarator],
              kind: node.kind
            });
          }
        });
  
        if (shouldReplaceNode) {
          // Ensure parent node exists and has an available body array to replace node
          if (parent && Array.isArray(parent.body)) {
            const index = parent.body.indexOf(node);
            if (index !== -1) {
              // Replace current node with new node array in parent's body
              parent.body.splice(index, 1, ...newNodes);
            }
          } else if (parent && parent.type === 'Program') {
            // If parent node is Program type (root node of AST)
            const index = parent.body.indexOf(node);
            if (index !== -1) {
              parent.body.splice(index, 1, ...newNodes);
            }
          } else {
            // Handle other parent node types, e.g., IfStatement, ForStatement, etc.
            // You need to modify corresponding properties based on different parent node types
            // The following is an example for IfStatement case
            if (parent.type === 'IfStatement') {
              if (parent.consequent === node) {
                parent.consequent = {
                  type: 'BlockStatement',
                  body: newNodes
                };
              } else if (parent.alternate === node) {
                parent.alternate = {
                  type: 'BlockStatement',
                  body: newNodes
                };
              }
            } else {
              // If cannot handle, throw error or warning
              console.error(`Cannot replace node in parent node type ${parent.type}`);
            }
          }
        }
        // If no replacement needed, continue traversal
      }
  
      // Return undefined, continue traversal
    }
  });
  estraverse.traverse(ast, {
    enter(node) {
        if (
            node.type === 'FunctionExpression' ||
            node.type === 'ArrowFunctionExpression' ||
            node.type === 'FunctionDeclaration' 
            
        ) {
            const params = node.params;
            let paramIndex = 0;
            const newParams = [];
            params.forEach((param, index) => {
                if (param.type === 'ObjectPattern') {
                    let restElement;

                    // Separate rest element
                    param.properties = param.properties.filter((prop) => {
                        if (prop.type === 'RestElement') {
                            restElement = prop;
                            return false; // Remove from property list
                        }
                        return true;
                    });

                    if (restElement) {
                        // Add rest element as new parameter to end of parameter list
                        const newParam = {
                            type: 'Identifier',
                            name: restElement.argument.name
                        };
                        newParams.push(newParam);
                    }
                }

                
              })

          
              for (let i = 0; i < params.length; i++) {
                const param = params[i];
                if (param.type === 'AssignmentPattern' && param.left.type === 'ObjectPattern'){
                  const params = node.params;

            // Traverse function parameters, find object destructuring parameters containing RestElement

                  const objectPattern = param.left;
                    const properties = objectPattern.properties;

                    // Check if object destructuring contains RestElement (i.e., ...o)
                    let restElement = null;
                    let propertyNames = [];

                    for (let j = 0; j < properties.length; j++) {
                        const prop = properties[j];
                        if (prop.type === 'RestElement') {
                            restElement = prop;
                            // Remove RestElement from property list
                            properties.splice(j, 1);
                            j--;
                        } else {
                            // Collect existing property names
                            const key = prop.key;
                            const keyName = key.type === 'Identifier' ? key.name : key.value;
                            propertyNames.push(keyName);
                        }
                    }

                    if (restElement) {
                        // Create new parameter name, e.g., "_params"
                        const newParamName = '_params';

                        // Replace original parameter with new identifier
                        params[i] = {
                            type: 'AssignmentPattern',
                            left: {
                                type: 'Identifier',
                                name: newParamName
                            },
                            right: param.right // Preserve default value
                        };

                        // Insert variable declaration and assignment at start of function body
                        const functionBody = node.body.type === 'BlockStatement' ? node.body.body : [node.body];

                        // Create destructuring assignment statement (not including RestElement)
                        const destructuringStatement = {
                            type: 'VariableDeclaration',
                            declarations: [{
                                type: 'VariableDeclarator',
                                id: objectPattern, // Original object destructuring structure (excluding RestElement)
                                init: {
                                    type: 'Identifier',
                                    name: newParamName
                                }
                            }],
                            kind: 'const'
                        };

                        // Create assignment statement corresponding to RestElement
                        const restNamesArray = propertyNames.map(name => ({
                            type: 'Literal',
                            value: name
                        }));

                        const restElementName = restElement.argument.name;

                        const restAssignmentStatement = {
                            type: 'VariableDeclaration',
                            declarations: [{
                                type: 'VariableDeclarator',
                                id: {
                                    type: 'Identifier',
                                    name: restElementName
                                },
                                init: {
                                    type: 'CallExpression',
                                    callee: {
                                        type: 'MemberExpression',
                                        computed: false,
                                        object: {
                                            type: 'Identifier',
                                            name: 'Object'
                                        },
                                        property: {
                                            type: 'Identifier',
                                            name: 'fromEntries'
                                        }
                                    },
                                    arguments: [{
                                        type: 'CallExpression',
                                        callee: {
                                            type: 'MemberExpression',
                                            computed: false,
                                            object: {
                                                type: 'CallExpression',
                                                callee: {
                                                    type: 'MemberExpression',
                                                    computed: false,
                                                    object: {
                                                        type: 'Identifier',
                                                        name: 'Object'
                                                    },
                                                    property: {
                                                        type: 'Identifier',
                                                        name: 'fromEntries'
                                                    }
                                                  },
                                                  arguments: {
                                                    type: 'Identifier',
                                                    name: '_params'
                                                  }
                                                },
                                            property: {
                                              type: 'Identifier',
                                              name: 'filter'
                                            }
                                          },
                                          arguments: [{
                                            type: 'ArrowFunctionExpression',
                                            id: {
                                              params:  [{
                                                type: 'ArrayPattern',
                                                elements: [{
                                                  type: 'Identifier',
                                                  name: 'key'
                                                }]
                                              }]
                                            },
                                            body: {
                                              type: 'UnaryExpression',
                                              operator: '!',
                                              argument: {
                                                type: 'CallExpression',
                                                callee: {
                                                  type: 'MemberExpression',
                                                  computed: false,
                                                  object: {
                                                    type: 'ArrayExpression',
                                                    elements: restNamesArray
                                                  },
                                                  property: {
                                                    type: 'Identifier',
                                                    name: 'includes'
                                                  }
                                                },
                                                arguments: [{
                                                  type: 'Identifier',
                                                  name: 'key'
                                                }]
                                              },
                                              prefix: true,

                                            },
                                            generator: false,
                                            expression: true,
                                            async:false
                                          }]
                                        }]
                }
              }]
            };
        }
    }

}
        }
      }
    })
    estraverse.replace(ast, {
      enter: function(node, parent) {
        if (
          node.type === 'ArrowFunctionExpression' &&
          node.params &&
          node.params.length === 1 &&
          node.params[0].type === 'ArrayPattern'
        ) {
          const arrayPattern = node.params[0];
          const elements = arrayPattern.elements;
    
          // Create new parameter identifier, e.g., 'item'
          const newParam = { type: 'Identifier', name: 'item' };
    
          // // Replace original parameter
          // node.params = [newParam];
    
          // Add destructuring assignment at the very start of function body
          const bodyStatements = [];
    
          // Destructure e
          elements.forEach((element, index) => {
            if (element !== null && element.type === 'Identifier'){
              bodyStatements.push({
                type: 'VariableDeclaration',
                declarations: [{
                  type: 'VariableDeclarator',
                  id: { type: 'Identifier', name: element.name },
                  init: {
                    type: 'MemberExpression',
                    object: newParam,
                    property: { type: 'Literal', value: index },
                    computed: true
                  }
                }],
                kind: 'var'
              });
            }else if (element !== null && element.type === 'ObjectPattern'){
              const objectproperties = element.properties
              const propnames = []
              let restElem
              //const newproperties = []
                        // Destructure obj
              bodyStatements.push({
                type: 'VariableDeclaration',
                declarations: [{
                  type: 'VariableDeclarator',
                  id: { type: 'Identifier', name: 'obj' },
                  init: {
                    type: 'MemberExpression',
                    object: newParam,
                    property: { type: 'Literal', value: index },
                    computed: true
                  }
                }],
                kind: 'var'
              });
              objectproperties.forEach((property, num) => {
                if(property.key !== undefined && property.value !== undefined && property.key.type === 'Identifier' && property.value.type === 'Identifier'){
                  propnames.push(property.key.name)
                  bodyStatements.push({
                    type: 'VariableDeclaration',
                    declarations: [{
                      type: 'VariableDeclarator',
                      id: property.value,
                      init: {
                        type: 'MemberExpression',
                        object: { type: 'Identifier', name: 'obj' },
                        property: property.key,
                        computed: true
                      }
                    }],
                    kind: 'var'
                  });
                  
                }else if(property.key !== undefined && property.value !== undefined && property.key.type === 'Identifier' && property.value.type === 'AssignmentExpression'){
                  propnames.push(property.key.name)
                  bodyStatements.push({
                    type: 'VariableDeclaration',
                    declarations: [{
                      type: 'VariableDeclarator',
                      id: property.value.left,
                      init: {
                        type: 'ConditionalExpression',
                        test: {
                          type: 'BinaryExpression',
                          operator: '!==',
                          left: {
                            type: 'MemberExpression',
                            computed: false,
                            object: { type: 'Identifier', name: 'obj' },
                            property: property.key
                          },
                          right: { type: 'Identifier', name: undefined}
                        },
                        consequent: {
                          type: 'MemberExpression',
                          computed: false,
                          object:  { type: 'Identifier', name: 'obj' },
                          property: property.key
                        },
                        alternate: property.value.right
                      }
                    }],
                    kind: 'var'
                  });
                }else if(property.type === 'RestElement'){
                  restElem = property.argument
                  bodyStatements.push({
                    type: 'VariableDeclaration',
                    declarations: [{
                      type: 'VariableDeclarator',
                      id: property.argument,
                      init: {
                        type: 'ObjectExpression',
                        properties: []
                      }
                    }],
                    kind: 'var'
                  });
                  bodyStatements.push({
                    type: 'ExpressionStatement',
                    expression: {
                      type: 'AssignmentExpression',
                      operator: '=',
                      left: property.argument,
                      right: {
                        type: 'CallExpression',
                        callee: {
                          type: 'MemberExpression',
                          computed: false,
                          object: {
                            type: 'Identifier',
                            name: 'Object'
                          },
                          property: {
                            type: 'Identifier',
                            name: 'assign'
                          }
                        },
                        arguments: [{
                          type: 'ObjectExpression',
                          properties: []
                        },
                      {
                        type:'Identifier',
                        name: 'obj'
                      }]
                      }
                    }
                  })
                }
              })
              // bodyStatements.push({
              //   type: 'ForInStatement',
              //   left: {
              //     type: 'VariableDeclaration',
              //     declarations: {
              //       type: 'VariableDeclarator',
              //       id: {type: 'Identifier', name: 'key'}
              //     },
              //     kind: 'var'
              //   },
              //   right: {type: 'Identifier', name: 'obj'},
              //   body: {
              //     type: 'BlockStatement',
              //     body: [{
                    
              //     }]
              //   }
              // })
              if(restElem){
                propnames.forEach((name) => {
                  bodyStatements.push({
                    type: 'ExpressionStatement',
                    expression: {
                      type: 'UnaryExpression',
                      operator: 'delete',
                      argument: {
                        type: 'MemberExpression',
                        computed: false,
                        object: restElem,
                        property: {
                          type: 'Identifier',
                          name: name
                        }
                      },
                      prefix: true
                    }
                  })
                })
              }
            }
          })

                // If original function body is a single expression, convert to block statement

          return {
            type: 'FunctionExpression',
            id: null,
            params:[{
                type: 'Identifier',
                name: 'item'
              }],
            body: {
              type: 'BlockStatement',
              body: bodyStatements
            }
          }


        }
      }
    });
    estraverse.replace(ast, {
      enter: function(node, parent){
        if(node.type === 'AssignmentExpression' &&
          ((node.left && node.left.type === 'ObjectPattern') ||
          (node.right && node.right.type === 'ObjectPattern'))
        ){
          var objectpa;
          var obj;
          const assignexpressionstate = []
          if(node.left && node.left.type === 'ObjectPattern'){
            //console.log('left')
            objectpa = node.left.properties;
            obj = node.right;
            const propName = [];
            var rest;
            objectpa.forEach((prop, index) => {
              if(prop.type === 'Property'){
                propName.push(prop.key.name)
                assignexpressionstate.push({

                  type: 'AssignmentExpression',
                  operator: '=',
                  left: prop.value,
                  right: {
                    type: 'MemberExpression',
                    computed: false,
                    object: obj,
                    property: prop.key
                  }
                
              })
              }else if(prop.type === 'RestElement'){

                rest = prop;
                assignexpressionstate.push({

                    type: 'AssignmentExpression',
                    operator: '=',
                    left: prop.argument,
                    right: {
                      type: 'CallExpression',
                      callee: {
                        type: 'MemberExpression',
                        computed: false,
                        object: {type: 'Identifier', name: 'Object'},
                        property: {
                          type: 'Identifier',
                          name: 'assign'
                      }
                    },
                    arguments: [{
                      type: 'ObjectExpression',
                      properties: []
                    },
                  obj]
                  }
                })
              }
            })
            if(rest){
              propName.forEach((name,index) => {
                assignexpressionstate.push({

                    type: 'UnaryExpression',
                    operator: 'delete',
                    argument: {
                      type: 'MemberExpression',
                      computed: false,
                      object: rest.argument,
                      property: {
                        type: 'Identifier',
                        name: name
                      }
                    },
                    prefix: true
                  
                })
              })
            }
          }
          if(node.right && node.right.type === 'ObjectPattern'){
            objectpa = node.right.properties;
            //objectpa = node.left.properties;
            obj = node.left;
            const propName = [];
            var rest;
            objectpa.forEach((prop, index) => {
              if(prop.type === 'Property'){
                propName.push(prop.key.name)
                assignexpressionstate.push({

                  type: 'AssignmentExpression',
                  operator: '=',
                  left: prop.value,
                  right: {
                    type: 'MemberExpression',
                    computed: false,
                    object: obj,
                    property: prop.key
                  
                }
              })
              }else if(prop.type === 'RestElement'){
                rest = prop;
                assignexpressionstate.push({

                    type: 'AssignmentExpression',
                    operator: '=',
                    left: prop.argument,
                    right: {
                      type: 'CallExpression',
                      callee: {
                        type: 'MemberExpression',
                        computed: false,
                        object: {type: 'Identifier', name: 'Object'},
                        property: {
                          type: 'Identifier',
                          name: 'assign'
                        }
                      },
                      arguments: [{
                        type: 'ObjectExpression',
                        properties: []
                      },
                    obj]
                    
                  }
                })
              }
            })
            if(rest){
              propName.forEach((name,index) => {
                assignexpressionstate.push({

                    type: 'UnaryExpression',
                    operator: 'delete',
                    argument: {
                      type: 'MemberExpression',
                      computed: false,
                      object: rest.argument,
                      property: {
                        type: 'Identifier',
                        name: name
                      }
                    },
                    prefix: true
                  
                })
              })
            }
          }
          if (assignexpressionstate.length > 0) {
            // Find current node's position in parent node
            let containerProperty = null;
            let indexInContainer = -1;
    
            for (let prop in parent) {
              if (Array.isArray(parent[prop])) {
                const index = parent[prop].indexOf(node);
                if (index !== -1) {
                  containerProperty = prop;
                  indexInContainer = index;
                  break;
                }
              }
            }
    
            if (containerProperty && indexInContainer !== -1) {
              // Replace current node with multiple nodes
              parent[containerProperty].splice(indexInContainer, 1, ...assignexpressionstate);
              // Return VisitorOption.Remove, indicating current node has been processed
              return estraverse.VisitorOption.Remove;
            } else {
              // If parent node is not an array, it may also be a single property
              // Directly replace parent node's property
              for (let prop in parent) {
                if (parent[prop] === node) {
                  // Since cannot replace single property with multiple, need to replace parent node with a BlockStatement
                  parent[prop] = {
                    type: 'BlockStatement',
                    body: assignexpressionstate.map(expr => ({ type: 'ExpressionStatement', expression: expr }))
                  };
                  // Return VisitorOption.Skip, skip newly added nodes
                  return estraverse.VisitorOption.Skip;
                }
              }
            }
          }
        }
      }
    })
  // Transform AST
transformSpreadElement(ast);
// Operator ||= &&= conversion
estraverse.traverse(ast, {
  enter(node, parent) {
    // Handle AssignmentExpression
    if (node.type === 'AssignmentExpression') {
      const operator = node.operator;

      if (operator === '||=' || operator === '&&=') {
        const left = node.left;
        const right = node.right;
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

        // Replace logical assignment operator with regular assignment expression
        // x ||= y -> x = x || y
        // x &&= y -> x = x && y
        this.skip(); // Skip current node's child traversal, as we've already processed it
        return newAssignment; // Return new node, estraverse will automatically replace
      }
    }
  }
})

// Traverse AST, find empty catch blocks and catch statements missing parameters
estraverse.traverse(ast, {
  enter(node, parent) {
    // Detect if node is CatchClause
    if (node.type === 'CatchClause') {
      const catchClause = node;
      // Detect if catch statement is missing parameter
      if (!catchClause.param) {
        // If missing parameter, add one, e.g.: Identifier 'e'
        catchClause.param = {
          type: 'Identifier',
          name: 'e',
        };
      }
      // Get catch block's body
      const catchBody = catchClause.body;
      // Detect if catch block is empty
      if (catchBody.body.length === 0) {
        // Add an empty statement or comment to empty catch block
        catchBody.body.push({
          type: 'ExpressionStatement',
          expression: {
            type: 'Literal',
            value: null,
            raw: 'null',
          }
        });
      }
    }
  }
});
// Traverse AST, replace ChainExpression t = e?.getAttribute('content') || null;
estraverse.replace(ast, {
  enter(node, parent) {
    if (node.type === 'ChainExpression') {
      return transformChainExpression(node.expression);
    }
  },
});
// Used to store static property assignment statements outside class
const additionalStatements = [];
// Store class declaration nodes and their parent nodes
const classDeclarations = [];
// Solve issue where propertydefination cannot be parsed by escodegen
estraverse.traverse(ast, {
  enter(node, parent) {
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      // Store class declaration nodes and their parent nodes
      classDeclarations.push({ node, parent });
    }
    if (node.type === 'ClassBody') {
      // Store references to nodes that need to be removed
      const nodesToRemove = [];
      // Store instance property assignment statements
      const instanceAssignments = [];
      // Before starting traversal, find if constructor exists
      let constructorMethod = node.body.find(
        (el) =>
          el.type === 'MethodDefinition' &&
          el.kind === 'constructor' &&
          !el.static
      );
      node.body.forEach((element, index) => {
        if (element.type === 'PropertyDefinition') {
          //console.log(element)
          const classNode = parent;
          const className = classNode.id ? classNode.id.name : null;

          // Determine if the property key is a simple identifier
          const isIdentifierKey = element.key.type === 'Identifier' && !element.computed;
          const isLiteralKey = element.key.type === 'Literal' && typeof element.key.value === 'string';
          const isNumericKey = element.key.type === 'Literal' && typeof element.key.value === 'number';
          const isSimpleKey = isIdentifierKey && !element.computed;
          const computed = !(isIdentifierKey || isLiteralKey);

          if (element.static) {
            if (!className) {
              throw new Error('Cannot transform static property in an anonymous class.');
            }
            // Static property: Convert to ClassName[Key] = Value;
            const assignmentExpression = {
              type: 'ExpressionStatement',
              expression: {
                type: 'AssignmentExpression',
                operator: '=',
                left: {
                  type: 'MemberExpression',
                  object: { type: 'Identifier', name: className },
                  property: element.key,
                  computed: computed,
                  optional: false,
                },
                right: element.value || { type: 'Literal', value: null },
              },
            };
            // Add to additional statements
            additionalStatements.push(assignmentExpression);
            // Record nodes that need to be removed
            nodesToRemove.push(element);
          } else {

            // Create assignment expression
            const assignmentExpression = {
              type: 'ExpressionStatement',
              expression: {
                type: 'AssignmentExpression',
                operator: '=',
                left: {
                  type: 'MemberExpression',
                  object: { type: 'ThisExpression' },
                  property: element.key,
                  computed: computed,
                  optional: false,
                },
                right: element.value || { type: 'Literal', value: null },
              },
            };
            // Add assignment statements to instance assignment array
            instanceAssignments.push(assignmentExpression);
            // Record nodes that need to be removed
            nodesToRemove.push(element);
          }
        }
      });
      // Remove processed nodes
      node.body = node.body.filter(el => !nodesToRemove.includes(el));
      //console.log(instanceAssignments)
      // Process constructor after traversal completes
      if (instanceAssignments.length > 0) {
        if (constructorMethod) {
          // If constructor already exists, add assignment statements to start of constructor
          constructorMethod.value.body.body.unshift(...instanceAssignments);
        } else {
          // If constructor doesn't exist, create a new constructor
          const constructorFunction = {
            type: 'MethodDefinition',
            kind: 'constructor',
            static: false,
            computed: false,
            key: { type: 'Identifier', name: 'constructor' },
            value: {
              type: 'FunctionExpression',
              id: null,
              params: [],
              body: {
                type: 'BlockStatement',
                body: instanceAssignments,
              },
              generator: false,
              async: false,
            },
          };
          // Add new constructor to class body
          node.body.unshift(constructorFunction);
        }
      }

    }
  },
});
// If there are additional statements, need to add them after class declaration
if (additionalStatements.length > 0) {
  classDeclarations.forEach(({ node: classNode, parent }) => {
    let bodyArray;

    // Based on parent node type, get its body array
    if (parent.type === 'Program') {
      bodyArray = parent.body;
    } else if (parent.type === 'BlockStatement') {
      bodyArray = parent.body;
    } else if (parent.type === 'ExportDefaultDeclaration' || parent.type === 'ExportNamedDeclaration') {
      // If class is exported, need to get parent's parent node
      bodyArray = ast.program ? ast.program.body : ast.body;
    } else {
      // Other cases, handle based on actual situation
      return;
    }

    const index = bodyArray.indexOf(classNode);
    if (index !== -1) {
      // Insert additional static property assignment statements after class declaration
      bodyArray.splice(index + 1, 0, ...additionalStatements);
    }
  });
}
// After traversal completes, add additional statements to AST root node's body
//console.log(additionalStatements)
//ast.body = ast.body.concat(additionalStatements);
//console.log(ast.body[0].body)
//console.log(ast.body[0].body)
// Traverse AST, replace ChainExpression t = e?.getAttribute('content') || null;
estraverse.replace(ast, {
    enter(node, parent) {
      if (node.type === 'ChainExpression') {
        return transformChainExpression(node.expression);
      }
    },

  });
// Add additional static property assignment statements at AST top level
ast.body = ast.body.concat(additionalStatements);
// Traverse and modify AST to handle ??=
estraverse.replace(ast, {
  enter(node, parent) {
      // Find LogicalAssignmentExpression node
      if (node.type === 'AssignmentExpression' && node.operator === '??=') {
          // Replace with x = x ?? y
          return {
              type: 'AssignmentExpression',
              operator: '=',
              left: node.left,
              right: {
                  type: 'LogicalExpression',
                  operator: '??',
                  left: node.left,
                  right: node.right
              }
          };
      }
  }
});
// Perform the replacement
replaceNullishCoalescing(ast);
// Convert await import
// Traverse and modify AST
estraverse.replace(ast, {
  enter(node, parent) {
    // If node type is ImportExpression, i.e., import() expression
    if (node.type === 'ImportExpression') {
      // Construct a new CallExpression to replace ImportExpression
      const newNode = {
        type: 'CallExpression',
        callee: {
          type: 'MemberExpression',
          computed: false,
          object: {
            type: 'Identifier',
            name: 'Promise',
          },
          property: {
            type: 'Identifier',
            name: 'resolve',
          },
        },
        arguments: [node.source], // Use original import() parameter
        loc: node.loc, // Preserve location information
      };
      
      // Return new node, estraverse will automatically replace
      return newNode;
    }
  },
});
//console.log(JSON.stringify(ast, null, 2)); 
// 3. Generate transformed code
const transformedCode = escodegen.generate(ast);
//const transformedCode = generator(ast, {});
//console.log(transformedCode)
return transformedCode;
}
