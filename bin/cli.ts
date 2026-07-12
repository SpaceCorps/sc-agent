#!/usr/bin/env node
import { Command } from 'commander';
import { loadConfig, setConfigValue, getConfigPath, AppConfig } from '../src/config';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const program = new Command();

program
  .name('sca')
  .description('SpaceCorps Agent (sc-agent) CLI manager')
  .version('0.1.0');

// Start command
program
  .command('start')
  .description('Start the Slack and Discord bot daemon')
  .action(() => {
    console.log('Starting daemon...');
    // Directly require/execute daemon.ts to run in foreground
    require('../src/daemon');
  });

// Config command group
const configCmd = program
  .command('config')
  .description('Manage sc-agent configurations');

configCmd
  .command('set <key> <value>')
  .description('Set a configuration value')
  .action((key: string, value: string) => {
    const validKeys: Array<keyof AppConfig> = [
      'anthropic_api_key',
      'slack_bot_token',
      'slack_app_token',
      'discord_token',
      'workspace_path'
    ];

    if (!validKeys.includes(key as any)) {
      console.error(`Error: Invalid config key "${key}".`);
      console.error(`Valid keys are: ${validKeys.join(', ')}`);
      process.exit(1);
    }

    setConfigValue(key as keyof AppConfig, value);
    console.log(`Successfully set ${key} in config.`);
  });

configCmd
  .command('get <key>')
  .description('Get a configuration value')
  .action((key: string) => {
    const config = loadConfig();
    if (key in config) {
      console.log((config as any)[key] || '');
    } else {
      console.error(`Error: Key "${key}" not found in config.`);
      process.exit(1);
    }
  });

configCmd
  .command('list')
  .description('List all current configurations')
  .action(() => {
    const config = loadConfig();
    const configPath = getConfigPath();
    console.log(`Config File: ${configPath}\n`);
    console.log('Current configuration settings:');
    
    const mask = (val?: string) => {
      if (!val) return '(not set)';
      if (val.length <= 10) return '**********';
      return val.substring(0, 5) + '...' + val.substring(val.length - 5);
    };

    console.log(`  anthropic_api_key : ${mask(config.anthropic_api_key)}`);
    console.log(`  slack_bot_token   : ${mask(config.slack_bot_token)}`);
    console.log(`  slack_app_token   : ${mask(config.slack_app_token)}`);
    console.log(`  discord_token     : ${mask(config.discord_token)}`);
    console.log(`  workspace_path    : ${config.workspace_path || '(default)'}`);
  });

// Status command
program
  .command('status')
  .description('Audit configuration and system tools status')
  .action(() => {
    console.log('================================================');
    console.log('          sc-agent System Audit');
    console.log('================================================');

    const config = loadConfig();
    
    // 1. Check config parameters
    console.log('Configuration:');
    console.log(`  - Anthropic Key : ${config.anthropic_api_key ? '[✓] Configured' : '[✗] Missing'}`);
    console.log(`  - Slack Bot     : ${config.slack_bot_token ? '[✓] Configured' : '[ ] Missing'}`);
    console.log(`  - Slack App     : ${config.slack_app_token ? '[✓] Configured' : '[ ] Missing'}`);
    console.log(`  - Discord Bot   : ${config.discord_token ? '[✓] Configured' : '[ ] Missing'}`);
    console.log(`  - Workspace Path: ${config.workspace_path || 'Not specified'}`);

    console.log('\nSystem Tools:');
    
    // 2. Check bw CLI
    try {
      execSync('which bw', { stdio: 'ignore' });
      console.log('  - Brainwares (bw)  : [✓] Found');
    } catch (e) {
      console.log('  - Brainwares (bw)  : [✗] Not found in PATH');
    }

    // 3. Check claude-code CLI
    try {
      execSync('npx @anthropic-ai/claude-code --version', { stdio: 'ignore' });
      console.log('  - Claude Code (CLI): [✓] Found (via npx)');
    } catch (e) {
      console.log('  - Claude Code (CLI): [✗] npx @anthropic-ai/claude-code check failed');
    }

    // 4. Verify workspace folder
    if (config.workspace_path) {
      if (fs.existsSync(config.workspace_path)) {
        console.log(`  - Workspace Folder : [✓] Exists (${config.workspace_path})`);
        
        const gitPath = path.join(config.workspace_path, '.git');
        console.log(`    - Git Repo       : ${fs.existsSync(gitPath) ? '[✓] Initialized' : '[ ] Not initialized'}`);
        
        const bwPath = path.join(config.workspace_path, '.brainwares');
        console.log(`    - Memory Vault   : ${fs.existsSync(bwPath) ? '[✓] Initialized' : '[ ] Not initialized'}`);
      } else {
        console.log(`  - Workspace Folder : [✗] Does not exist (${config.workspace_path})`);
      }
    }
    
    console.log('================================================');
  });

program.parse(process.argv);
