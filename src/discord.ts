import { Client, GatewayIntentBits, Partials, Message } from 'discord.js';
import { loadConfig } from './config';
import { sessionManager } from './session-manager';

let client: Client | null = null;

export async function startDiscordBot(): Promise<void> {
  const config = loadConfig();

  if (!config.discord_token) {
    console.log('Discord token not configured. Skipping Discord bot startup.');
    return;
  }

  console.log('Starting Discord bot...');

  client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.DirectMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel],
  });

  client.on('ready', () => {
    console.log(`Discord bot logged in as ${client?.user?.tag}`);
  });

  client.on('messageCreate', async (message: Message) => {
    // Ignore bots
    if (message.author.bot) return;

    const isDM = !message.guild;
    const botMention = client?.user ? `<@${client.user.id}>` : '';
    const isMentioned = message.content.includes(botMention);

    if (!isDM && !isMentioned) return;

    // Clean message text by removing the bot mention
    let text = message.content;
    if (botMention) {
      text = text.replace(new RegExp(`<@!?${client?.user?.id}>`, 'g'), '');
    }
    text = text.trim();

    if (text.toLowerCase() === '/cancel' || text.toLowerCase() === '/stop') {
      sessionManager.killSession('Session stopped by user.');
      await message.reply('Stopped active Claude Code session.');
      return;
    }

    try {
      // Send temporary status indicator
      const statusMsg = await message.reply('🤖 *Claude Code is executing...*');

      sessionManager.sendMessage(text, async (output) => {
        // Edit/replace status message or post new
        const formattedOutput = `\`\`\`\n${output}\n\`\`\``;

        try {
          if (statusMsg) {
            // Delete the status message and post chunks
            await statusMsg.delete().catch(() => {});
          }

          // Send output, chunking if it exceeds Discord's 2000 char limit
          await sendDiscordChunks(message, output);
        } catch (e) {
          console.error(`Failed to send output to Discord: ${e}`);
          await message.reply(`Error rendering terminal output. Raw length: ${output.length}`);
        }
      });
    } catch (err) {
      console.error('Failed to handle Discord message', err);
    }
  });

  await client.login(config.discord_token);
}

/**
 * Splits text into safe chunks of up to 1900 characters and sends them as code blocks.
 */
async function sendDiscordChunks(triggerMessage: Message, text: string) {
  const maxLength = 1900;
  if (text.length <= maxLength) {
    await triggerMessage.reply(`\`\`\`\n${text}\n\`\`\``);
    return;
  }

  // Split into chunks of maximum size
  let currentChunk = '';
  const lines = text.split('\n');

  for (const line of lines) {
    if (currentChunk.length + line.length + 1 > maxLength) {
      await triggerMessage.reply(`\`\`\`\n${currentChunk}\n\`\`\``);
      currentChunk = '';
    }
    currentChunk += (currentChunk ? '\n' : '') + line;
  }

  if (currentChunk.trim().length > 0) {
    await triggerMessage.reply(`\`\`\`\n${currentChunk}\n\`\`\``);
  }
}

export async function stopDiscordBot(): Promise<void> {
  if (client) {
    client.destroy();
    client = null;
  }
}
