import { PluginItem } from "@babel/core";
import * as t from "@babel/types";
import { transformWithPlugins } from "../../babel-utils.js";
import beautifier from "babel-plugin-transform-beautifier";
import exp from "constants";
import {  
  VariableDeclaration,  
  FunctionDeclaration,  
  ClassDeclaration,  
  Identifier,
  VariableDeclarator,
} from '@babel/types'; 
//import { VariableDeclaration } from "typescript/lib/tsserverlibrary.js";
//import { VariableDeclaration } from "@babel/types";
// import { VariableDeclaration } from "typescript";

type VariableDeclarationKind = 'var' | 'let' | 'const' | 'using' | 'await using';
type BindingKind = 'var' | 'let' | 'const' | 'module' | 'hoisted' | 'param' | 'local';
const convertVoidToUndefined: PluginItem = {
  visitor: {
    // Convert void 0 to undefined
    UnaryExpression(path) {
      if (
        path.node.operator === "void" &&
        path.node.argument.type === "NumericLiteral"
      ) {
        path.replaceWith({
          type: "Identifier",
          name: "undefined"
        });
      }
    }
  }
};

const flipComparisonsTheRightWayAround: PluginItem = {
  visitor: {
    // If a variable is compared to a literal, flip the comparison around so that the literal is on the right-hand side
    BinaryExpression(path) {
      const node = path.node;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mappings: any = {
        "==": "==",
        "!=": "!=",
        "===": "===",
        "!==": "!==",
        "<": ">",
        "<=": ">=",
        ">": "<",
        ">=": "<="
      };
      if (
        t.isLiteral(node.left) &&
        !t.isLiteral(node.right) &&
        mappings[node.operator]
      ) {
        path.replaceWith({
          ...node,
          left: node.right,
          right: node.left,
          operator: mappings[node.operator]
        });
      }
    }
  }
};

const makeNumbersLonger: PluginItem = {
  visitor: {
    // Convert 5e3 to 5000
    NumericLiteral(path) {
      if (
        typeof path.node.extra?.raw === "string" &&
        path.node.extra?.raw?.includes("e")
      ) {
        path.replaceWith({
          type: "NumericLiteral",
          value: Number(path.node.extra.raw)
        });
      }
    }
  }
};

// const avoidReDeclare: PluginItem = {
//   visitor: {  
//     Program: {  
//       enter(path, state) {  
//         // 初始化作用域数据  
//         state.declaredVariables = new Set<string>();  
//       },  
//     },  

 
//     VariableDeclaration(path, state) {
//       const scope = path.scope;
//       const kind = path.node.kind as VariableDeclarationKind;

//       if (kind !== 'var' && kind !== 'let' && kind !== 'const') {
//         return;
//       }

//       path.get('declarations').forEach(declaration => {
//         const id = declaration.get('id');

//         if (id.isIdentifier()) {
//           const name = id.node.name;

//           const binding = scope.getBinding(name);
//           if (binding && binding.scope === scope) {
//             console.warn(`变量 "${name}" 在此作用域中被多次声明。`);
//           } else {
//             scope.registerBinding(kind, declaration);
//             state.declaredVariables.add(name);
//           }
//         } else if (id.isArrayPattern() || id.isObjectPattern()) {
//           const elements = id.isArrayPattern() ? id.get('elements') : id.get('properties');
//           elements.forEach(element => {
//             if (element.isIdentifier()) {
//               const name = element.node.name;

//               const binding = scope.getBinding(name);
//               if (binding && binding.scope === scope) {
//                 console.warn(`变量 "${name}" 在此作用域中被多次声明。`);
//               } else {
//                 scope.registerBinding(kind, element);
//                 state.declaredVariables.add(name);
//               }
//             }
//           });
//         }
//       });
//     },
//     FunctionDeclaration(path, state) {
//       const name = path.node.id?.name;

//       if (name) {
//         const scope = path.scope;
//         const binding = scope.getBinding(name);

//         if (binding && binding.scope === scope) {
//           console.warn(`函数 "${name}" 在此作用域中被多次声明。`);
//         } else {
//           scope.registerBinding('hoisted', path);
//           state.declaredVariables.add(name);
//         }
//       }
//     }, 

//     ClassDeclaration(path, state) {
//       const name = path.node.id?.name;

//       if (name) {
//         const scope = path.scope;
//         const binding = scope.getBinding(name);

//         if (binding && binding.scope === scope) {
//           console.warn(`类 "${name}" 在此作用域中被多次声明。`);
//         } else {
//           scope.registerBinding('let', path);
//           state.declaredVariables.add(name);
//         }
//       }
//     },
//   },  
// }

export default async (code: string): Promise<string> =>
  transformWithPlugins(code, [
    //avoidReDeclare,
    convertVoidToUndefined,
    flipComparisonsTheRightWayAround,
    makeNumbersLonger,
    beautifier
  ]);
