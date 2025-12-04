import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const t = require("@babel/types");
const types = require("@babel/types");
const parser = require("@babel/parser");
const fs = require('fs');
const template = require("@babel/template").default;
const traverse = require("@babel/traverse").default;
const generator = require("@babel/generator").default;
function containsSequenceExpression(path) {
  let containsSequence = false; // Depth-first traversal of current path and all its sub-paths
  path.traverse({
    "SequenceExpression|AssignmentExpression"(_path) {
      containsSequence = true;
      _path.stop(); // Stop traversal immediately after finding comma expression
    },
  });
  return containsSequence;
}

export const removeDeadCode = {

  SequenceExpression(path) {
    let { expressions } = path.node;
    let newExpressions = expressions.slice(0, -1);
    if (newExpressions.every((element) => types.isLiteral(element))) {
      //Can write own judgment function instead of isLiteral
      //If all elements are literal types, then: replace sequence expression node with last expression in array (expressions.at(-1)).
      path.replaceWith(expressions.at(-1));
    }
  },
  "IfStatement|ConditionalExpression"(path) {
    let { consequent, alternate } = path.node; //consequent (if branch) and alternate (else branch)
    let testPath = path.get("test");

    if (
      testPath.isSequenceExpression() ||
      testPath.isAssignmentExpression() ||
      containsSequenceExpression(testPath)
    ) {
      //Don't process comma expressions, assignment statements to prevent accidental deletion
      //If condition expression is Sequence Expression, Assignment Expression, or contains Sequence Expression, do not process, return directly.
      return;
    }

    //Use evaluateTruthy() method to evaluate condition expression, when result is true execute if branch, when false execute else branch or remove node.
    const evaluateTest = testPath.evaluateTruthy();
    if (evaluateTest === true) {
      if (types.isBlockStatement(consequent)) {
        consequent = consequent.body;
      }
      path.replaceWithMultiple(consequent);
      return;
    }
    if (evaluateTest === false) {
      if (alternate != null) {
        if (types.isBlockStatement(alternate)) {
          alternate = alternate.body;
        }
        path.replaceWithMultiple(alternate);
      } else {
        path.remove();
      }
    }
  },
  LogicalExpression(path) {
    let { left, operator, right } = path.node;

    let leftPath = path.get("left");

    if (
      leftPath.isSequenceExpression() ||
      leftPath.isAssignmentExpression() ||
      containsSequenceExpression(leftPath)
    ) {
      //Don't process comma expressions, assignment statements to prevent accidental deletion
      return;
    }

    const evaluateLeft = leftPath.evaluateTruthy();

    //If left expression value is already determined, then based on logical operator, can directly replace entire expression with left or right value.
    if (
      (operator == "||" && evaluateLeft == true) ||
      (operator == "&&" && evaluateLeft == false)
    ) {
      path.replaceWith(left);
      return;
    }
    if (
      (operator == "||" && evaluateLeft == false) ||
      (operator == "&&" && evaluateLeft == true)
    ) {
      path.replaceWith(right);
    }
  },
  "EmptyStatement|DebuggerStatement"(path) {
    path.remove();
  },

  VariableDeclarator(path) {
    let { node, scope, parentPath, parent } = path;

    let ancestryPath = parentPath.parentPath;

    if (
      ancestryPath.isForOfStatement({ left: parent }) ||
      ancestryPath.isForInStatement({ left: parent })
    ) {
      //Currently found these two need filtering
      return;
    }

    let { id, init } = node;

    if (
      !types.isIdentifier(id) ||
      types.isCallExpression(init) ||
      types.isAssignmentExpression(init)
    ) {
      //Currently only found assignment statements and call statements have issues. To be added later
      return;
    }

    let binding = scope.getBinding(id.name); //After re-parsing AST, binding will definitely exist;
    if (!binding) return;//Get binding of variable identifier in scope, if binding doesn't exist, return.

 // Check if other types of declarations exist in entire scope
    let hasOnlyVarDeclarations = true;
    let hasFunctionCalls = false; // New variable to check if there are function calls
    for (const [name, binding] of Object.entries(scope.bindings)) {
      if (binding.kind !== "var") {
        if (binding.referencePaths) {
          for (const refPath of binding.referencePaths) {
              if (refPath.isCallExpression()) {
                  hasFunctionCalls = true;
                  hasOnlyVarDeclarations = false;
                  break;
              }
          }
        }
        break;
      }
    }


    //console.log(hasOnlyVarDeclarations, hasFunctionCalls);
 // If scope only has var declarations, don't remove node
    if (hasOnlyVarDeclarations && !hasFunctionCalls) {
      return;
    }
    //Get binding information, including whether it's referenced (referenced), whether it's constant (constant), and constant violations (constantViolations).
    //Constant violations refer to cases where variables marked as constants are modified or reassigned in code.
    let { referenced, constant, constantViolations } = binding;

    //If variable is referenced or there are multiple constant violations, return.
    if (referenced || constantViolations.length > 1) {
      return;
    }

    //If variable is constant or first constant violation is current path, remove node corresponding to current path.
    if (constant || constantViolations[0] == path) {
      //console.log(parentPath.toString());
      path.remove();
    }
  },

  "ContinueStatement|BreakStatement|ReturnStatement|ThrowStatement"(path) {
    let AllNextSiblings = path.getAllNextSiblings(); //Get all subsequent sibling nodes
    for (let nextSibling of AllNextSiblings) {
      if (
        nextSibling.isFunctionDeclaration() ||
        nextSibling.isVariableDeclaration({ kind: "var" })
      ) {
        //Variable hoisting.....
        continue;
      }
      nextSibling.remove();
    }
  },
};

