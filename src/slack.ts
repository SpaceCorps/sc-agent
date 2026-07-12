import { App } from '@slack/bolt';
import { loadConfig } from './config';
import { sessionManager } from './session-manager';

let app: App | null = null;

export async function startSlackBot(): Promise<void> {
  const config = loadConfig();

  if (!config.slack_bot_token || !config.slack_app_token) {
    console.log('Slack tokens not fully configured. Skipping Slack bot startup.');
    return;
  }

  console.log('Starting Slack bot in Socket Mode...');

  app = new App({
    token: config.slack_bot_token,
    appToken: config.slack_app_token,
    socketMode: true,
  });

  // Handle messages in DMs (Direct Messages)
  app.message(async ({ message, say }) => {
    // Only respond to human messages
    if (!message || message.subtype || (message as any).bot_id) {
      return;
    }

    const text = (message as any).text || '';
    const channel = message.channel;
    const threadTs = (message as any).thread_ts || message.ts;

    // Check if the user wants to force-cancel the session
    if (text.trim().toLowerCase() === '/cancel' || text.trim().toLowerCase() === '/stop') {
      sessionManager.killSession('Session stopped by user.');
      await say({
        text: 'Stopped active Claude Code session.',
        thread_ts: threadTs,
      });
      return;
    }

    await handleUserMessage(text, channel, threadTs, say);
  });

  // Handle Mentions in Public/Private Channels
  app.event('app_mention', async ({ event, say }) => {
    const text = event.text.replace(/<@U[A-Z0-9]+>/g, '').trim(); // Strip the bot mention tag
    const channel = event.channel;
    const threadTs = event.thread_ts || event.ts;

    if (text.toLowerCase() === '/cancel' || text.toLowerCase() === '/stop') {
      sessionManager.killSession('Session stopped by user.');
      await say({
        text: 'Stopped active Claude Code session.',
        thread_ts: threadTs,
      });
      return;
    }

    await handleUserMessage(text, channel, threadTs, say);
  });

  await app.start();
  console.log('Slack bot is running successfully.');
}

async function handleUserMessage(
  text: string,
  channel: string,
  threadTs: string,
  say: (message: any) => Promise<any>
) {
  // Let the user know we've received the request and started processing
  let statusMsg: any = null;
  try {
    statusMsg = await say({
      text: '🤖 _Claude Code is executing..._',
      thread_ts: threadTs,
    });
  } catch (e) {
    console.error(`Failed to post status message: ${e}`);
  }

  sessionManager.sendMessage(text, async (output) => {
    // If we have a status message, we delete it or edit it to show the response
    const formattedOutput = `\`\`\`\n${output}\n\`\`\``;

    try {
      if (app && statusMsg && statusMsg.ts) {
        // Edit the "thinking" message to show output
        await app.client.chat.update({
          channel: channel,
          ts: statusMsg.ts,
          text: formattedOutput,
        });
        statusMsg = null; // Clear so subsequent outputs get posted as new messages
      } else {
        await say({
          text: formattedOutput,
          thread_ts: threadTs,
        });
      }
    } catch (e) {
      console.error(`Failed to send output to Slack: ${e}`);
      // Fallback: post direct message
      try {
        await say({
          text: `Error rendering terminal format. Raw output:\n${output}`,
          thread_ts: threadTs,
        });
      } catch (inner) {
        console.error('Slack post fallback failed', inner);
      }
    }
  });
}

export async function stopSlackBot(): Promise<void> {
  if (app) {
    await app.stop();
    app = null;
  }
}
