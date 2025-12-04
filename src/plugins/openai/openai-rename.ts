import OpenAI from "openai";
import { visitAllIdentifiers } from "../variable-rename/visit-all-identifiers.js";
import { showPercentage } from "../../progress.js";
import { verbose } from "../../verbose.js";
import * as fs from "fs/promises";
import * as path from "path";
import { createHash } from "crypto";

interface APICallRecord {
  sample_id: string;
  variable_name: string;
  timestamp: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  latency_ms: number;
  cost_usd: number;
}

// Pricing configuration (adjust according to your API provider)
const PRICING: Record<string, { prompt: number; completion: number }> = {
  "gpt-4o-mini": {
    prompt: 0.15 / 1000000,      // $0.15 per 1M tokens
    completion: 0.60 / 1000000   // $0.60 per 1M tokens
  },
  "gpt-4o": {
    prompt: 2.50 / 1000000,       // $2.50 per 1M tokens
    completion: 10.00 / 1000000  // $10.00 per 1M tokens
  },
  "gpt-4-turbo": {
    prompt: 10.00 / 1000000,      // $10.00 per 1M tokens
    completion: 30.00 / 1000000   // $30.00 per 1M tokens
  },
  "gpt-3.5-turbo": {
    prompt: 0.50 / 1000000,       // $0.50 per 1M tokens
    completion: 1.50 / 1000000   // $1.50 per 1M tokens
  }
};

function generateSampleId(code: string): string {
  // 从代码生成一个简短的哈希作为 sampleId
  const hash = createHash('md5').update(code.slice(0, 1000)).digest('hex').slice(0, 8);
  return `sample_${hash}`;
}

export function openaiRename({
  apiKey,
  baseURL,
  model,
  contextWindowSize,
  sampleId,
  logDir = "api_logs"
}: {
  apiKey: string;
  baseURL: string;
  model: string;
  contextWindowSize: number;
  sampleId?: string;
  logDir?: string;
}) {
  console.log(apiKey);
  console.log(model);
  const client = new OpenAI({ apiKey, baseURL });
  
  // Ensure log directory exists
  const logsPath = path.resolve(logDir);
  
  // Get pricing configuration
  const pricing = PRICING[model] || PRICING["gpt-4o-mini"];

  return async (code: string): Promise<string> => {
    // If sampleId not provided, generate one from code
    const currentSampleId = sampleId || generateSampleId(code);
    
    // Ensure log directory exists
    try {
      await fs.mkdir(logsPath, { recursive: true });
    } catch (err) {
      // If creation fails, continue execution but don't log
      console.warn(`Warning: Failed to create log directory ${logsPath}:`, err);
    }
    
    return await visitAllIdentifiers(
      code,
      async (name, surroundingCode) => {
        console.log(`Renaming ${name}`);
        
        const startTime = Date.now();
        
        try {
          const response = await client.chat.completions.create(
            toRenamePrompt(name, surroundingCode, model)
          );
          
          const latency_ms = Date.now() - startTime;
          const result = response.choices[0].message?.content;
          
          if (!result) {
            throw new Error("Failed to rename: ", { cause: response });
          }
          
          const renamed = JSON.parse(result).newName;
          
          // Extract usage data from API response and log
          const usage = response.usage;
          if (usage) {
            // Calculate cost
            const cost_usd = (usage.prompt_tokens * pricing.prompt + 
                             usage.completion_tokens * pricing.completion);
            
            // Log API call information
            const record: APICallRecord = {
              sample_id: currentSampleId,
              variable_name: name,
              timestamp: startTime,
              prompt_tokens: usage.prompt_tokens,
              completion_tokens: usage.completion_tokens,
              total_tokens: usage.total_tokens,
              latency_ms: latency_ms,
              cost_usd: cost_usd
            };
            
            // Write log file in real-time (JSONL format)
            const logFile = path.join(logsPath, `${currentSampleId}_api_calls.jsonl`);
            try {
              await fs.appendFile(
                logFile,
                JSON.stringify(record) + "\n",
                "utf-8"
              );
            } catch (err) {
              // Logging failure doesn't affect main flow
              console.warn(`Warning: Failed to write API log:`, err);
            }
            
            console.log(`Renamed to ${renamed} (${usage.total_tokens} tokens, $${cost_usd.toFixed(6)}, ${latency_ms}ms)`);
          } else {
            console.log(`Renamed to ${renamed} (usage data not available)`);
          }
          
          return renamed;
        } catch (error) {
          console.error(`Failed to rename ${name}:`, error);
          throw error;
        }
      },
      contextWindowSize,
      showPercentage
    );
  };
}

function toRenamePrompt(
  name: string,
  surroundingCode: string,
  model: string
): OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming {
  return {
    model,
    messages: [
      {
        role: "system",
        content: `Rename Javascript variables/function \`${name}\` to have descriptive name based on their usage in the code, please do not use the same name as the one mentioned earlier."`
      },
      {
        role: "user",
        content: surroundingCode
      }
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        strict: true,
        name: "rename",
        schema: {
          type: "object",
          properties: {
            newName: {
              type: "string",
              description: `The new name for the variable/function called \`${name}\``
            }
          },
          required: ["newName"],
          additionalProperties: false
        }
      }
    }
  };
}
