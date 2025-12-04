import prettier from "prettier";

export default async (code: string): Promise<string> =>{
  const escapedString = code
     .replace(/\\/g, '\\'); // Escape slashes 
  prettier.format(escapedString, { parser: "babel" });
  //console.log("prettier parse success")
  return escapedString;
}
