
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const fs = require("fs");// File read/write
const parse = require("@babel/parser"); // Parse to AST
const traverse = require('@babel/traverse').default;// Traverse nodes
const t = require('@babel/types');// Types
const generator = require('@babel/generator').default;// AST to code



export function replaceWhile(path) {
    // Reverse control flow flattening
    var node = path.node;// Path node
    // Check if it's target node
    if (!(t.isBooleanLiteral(node.test) || t.isUnaryExpression(node.test)))
        // If while condition is not true or !![]
        return;
    if (!(node.test.prefix || node.test.value))
        // If value in while is not true
        return;
    if (!t.isBlockStatement(node.body))
        return;
    var body = node.body.body;
    if (!t.isSwitchStatement(body[0]) || !t.isMemberExpression(body[0].discriminant) || !t.isBreakStatement(body[1]))
        return;

    // Get array name and increment variable name
    var swithStm = body[0];
    var arrName = swithStm.discriminant.object.name;
    var argName = swithStm.discriminant.property.argument.name
    let arr = [];

    // Find previous sibling node of path node, i.e., node containing array, then get array
    let all_presibling = path.getAllPrevSiblings();
    // console.log(all_presibling)
    all_presibling.forEach(pre_path => {
        const {declarations} = pre_path.node;
        let { id, init } = declarations && declarations.length > 0 ? declarations[0] : { id: undefined, init: undefined };  
        if(id !== undefined && init !== undefined){
        if (arrName == id.name && init.type == 'CallExpression') {
            // Array node
            //console.log(init)
            if(init.callee.object!==undefined&&init.callee.object.value!==undefined){
                arr = init.callee.object.value.split('|');
                pre_path.remove()
            }
        }else if(arrName == id.name && init.type == 'ArrayExpression'){
            arr = init.elements.map(element => element.value);
            pre_path.remove()
        }
        if (argName == id.name) {
            // Increment variable node
            pre_path.remove()
        }
    }
    })

    // SwitchCase node collection
    var caseList = swithStm.cases;
    // Store case nodes extracted in correct order
    var resultBody = [];
    arr.map(targetIdx => {
        var targetBody = caseList[targetIdx].consequent;
        // Remove ContinueStatement block (continue statement)
        if (t.isContinueStatement(targetBody[targetBody.length-1]))
            targetBody.pop();
        resultBody = resultBody.concat(targetBody)
    });
    path.replaceInline(resultBody);
}


