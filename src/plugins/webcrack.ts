import { fork } from 'child_process';
import fs from 'fs/promises';
import path from 'path';

type File = {
  path: string;
};

const TIME_LIMIT = 120000; // Timeout in milliseconds

export async function webcrack(
  code: string,
  outputDir: string
): Promise<File[]> {
  console.log("Starting webcrack processing (with timeout)...");
  const original_code = code
  return new Promise<File[]>((resolve, reject) => {
    // Start child process
    const child = fork('./src/plugins/webcrack-worker.js');

    let timeoutOccurred = false;

    // Set timeout
    const timeout = setTimeout(() => {
      timeoutOccurred = true;
      console.error("webcrack processing timeout, terminating child process...");
      child.kill();
    }, TIME_LIMIT);

    // Listen to child process messages
    child.on('message', async (message: any) => {
      clearTimeout(timeout);

      if (message.success) {
        console.log("webcrack processing complete, reading output directory...");
        try {
          const outputFiles = await getOutputFiles(outputDir);
          console.log("Finished reading output directory");
          resolve(outputFiles);
        } catch (err) {
          console.error("Error reading output directory:", err);
          reject(err);
        }
      } else {
        console.error("webcrack processing error:", message.error);
        // Save original code
        try {
          const originalFile = await saveOriginalCode(original_code, outputDir);
          resolve([originalFile]);
        } catch (err) {
          console.error("Error saving original code:", err);
          reject(err);
        }
      }
    });

    // Listen to child process exit event
    child.on('exit', (exitCode: number | null, signal: NodeJS.Signals | null) => {
      if (timeoutOccurred) {
        console.error("Child process terminated by timeout");
        // Save original code
        saveOriginalCode(original_code, outputDir)
          .then((originalFile) => resolve([originalFile]))
          .catch((err) => {
            console.error("Error saving original code:", err);
            reject(err);
          });
      } else if (exitCode !== 0) {
        console.error(`Child process exited abnormally, exit code: ${exitCode}`);
        // Save original code
        saveOriginalCode(original_code, outputDir)
          .then((originalFile) => resolve([originalFile]))
          .catch((err) => {
            console.error("Error saving original code:", err);
            reject(err);
          });
      }
    });

    // Send data to child process
    child.send({ code, outputDir });
  });
}

async function saveOriginalCode(
  code: string,
  outputDir: string
): Promise<File> {
  // Ensure output directory exists
  await fs.mkdir(outputDir, { recursive: true });

  const originalCodePath = path.join(outputDir, 'deobfuscated_original_code.js');

  // Write original code
  await fs.writeFile(originalCodePath, code, 'utf8');
  console.log("Saved original input code");

  return { path: originalCodePath };
}

async function getOutputFiles(outputDir: string): Promise<File[]> {
  const files = await fs.readdir(outputDir);
  return files
    .filter((file) => file.endsWith('.js'))
    .map((file) => ({ path: path.join(outputDir, file) }));
}
