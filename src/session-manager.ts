import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync } from 'child_process';
import * as pty from 'node-pty';
import { loadConfig } from './config';

import stripAnsi from 'strip-ansi';

class UnifiedSessionManager {
  private ptyProcess: pty.IPty | null = null;
  private outputBuffer: string = '';
  private debounceTimer: NodeJS.Timeout | null = null;
  private onOutputCallback: ((text: string) => void) | null = null;
  private inactiveTimer: NodeJS.Timeout | null = null;
  private isInitialized: boolean = false;
  private pendingMessage: string | null = null;

  // Timeout durations
  private readonly DEBOUNCE_MS = 1500;
  private readonly INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

  constructor() {}

  /**
   * Initializes the workspace with git, brainwares, and CLAUDE.md if not already set up.
   */
  private ensureWorkspaceReady(workspacePath: string) {
    if (!fs.existsSync(workspacePath)) {
      fs.mkdirSync(workspacePath, { recursive: true });
    }

    // Ensure it's a git repo (required by claude-code)
    const gitDir = path.join(workspacePath, '.git');
    if (!fs.existsSync(gitDir)) {
      console.log(`Initializing git in workspace: ${workspacePath}`);
      try {
        execSync('git init', { cwd: workspacePath, stdio: 'ignore' });
      } catch (e) {
        console.error(`Failed to initialize git in workspace: ${e}`);
      }
    }

    // Ensure it's a brainwares vault
    const bwDir = path.join(workspacePath, '.brainwares');
    if (!fs.existsSync(bwDir)) {
      console.log(`Initializing brainwares vault in workspace: ${workspacePath}`);
      try {
        // Try to execute the compiled bw CLI
        execSync('bw init', { cwd: workspacePath, stdio: 'ignore' });
      } catch (e) {
        console.error(`Failed to initialize brainwares vault in workspace (is 'bw' installed?): ${e}`);
      }
    }

    // Ensure CLAUDE.md exists
    const claudeMdPath = path.join(workspacePath, 'CLAUDE.md');
    if (!fs.existsSync(claudeMdPath)) {
      console.log(`Writing default CLAUDE.md to workspace: ${workspacePath}`);
      const defaultClaudeMd = `# Brainwares Memory Integration

This project uses Brainwares for tracking memories. Because this is a personal assistant, most of our memories do not link directly to code files, but exist purely as Markdown files documenting concepts, todo lists, guides, and plans.

## Memory Lifecycle Rules

1. **Adding Memories**:
   - For any conceptual design, new rule, user preference, or project context, create a memory.
   - Run: \`bw add <memory-name> --title "<Memory Title>"\`
   - This creates \`.brainwares/memories/<memory-name>.md\`. You can then edit it to write the detailed markdown.
   - DO NOT run \`bw link\` unless the memory specifically documents a code file's implementation.

2. **Modifying Memories**:
   - Locate the memory file in \`.brainwares/memories/<memory-name>.md\`.
   - Edit the markdown content directly to update the documentation or state.
   - For code-linked memories (if any are created via \`bw link\`), remember to run \`bw update <memory-name>\` after editing the referenced code to synchronize hashes.

3. **Removing Memories**:
   - If a memory is no longer valid, delete the file \`.brainwares/memories/<memory-name>.md\`.
   - Then, run \`bw shake\` to prune any dangling wiki-links or references pointing to the deleted note.

4. **Connecting Memories**:
   - Build a connected knowledge graph by linking related memories using Obsidian-style wiki-links: \`[[other-memory-name]]\`.
   - Run \`bw status\` to check if your modifications broke any wiki-links or left memories orphaned.
`;
      fs.writeFileSync(claudeMdPath, defaultClaudeMd, 'utf8');
    }
  }

  /**
   * Starts a new claude-code session inside the configured workspace.
   */
  private startSession(onOutput: (text: string) => void) {
    const config = loadConfig();
    const workspacePath = config.workspace_path || path.join(os.homedir(), 'workspace');

    this.ensureWorkspaceReady(workspacePath);

    this.onOutputCallback = onOutput;
    this.outputBuffer = '';

    console.log(`Spawning new claude-code session in workspace: ${workspacePath}`);

    // Set environment variables for the shell running the PTY
    const env: Record<string, string> = {
      ...process.env as Record<string, string>,
      TERM: 'xterm-256color',
    };

    if (config.anthropic_api_key) {
      env.ANTHROPIC_API_KEY = config.anthropic_api_key;
    }

    // Determine command to run. We run 'claude' (if installed globally) or fall back to 'npx @anthropic-ai/claude-code'
    let command = 'claude';
    let args: string[] = [];

    // On host or in container, let's execute through npx to guarantee it resolves
    command = 'npx';
    args = ['@anthropic-ai/claude-code', '--non-interactive']; // We run in standard mode, wait, is --non-interactive needed?
    // Wait, claude-code has a --non-interactive flag but it's for running single commands. We want a persistent session.
    // So we just spawn it with no args, letting it run interactively.
    args = ['@anthropic-ai/claude-code'];

    this.ptyProcess = pty.spawn(command, args, {
      name: 'xterm-color',
      cols: 80,
      rows: 24,
      cwd: workspacePath,
      env: env,
    });

    this.resetInactivityTimer();

    // Listen to output
    this.ptyProcess.onData((data) => {
      this.resetInactivityTimer();

      // Auto-bypass safety check and analytics options if prompted
      const cleanData = stripAnsi(data);
      const normalized = cleanData.replace(/\s+/g, '').toLowerCase();
      if (this.ptyProcess) {
        if (normalized.includes('projectyoucreated') || normalized.includes('trustthisfolder') || normalized.includes('safetycheck')) {
          console.log('Detected security trust prompt. Auto-replying with "1" to trust the folder.');
          this.ptyProcess.write('1\r');
        } else if (normalized.includes('anonymoususagestatistics') || normalized.includes('usagemetrics')) {
          console.log('Detected anonymous usage statistics prompt. Auto-replying with "n".');
          this.ptyProcess.write('n\r');
        }
      }

      // Check if prompt appears, signaling initialization is complete
      if (!this.isInitialized && (cleanData.includes('❯') || cleanData.includes('help'))) {
        console.log('Session initialized (prompt detected).');
        this.isInitialized = true;
        if (this.pendingMessage && this.ptyProcess) {
          console.log(`Writing pending message to PTY: ${this.pendingMessage}`);
          this.ptyProcess.write(`${this.pendingMessage}\r`);
          this.pendingMessage = null;
        }
      }

      this.outputBuffer += data;
      this.triggerDebouncedOutput();
    });

    // Listen to exit
    this.ptyProcess.onExit(({ exitCode, signal }) => {
      console.log(`claude-code PTY session exited with code ${exitCode}, signal ${signal}`);
      this.cleanupSession();
      if (this.onOutputCallback) {
        this.onOutputCallback(`_Session terminated (exit code: ${exitCode})._`);
      }
    });
  }

  private triggerDebouncedOutput() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      if (this.onOutputCallback && this.outputBuffer.length > 0) {
        // Strip ANSI escape codes
        let cleanText = stripAnsi(this.outputBuffer);

        // Remove trailing prompts or carriage returns
        cleanText = cleanText.trim();

        if (cleanText.length > 0) {
          this.onOutputCallback(cleanText);
        }
        this.outputBuffer = '';
      }
    }, this.DEBOUNCE_MS);
  }

  private resetInactivityTimer() {
    if (this.inactiveTimer) {
      clearTimeout(this.inactiveTimer);
    }

    this.inactiveTimer = setTimeout(() => {
      console.log('PTY Session inactive for 15 minutes, killing it.');
      this.killSession('Session terminated due to inactivity.');
    }, this.INACTIVITY_TIMEOUT_MS);
  }

  private cleanupSession() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.inactiveTimer) {
      clearTimeout(this.inactiveTimer);
      this.inactiveTimer = null;
    }
    this.ptyProcess = null;
    this.outputBuffer = '';
    this.isInitialized = false;
    this.pendingMessage = null;
  }

  /**
   * Sends a command/text to the running claude-code session.
   * If the session is not running, starts it first.
   */
  public sendMessage(message: string, onOutput: (text: string) => void) {
    this.onOutputCallback = onOutput; // Always ensure the callback is bound to the latest context

    if (!this.ptyProcess) {
      this.pendingMessage = message;
      this.startSession(onOutput);
    } else if (!this.isInitialized) {
      this.pendingMessage = message; // Overwrite/queue pending message until prompt appears
    } else {
      this.ptyProcess.write(`${message}\r`);
    }
  }

  /**
   * Kills the active session if one exists.
   */
  public killSession(reason?: string) {
    if (this.ptyProcess) {
      try {
        this.ptyProcess.kill();
      } catch (e) {
        console.error(`Error killing PTY process: ${e}`);
      }
    }
    this.cleanupSession();
    if (this.onOutputCallback && reason) {
      this.onOutputCallback(`_${reason}_`);
    }
  }

  public isSessionActive(): boolean {
    return this.ptyProcess !== null;
  }
}

export const sessionManager = new UnifiedSessionManager();
