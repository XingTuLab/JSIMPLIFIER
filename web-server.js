import express from 'express';
import multer from 'multer';
import path from 'path';
import { promises as fs } from 'fs';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import { createGzip } from 'zlib';
import { unzip } from 'node:zlib';
import { promisify } from 'util';
import yauzl from 'yauzl';
import archiver from 'archiver';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Configure multer for file upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, 'uploads'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: (req, file, cb) => {
    const fileName = file.originalname.toLowerCase();
    // Supported file types: .js, .txt, .zip, and files without extension
    if (fileName.endsWith('.js') || 
        fileName.endsWith('.txt') || 
        fileName.endsWith('.zip') ||
        !fileName.includes('.')) {
      cb(null, true);
    } else {
      cb(new Error('Only JavaScript files (.js), text files (.txt), ZIP files (.zip) or files without extension are supported'), false);
    }
  },
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit (larger limit needed for batch processing)
  }
});

// Ensure upload directory exists
async function ensureUploadDir() {
  try {
    await fs.mkdir(path.join(__dirname, 'uploads'), { recursive: true });
    await fs.mkdir(path.join(__dirname, 'output'), { recursive: true });
  } catch (error) {
    console.error('Failed to create directory:', error);
  }
}

// Middleware
// Increase JSON body size limit to 10MB to support large code input
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Home page route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// File upload and processing API
app.post('/api/deobfuscate', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload JavaScript file' });
    }

    const {
      model = 'none',
      actualModel = '',
      apiKey = '',
      baseURL = 'https://api.chatanywhere.tech/v1',
      outputDir = 'output',
      contextSize = '1000',
      verbose = false
    } = req.body;

    const inputFile = req.file.path;
    const options = {
      model,
      actualModel: actualModel || model,
      apiKey: apiKey || undefined,
      baseURL,
      outputDir,
      contextSize: parseInt(contextSize),
      verbose: verbose === 'true'
    };

    console.log('Starting file processing:', inputFile);
    console.log('Processing options:', options);
    
    // Call deobfuscation function, continue trying to read output even if it fails
    let deobfuscateSuccess = false;
    try {
      const result = await runDeobfuscate(inputFile, options);
      deobfuscateSuccess = result.success;
      if (!deobfuscateSuccess) {
        console.warn('Error occurred during deobfuscation (exit code:', result.code, '), but continuing to try reading output file');
      }
    } catch (error) {
      console.warn('Error occurred during deobfuscation, but continuing to try reading output file:', error.message);
      // Don't return error immediately, continue trying to read output file
    }

    // Find output files (regardless of deobfuscation success)
    const fileName = path.basename(req.file.filename); // Use uploaded filename, includes .js extension
    const outputDirPath = path.join(__dirname, outputDir, `deobfuscated_${fileName}`);
    
    try {
      // Find all output files
      const outputFiles = await findOutputFiles(outputDirPath);
      
      if (outputFiles.length === 0) {
        // Only return error if no output files found
        return res.status(500).json({
          error: deobfuscateSuccess ? 'Processing completed but output file not found' : 'Processing failed and no output file generated',
          details: deobfuscateSuccess ? '' : 'Deobfuscation process error and no output file generated'
        });
      }
      
      if (outputFiles.length === 1) {
        // Only one file, return directly
        const outputPath = outputFiles[0];
        res.json({
          success: true,
          message: deobfuscateSuccess ? 'File processing successful' : 'File processing completed (some steps may have errors)',
          downloadUrl: `/api/download?path=${encodeURIComponent(outputPath)}`,
          originalName: req.file.originalname,
          outputName: path.basename(outputPath),
          isZip: false,
          warning: deobfuscateSuccess ? undefined : 'Error occurred during deobfuscation, but output file was generated'
        });
      } else {
        // Multiple files, return ZIP
        const zipFileName = `deobfuscated_${path.basename(req.file.originalname, path.extname(req.file.originalname))}.zip`;
        const zipPath = path.join(__dirname, 'temp', `single_${randomUUID()}.zip`);
        
        // Create ZIP file
        const processedFiles = outputFiles.map(filePath => ({
          originalPath: path.relative(outputDirPath, filePath),
          outputPath: filePath,
          fileName: path.basename(filePath)
        }));
        
        await createZipArchive(processedFiles, zipPath);
        
        res.json({
          success: true,
          message: deobfuscateSuccess ? 'File processing successful, multiple files generated' : 'File processing completed (some steps may have errors), multiple files generated',
          downloadUrl: `/api/download?path=${encodeURIComponent(zipPath)}`,
          originalName: req.file.originalname,
          outputName: zipFileName,
          isZip: true,
          fileCount: outputFiles.length,
          warning: deobfuscateSuccess ? undefined : 'Error occurred during deobfuscation, but output file was generated'
        });
      }
    } catch (error) {
      res.status(500).json({
        error: 'Processing completed but output file not found',
        details: error.message
      });
    }

  } catch (error) {
    console.error('Error processing file:', error);
    // Check if response has been sent
    if (!res.headersSent) {
      // Even if error occurs, try to find output files
      try {
        const fileName = path.basename(req.file?.filename || 'unknown');
        const outputDirFromBody = req.body?.outputDir || 'output';
        const outputDirPath = path.join(__dirname, outputDirFromBody, `deobfuscated_${fileName}`);
        
        const outputFiles = await findOutputFiles(outputDirPath);
        if (outputFiles.length > 0) {
          // Output file found, return success
          if (outputFiles.length === 1) {
            return res.json({
              success: true,
              message: 'File processing completed (error occurred during processing)',
              downloadUrl: `/api/download?path=${encodeURIComponent(outputFiles[0])}`,
              originalName: req.file?.originalname,
              outputName: path.basename(outputFiles[0]),
              isZip: false,
              warning: 'Error occurred during deobfuscation, but output file was generated'
            });
          }
        }
      } catch (err) {
        // Finding output file also failed, continue returning error
        console.error('Error finding output file:', err);
      }
      
      res.status(500).json({
        error: 'Error processing file',
        details: error.message
      });
    }
  } finally {
    // Clean up uploaded files
    try {
      if (req.file) {
        await fs.unlink(req.file.path);
      }
    } catch (error) {
      console.error('Failed to clean up uploaded file:', error);
    }
  }
});

// File download API
app.get('/api/download', async (req, res) => {
  try {
    const filePath = req.query.path;
    if (!filePath) {
      return res.status(400).json({ error: 'Missing file path parameter' });
    }
    
    const fullPath = path.resolve(filePath);
    
    // Security check: ensure file is within output or temp directory
    const outputDir = path.resolve(__dirname, 'output');
    const tempDir = path.resolve(__dirname, 'temp');
    if (!fullPath.startsWith(outputDir) && !fullPath.startsWith(tempDir)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await fs.access(fullPath);
    
    const fileName = path.basename(fullPath);
    
    // Set correct MIME type
    if (fileName.endsWith('.zip')) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    }
    
    res.download(fullPath, fileName);
  } catch (error) {
    console.error('Error downloading file:', error);
    res.status(404).json({ error: 'File does not exist' });
  }
});

// Code input processing API
app.post('/api/deobfuscate-code', async (req, res) => {
  let requestId = null;
  let inputFilePath = null;
  let outputDir = null;
  
  try {
    const {
      code,
      model = 'none',
      actualModel = '',
      apiKey = '',
      baseURL = 'https://api.chatanywhere.tech/v1',
      contextSize = 1000,
      verbose = false
    } = req.body;

    if (!code || !code.trim()) {
      return res.status(400).json({ error: 'Please provide JavaScript code to process' });
    }

    // Generate unique request ID
    requestId = randomUUID();
    const inputFileName = `input_${requestId}.js`;
    inputFilePath = path.join(__dirname, 'temp', inputFileName);
    console.log('[DEBUG] Request ID:', requestId);
    console.log('[DEBUG] Input file:', inputFilePath);
    outputDir = path.join(__dirname, 'output', `deobfuscated_${inputFileName}`);
    
    // Ensure temporary directory exists
    await fs.mkdir(path.join(__dirname, 'temp'), { recursive: true });
    
    // Write code to temporary file
    await fs.writeFile(inputFilePath, code, 'utf-8');

    const options = {
      model,
      actualModel: actualModel || model,
      apiKey: apiKey || undefined,
      baseURL,
      outputDir: 'output',
      contextSize: parseInt(contextSize),
     verbose,
      requestId
    };

    console.log('Starting code processing:', inputFileName, 'Request ID:', requestId);
    console.log('Processing options:', options);
    
    // Call deobfuscation function, continue trying to read output even if it fails
    let deobfuscateSuccess = false;
    try {
      const result = await runDeobfuscate(inputFilePath, options);
      deobfuscateSuccess = result.success;
      if (!deobfuscateSuccess) {
        console.warn('Error occurred during deobfuscation (exit code:', result.code, '), but continuing to try reading output file');
      }
    } catch (error) {
      console.warn('Error occurred during deobfuscation, but continuing to try reading output file:', error.message);
    }

    // Find output files (regardless of deobfuscation success)
    try {
      // Find all output files
      const outputFiles = await findOutputFiles(outputDir);
      
      if (outputFiles.length === 0) {
        // Only return error if no output files found
        return res.status(500).json({
          error: deobfuscateSuccess ? 'Processing completed but output file not found' : 'Processing failed and no output file generated',
          details: deobfuscateSuccess ? '' : 'Deobfuscation process error and no output file generated'
        });
      }
      
      if (outputFiles.length === 1) {
        // Only one file, return code content directly
        const outputCode = await fs.readFile(outputFiles[0], 'utf-8');
        res.json({
          success: true,
          message: deobfuscateSuccess ? 'Code processing successful' : 'Code processing completed (some steps may have errors)',
          outputCode: outputCode,
          isZip: false,
          warning: deobfuscateSuccess ? undefined : 'Error occurred during deobfuscation, but output file was generated'
        });
      } else {
        // Multiple files, return ZIP
        const zipFileName = `deobfuscated_code_${requestId}.zip`;
        const zipPath = path.join(__dirname, 'temp', `code_${requestId}.zip`);
        
        // Create ZIP file
        const processedFiles = outputFiles.map(filePath => ({
          originalPath: path.relative(outputDir, filePath),
          outputPath: filePath,
          fileName: path.basename(filePath)
        }));
        
        await createZipArchive(processedFiles, zipPath);
        
        res.json({
          success: true,
          message: deobfuscateSuccess ? 'Code processing successful, multiple files generated' : 'Code processing completed (some steps may have errors), multiple files generated',
          downloadUrl: `/api/download?path=${encodeURIComponent(zipPath)}`,
          outputName: zipFileName,
          isZip: true,
          fileCount: outputFiles.length,
          warning: deobfuscateSuccess ? undefined : 'Error occurred during deobfuscation, but output file was generated'
        });
      }
    } catch (error) {
      res.status(500).json({
        error: 'Processing completed but output file not found',
        details: error.message
      });
      return; // Return directly on error, don't execute cleanup
    }

  } catch (error) {
    console.error('Error processing code:', error);
    // Check if response has been sent
    if (!res.headersSent) {
      // Even if error occurs, try to find output files
      try {
        const outputFiles = await findOutputFiles(outputDir);
        if (outputFiles.length > 0) {
          // Output file found, return success
          if (outputFiles.length === 1) {
            const outputCode = await fs.readFile(outputFiles[0], 'utf-8');
            return res.json({
              success: true,
              message: 'Code processing completed (error occurred during processing)',
              outputCode: outputCode,
              isZip: false,
              warning: 'Error occurred during deobfuscation, but output file was generated'
            });
          }
        }
      } catch (err) {
        // Finding output file also failed, return error
      }
      
      res.status(500).json({
        error: 'Error processing code',
        details: error.message
      });
    }
  } finally {
    // Delay cleanup of temporary files to ensure response has been sent
    setTimeout(async () => {
      try {
        if (inputFilePath) {
          await fs.unlink(inputFilePath).catch(() => {});
        }
        if (outputDir) {
          await fs.rm(outputDir, { recursive: true }).catch(() => {});
        }
        console.log('清理完成，请求ID:', requestId);
      } catch (error) {
        console.error('清理临时文件失败:', error);
      }
    }, 1000); // Delay 1 second for cleanup
  }
});

// Get supported model list
app.get('/api/models', (req, res) => {
  res.json({
    openai: [
      { value: 'gpt-4o-mini', label: 'GPT-4o Mini' },
      { value: 'gpt-4o', label: 'GPT-4o' },
      { value: 'gpt-4-turbo', label: 'GPT-4 Turbo' },
      { value: 'gpt-4-turbo-preview', label: 'GPT-4 Turbo Preview' },
      { value: 'gpt-4-turbo-2024-04-09', label: 'GPT-4 Turbo (2024-04-09)' },
      { value: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo' },
      { value: 'gpt-3.5-turbo-16k', label: 'GPT-3.5 Turbo 16K' },
      { value: 'gpt-3.5-turbo-0613', label: 'GPT-3.5 Turbo (0613 version)' },
      { value: 'o1-pro', label: 'o1-pro' },
      { value: 'o1-preview', label: 'o1-preview' },
      { value: 'o1-mini', label: 'o1-mini' },
      { value: 'custom-openai', label: 'Custom-OpenAI Model' }
    ],
    gemini: [
      { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
      { value: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
      { value: 'gemini-1.5-pro-latest', label: 'Gemini 1.5 Pro' },
      { value: 'gemini-1.0-pro', label: 'Gemini 1.0 Pro' },
      { value: 'gemini-pro', label: 'Gemini Pro' },
      { value: 'custom-gemini', label: 'Custom-Gemini Model' }
    ],
    none: [
      { value: 'none', label: 'AST Only (No AI)' }
    ]
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  // Check if response has been sent
  if (res.headersSent) {
    return next(error);
  }
  
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File size exceeds 50MB limit' });
    }
  }
  
  // Handle request body too large error
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ 
      error: 'Request body too large',
      details: `Request size ${error.length} bytes exceeds limit ${error.limit} bytes`
    });
  }
  
  console.error('Server error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    details: error.message || 'Unknown error'
  });
});

// Run deobfuscation command
async function runDeobfuscate(inputFile, options) {
  return new Promise((resolve, reject) => {

    const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const args = ['start', 'deobfuscate', '--'];
    
    // Add parameters according to README.md format
    if (options.actualModel && options.actualModel !== 'none') {
      args.push(`--model=${options.actualModel}`);
    } else {
      args.push('--model=none');
    }
    
    args.push(`--outputDir=${options.outputDir}`);

    if (options.apiKey) {
      args.push(`--apiKey=${options.apiKey}`);
    }
    if (options.baseURL) {
      args.push(`--baseURL=${options.baseURL}`);
    }
    if (options.contextSize) {
      args.push(`--contextSize=${options.contextSize}`);
    }
    if (options.verbose) {
      args.push('--verbose');
    }
    
    args.push(inputFile);

    console.log('Executing command:', command, args.join(' '));
    
    const child = spawn(command, args, {
      stdio: 'inherit',
      cwd: __dirname,
      shell: true
    });

    child.on('close', (code) => {
      // Even if exit code is not 0, still resolve, don't reject
      // Because even with errors, output files may still have been generated
      // Actual errors will be handled by caller checking if output files exist
      if (code === 0) {
        resolve({ success: true, code });
      } else {
        console.warn(`Deobfuscation process exit code: ${code}, but continuing to try reading output file`);
        resolve({ success: false, code });
      }
    });

    child.on('error', (error) => {
      reject(error);
    });
  });
}

// Batch processing API
app.post('/api/batch-deobfuscate', upload.single('file'), async (req, res) => {
  let tempDir = null;
  let outputDir = null;
  let zipOutputPath = null;
  let batchId = null;
  
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload ZIP file' });
    }

    if (!req.file.originalname.toLowerCase().endsWith('.zip')) {
      return res.status(400).json({ error: 'Only ZIP files are supported' });
    }

    const {
      model = 'none',
      actualModel = '',
      apiKey = '',
      baseURL = 'https://api.chatanywhere.tech/v1',
      contextSize = '1000',
      verbose = false
    } = req.body;

    // Create temporary directory
    batchId = randomUUID();
    tempDir = path.join(__dirname, 'temp', `batch_${batchId}`);
    outputDir = path.join(__dirname, 'output', `batch_${batchId}`);
    
    await fs.mkdir(tempDir, { recursive: true });
    await fs.mkdir(outputDir, { recursive: true });

    console.log('Starting batch processing:', req.file.originalname, 'Batch ID:', batchId);

    // Extract ZIP file
    await extractZip(req.file.path, tempDir);
    
    // Find all processable files
    const jsFiles = await findProcessableFiles(tempDir);
    
    if (jsFiles.length === 0) {
      return res.status(400).json({ error: 'No processable files found in ZIP file' });
    }

    console.log(`Found ${jsFiles.length} processable files`);

    // Process each file
    const processedFiles = [];
    for (let i = 0; i < jsFiles.length; i++) {
      const filePath = jsFiles[i];
      const relativePath = path.relative(tempDir, filePath);
      const fileName = path.basename(filePath);
      
      console.log(`Processing file ${i + 1}/${jsFiles.length}: ${relativePath}`);
      
      try {
        const options = {
          model,
          actualModel: actualModel || model,
          apiKey: apiKey || undefined,
          baseURL,
          outputDir: 'output',
          contextSize: parseInt(contextSize),
          verbose: verbose === 'true',
          requestId: `${batchId}_${i}`
        };

        let deobfuscateSuccess = false;
        try {
          const result = await runDeobfuscate(filePath, options);
          deobfuscateSuccess = result.success;
          if (!deobfuscateSuccess) {
            console.warn(`Error occurred while processing file ${relativePath} (exit code: ${result.code}), but continuing to try reading output file`);
          }
        } catch (error) {
          console.warn(`Error occurred while processing file ${relativePath}, but continuing to try reading output file:`, error.message);
        }
        
        // Find output files - try to read regardless of deobfuscation success
        const outputDir = path.join(__dirname, 'output', `deobfuscated_${fileName}`);
        
        try {
          // Check if output directory exists
          await fs.access(outputDir);
          
          // Find all output files
          const outputFiles = await findOutputFiles(outputDir);
          console.log(`Finding output files: ${outputDir}, found ${outputFiles.length} files`);
          
          if (outputFiles.length > 0) {
            // Create entry for each output file
            outputFiles.forEach(outputFile => {
              processedFiles.push({
                originalPath: relativePath,
                outputPath: outputFile,
                fileName: path.relative(outputDir, outputFile)
              });
            });
            console.log(`File ${relativePath} generated ${outputFiles.length} output files${deobfuscateSuccess ? '' : ' (error occurred during deobfuscation)'}`);
          } else {
            console.error(`Failed to process file ${relativePath}: no output file found`);
          }
        } catch (error) {
          console.error(`Failed to process file ${relativePath}:`, error.message);
        }
      } catch (error) {
        console.error(`Failed to process file ${relativePath}:`, error.message);
        // Even if error occurs, try to read output files
        const outputDir = path.join(__dirname, 'output', `deobfuscated_${fileName}`);
        try {
          await fs.access(outputDir);
          const outputFiles = await findOutputFiles(outputDir);
          if (outputFiles.length > 0) {
            outputFiles.forEach(outputFile => {
              processedFiles.push({
                originalPath: relativePath,
                outputPath: outputFile,
                fileName: path.relative(outputDir, outputFile)
              });
            });
            console.log(`File ${relativePath} generated ${outputFiles.length} output files despite error`);
          }
        } catch (err) {
          // Ignore errors when finding output files
        }
      }
    }

    if (processedFiles.length === 0) {
      return res.status(500).json({ error: 'All files processing failed' });
    }

    console.log(`Preparing to create ZIP file, containing ${processedFiles.length} files:`);
    processedFiles.forEach(file => {
      console.log(`  - ${file.originalPath} -> ${file.outputPath}`);
    });

    // Create output ZIP file
    zipOutputPath = path.join(outputDir, `deobfuscated_${batchId}.zip`);
    console.log(`ZIP output path: ${zipOutputPath}`);
    await createZipArchive(processedFiles, zipOutputPath);

    res.json({
      success: true,
      message: `Batch processing completed, successfully processed ${processedFiles.length}/${jsFiles.length} files`,
      downloadUrl: `/api/download?path=${encodeURIComponent(zipOutputPath)}`,
      processedCount: processedFiles.length,
      totalCount: jsFiles.length
    });

  } catch (error) {
    console.error('Error during batch processing:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({
      error: 'Error during batch processing',
      details: error.message
    });
  } finally {
    // Delay cleanup of temporary files
    const currentBatchId = batchId;
    setTimeout(async () => {
      try {
        if (tempDir) {
          await fs.rm(tempDir, { recursive: true }).catch(() => {});
        }
        if (req.file) {
          await fs.unlink(req.file.path).catch(() => {});
        }
        console.log('清理完成，批次ID:', currentBatchId);
      } catch (error) {
        console.error('清理临时文件失败:', error);
      }
    }, 10000); // Delay 10 seconds for cleanup
  }
});

// Helper function: Extract ZIP file
async function extractZip(zipPath, extractTo) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err) return reject(err);
      
      zipfile.readEntry();
      zipfile.on('entry', (entry) => {
        if (/\/$/.test(entry.fileName)) {
          // Directory
          zipfile.readEntry();
        } else {
          // File
          zipfile.openReadStream(entry, (err, readStream) => {
            if (err) return reject(err);
            
            const outputPath = path.join(extractTo, entry.fileName);
            const outputDir = path.dirname(outputPath);
            
            fs.mkdir(outputDir, { recursive: true }).then(() => {
              const writeStream = createWriteStream(outputPath);
              readStream.pipe(writeStream);
              
              writeStream.on('close', () => {
                zipfile.readEntry();
              });
              
              writeStream.on('error', reject);
            }).catch(reject);
          });
        }
      });
      
      zipfile.on('end', resolve);
      zipfile.on('error', reject);
    });
  });
}

// Helper function: Find processable files
async function findProcessableFiles(dir) {
  const files = [];
  
  async function scanDirectory(currentDir) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      
      if (entry.isDirectory()) {
        await scanDirectory(fullPath);
      } else if (entry.isFile()) {
        const fileName = entry.name.toLowerCase();
        // Support .js, .txt files and files without extension
        if (fileName.endsWith('.js') || 
            fileName.endsWith('.txt') || 
            !fileName.includes('.')) {
          files.push(fullPath);
        }
      }
    }
  }
  
  await scanDirectory(dir);
  return files;
}

// Helper function: Find deobfuscated output files
async function findOutputFiles(outputDir) {
  const files = [];
  
  async function scanDirectory(currentDir) {
    try {
      const entries = await fs.readdir(currentDir, { withFileTypes: true });
      console.log(`Scanning directory: ${currentDir}, found ${entries.length} entries`);
      
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        
        if (entry.isDirectory()) {
          await scanDirectory(fullPath);
        } else if (entry.isFile()) {
          // Include all file types, not just .js
          console.log(`Found file: ${fullPath}`);
          files.push(fullPath);
        }
      }
    } catch (error) {
      console.error(`Failed to scan directory ${currentDir}:`, error.message);
    }
  }
  
  await scanDirectory(outputDir);
  return files;
}

// Helper function: Create ZIP archive
async function createZipArchive(files, outputPath) {
  return new Promise((resolve, reject) => {
    const output = createWriteStream(outputPath);
    const archive = archiver('zip', {
      zlib: { level: 9 } // Set compression level
    });

    output.on('close', () => {
      console.log(`ZIP file creation completed: ${archive.pointer()} bytes`);
      resolve();
    });

    archive.on('error', (err) => {
      reject(err);
    });

    archive.pipe(output);

    // Add files to ZIP
    for (const file of files) {
      // Build file path within ZIP
      let zipPath;
      if (file.fileName === 'deobfuscated.js') {
        // If it's the main deobfuscated.js file, use original filename
        zipPath = file.originalPath.replace(/\.js$/, '_deobfuscated.js');
      } else {
        // If it's another file, maintain directory structure
        const originalDir = path.dirname(file.originalPath);
        const originalBaseName = path.basename(file.originalPath, '.js');
        zipPath = path.join(originalDir, `${originalBaseName}_${file.fileName}`);
      }
      
      archive.file(file.outputPath, { name: zipPath });
    }

    archive.finalize();
  });
}

// Start server
async function startServer() {
  await ensureUploadDir();
  
  app.listen(PORT, () => {
    console.log(`JSimplifier Web server running on http://localhost:${PORT}`);
    console.log('Supported features:');
    console.log('- JavaScript file deobfuscation');
    console.log('- Batch processing (ZIP files)');
    console.log('- Multiple AI model support (OpenAI GPT, Google Gemini)');
    console.log('- Deobfuscation (without AI)');
    console.log('- File upload and download');
  });
}

startServer().catch(console.error);
