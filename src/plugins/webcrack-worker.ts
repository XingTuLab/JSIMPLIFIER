import { webcrack as wc } from 'webcrack';
import { writeFile } from 'fs/promises';
import path from 'path';

// Listen to messages from main process
process.on('message', async (message: { code: string; outputDir: string }) => {
  const { code, outputDir } = message;

  try {
    const cracked = await wc(code);
    await cracked.save(outputDir);

    // Send success message to main process
    process.send && process.send({ success: true });
  } catch (error) {
    // Send error message to main process
    if (process.send) {
      if (error instanceof Error) {
        // If error is an instance of Error, directly access message property
        process.send({ success: false, error: error.message });
      } else {
        // Otherwise, convert error to string
        process.send({ success: false, error: String(error) });
      }
    }
  } finally {
    // Exit child process
    process.exit();
  }
});
