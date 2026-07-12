import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface AppConfig {
  anthropic_api_key?: string;
  slack_bot_token?: string;
  slack_app_token?: string;
  discord_token?: string;
  workspace_path?: string;
}

const CONFIG_DIR = path.join(os.homedir(), '.config', 'sc-agent');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

const DEFAULT_WORKSPACE = path.join(os.homedir(), 'git', 'sc', 'sc-agent', 'workspace');

export function getConfigPath(): string {
  return CONFIG_FILE;
}

export function loadConfig(): AppConfig {
  let fileConfig: AppConfig = {};

  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const content = fs.readFileSync(CONFIG_FILE, 'utf8');
      fileConfig = JSON.parse(content);
    } catch (e) {
      console.error(`Warning: Failed to parse config file: ${e}`);
    }
  }

  // Merge with environment variables taking precedence, or fallback to file configs
  return {
    anthropic_api_key: process.env.ANTHROPIC_API_KEY || fileConfig.anthropic_api_key,
    slack_bot_token: process.env.SLACK_BOT_TOKEN || fileConfig.slack_bot_token,
    slack_app_token: process.env.SLACK_APP_TOKEN || fileConfig.slack_app_token,
    discord_token: process.env.DISCORD_TOKEN || fileConfig.discord_token,
    workspace_path: process.env.WORKSPACE_PATH || fileConfig.workspace_path || DEFAULT_WORKSPACE,
  };
}

export function setConfigValue(key: keyof AppConfig, value: string): void {
  let fileConfig: AppConfig = {};

  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }

  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const content = fs.readFileSync(CONFIG_FILE, 'utf8');
      fileConfig = JSON.parse(content);
    } catch (e) {
      // Ignore parse errors, overwrite file
    }
  }

  // Update the value
  fileConfig[key] = value;

  fs.writeFileSync(CONFIG_FILE, JSON.stringify(fileConfig, null, 2), 'utf8');
}
