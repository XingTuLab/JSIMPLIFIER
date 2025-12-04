
export function decode(data) {
    //fs.readFile(inputFilePath, 'utf8', (err, data) => {


        // Assume file contains obfuscated code

        //console.log(data);
        
        data = data.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
        //console.log(data.length);
        if(data.length >= 300000){
            return data;
        }
        //console.log(data);
        //console.log(data);
        const regex = /function(.*?)\{(.*?)\.push(.*?)\.pop(.*?)(\}\s*)+/g;
        const vm_name = /function\s*(.*?)\(/g
        let match;
        let match2;
        let matchedCode = [];
        let unmatchedCode = data;

        let matchflag = false;
        let iterations = 0;  
        const maxIterations = 1000; // Set maximum iteration count  
        
        do {  
            //console.log('Iteration: ' + iterations);
            match = regex.exec(unmatchedCode);  
            if (match !== null) {  
                //console.log("Matched code: " + match[0]);
                matchflag = true;  
                matchedCode.push(match[0]);  
                unmatchedCode = unmatchedCode.replace(match[0], '');  
            }    
        } while (match !== null);  
        //console.log(matchedCode[0]);
        //console.log(unmatchedCode);
        //var stack = []
        //stack = eval(matchedCode[0]);
        //console.log(matchedCode);
        //console.log(_0xbd18dc)
        if(matchflag){
            match2 = vm_name.exec(data);
        //let decodedCode = data;
        //console.log(match2);
 
            if (unmatchedCode !== null && match2 !== null) {
            //eval(match[0]);
            // console.log(unmatchedCode);
            //console.log(match2[1]);
                if(unmatchedCode.includes(match2[1])){
                //console.log(match2);
                    const pattern = match2[1]
                    const regex2 = new RegExp(`(${pattern})\\((.*?)\\)`, 'g'); // Use RegExp constructor
                    const regexbody= /\{(.*?)\.push(.*?)\.pop(.*?)(\}\s*)+/g; // Use RegExp constructor
                    const regexop = /function(.*?)\((.*?)\)/g;
                    let matchop;
                    let matchbody;
                    let match3;
                    match3 = regex2.exec(unmatchedCode)
                    matchbody = regexbody.exec(matchedCode[0])
                    matchop = regexop.exec(matchedCode[0])
                    if (match3 !== null) {
                    //console.log(match3);
                        unmatchedCode = unmatchedCode.replace(match3[0], eval('(function('+matchop[2]+'){ '+matchbody[0]+ '})('+match3[2]+')'));
                    }
                //unmatchedCode = unmatchedCode.replace(match2[1], '_0xbd18dc');
                }
            }
        }
        //console.log(unmatchedCode);
        return unmatchedCode;

    //});
}