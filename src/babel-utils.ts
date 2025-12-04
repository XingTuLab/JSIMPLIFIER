import { transform, PluginItem } from "@babel/core";

export const transformWithPlugins = async (
  code: string,
  plugins: PluginItem[]
): Promise<string> => {
  return await new Promise((resolve, reject) =>
    transform(
      code,
      {
        presets: [
          [
            '@babel/preset-env',
            {
              "targets": "> 0.1%, not dead"
            },
            '@babel/preset-react'
          ]
        ],
        plugins,
        compact: false,
        minified: false,
        comments: false,
        sourceMaps: false,
        retainLines: false

      },
      (err, result) => {
        if (err || !result) {
          reject(err);
        } else {
          resolve(result.code as string);
        }
      }
    )
  );
};
