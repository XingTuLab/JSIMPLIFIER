# JSimplifier
> JavaScript deobfuscation and simplification tool using LLMs and AST transformations

JSimplifier is a powerful tool that uses large language models (LLMs) and advanced AST transformations to deobfuscate, unminify, and simplify JavaScript code.

**For artifact evaluation**: 
1. Start with the [Installation](#installation) section to set up dependencies
2. Then follow the [Evaluation Workflow](#evaluation-workflow) section for step-by-step evaluation instructions

## Installation

### Prerequisites
- Node.js >= 20
- Python 3.11 (for evaluation experiments)

### Running from Source

```shell
# Clone or download the project
cd jsimplifier

# Install dependencies
npm install
pip install -r requirements.txt
```

## Usage

### Command Line Interface

#### Basic Usage

```shell
# AST-only transformations (no AI)
npm start deobfuscate -- --model=none input-file.js

# Using OpenAI GPT model
npm start deobfuscate -- --model=gpt-4o-mini --apiKey="sk-..." input-file.js

# Using Google Gemini model
npm start deobfuscate -- --model=gemini-1.5-flash --apiKey="..." input-file.js
```

**Note:** All commands should be run using `npm start deobfuscate` with double dashes (`--`) before command arguments.

#### Options

- `--model <model>`: Select AI model
  - OpenAI: `gpt-4o-mini`, `gpt-4o`, `gpt-4-turbo`, `gpt-3.5-turbo`, ...
  - Gemini: `gemini-1.5-flash`, `gemini-1.5-pro`, `gemini-1.0-pro`, ...
  - `none`: AST transformations only, no AI (default)
- `--apiKey <apiKey>`: API key (OpenAI or Gemini)
- `--baseURL <baseURL>`: OpenAI API server address
- `--outputDir <output>`: Output directory (default: output)
- `--batch`: Batch process all JavaScript files in a directory
- `--verbose`: Show verbose output

#### Output

Output files will be saved to `{outputDir}/deobfuscated_{filename}/deobfuscated.js`

### Web Interface

JSimplifier provides a web-based user interface for easy deobfuscation:

```shell
npm run build
# Start the web server
node web-server.js
```

The web server will start on `http://localhost:3000` (or the port specified by `PORT` environment variable).

**Features:**
- JavaScript file deobfuscation through web UI
- Batch processing (ZIP files)
- Multiple AI model support (OpenAI GPT, Google Gemini)
- Deobfuscation without AI
- File upload and download
- Direct code input support

## Configuration

### Environment Variables

- `OPENAI_API_KEY`: Your OpenAI API key
- `GEMINI_API_KEY`: Your Google Gemini API key
- `BASE_URL`: Custom OpenAI API base URL
- `PORT`: Web server port (default: 3000)

## License

see LICENSE file for details.