import {
        Client, GatewayIntentBits, Events, Message, TextChannel,
        ChatInputCommandInteraction, SlashCommandBuilder, REST, Routes, MessageFlags
} from 'discord.js';
import {
        runMinecraftCommand, isConnected, disconnectBot, joinBot,
        onStatusChange, sayInGame, getInventory, getPosition, getUptime,
        onPersistentUpdate, onPlayerJoin, onPlayerLeave, onChatMessage
} from './bot.ts';
import CONFIG from "../config.json" with {type: 'json'};

const PREFIX = '!';
const { chatChannelId, statusChannelId, adminRoleId, alertRoleId } = CONFIG.discord;

const COMMAND_MAP: Record<string, string> = {
        'make it day':      '/time set day',
        'make it night':    '/time set night',
        'make it noon':     '/time set noon',
        'make it midnight': '/time set midnight',
        'clear weather':    '/weather clear',
        'make it rain':     '/weather rain',
        'make it thunder':  '/weather thunder',
        'stop rain':        '/weather clear',
};

const SLASH_COMMANDS = [
        new SlashCommandBuilder()
                .setName('help')
                .setDescription('Show all available commands'),
        new SlashCommandBuilder()
                .setName('status')
                .setDescription('Check if the bot is connected to the Minecraft server'),
        new SlashCommandBuilder()
                .setName('uptime')
                .setDescription('Show how long the bot has been connected'),
        new SlashCommandBuilder()
                .setName('join')
                .setDescription('Make the bot join the Minecraft server'),
        new SlashCommandBuilder()
                .setName('disconnect')
                .setDescription('Disconnect the bot from the Minecraft server'),
        new SlashCommandBuilder()
                .setName('say')
                .setDescription('Make the bot say something in Minecraft chat')
                .addStringOption(opt =>
                        opt.setName('message').setDescription('Message to send in Minecraft').setRequired(true)
                ),
        new SlashCommandBuilder()
                .setName('cmd')
                .setDescription('Run any Minecraft command')
                .addStringOption(opt =>
                        opt.setName('command').setDescription('Command to run (e.g. gamemode creative)').setRequired(true)
                ),
        new SlashCommandBuilder()
                .setName('inventory')
                .setDescription('Show the bot\'s current inventory'),
        new SlashCommandBuilder()
                .setName('pos')
                .setDescription('Show the bot\'s current coordinates'),
        new SlashCommandBuilder()
                .setName('time')
                .setDescription('Change the time in Minecraft')
                .addStringOption(opt =>
                        opt.setName('period')
                                .setDescription('Time of day')
                                .setRequired(true)
                                .addChoices(
                                        { name: 'Day', value: '/time set day' },
                                        { name: 'Night', value: '/time set night' },
                                        { name: 'Noon', value: '/time set noon' },
                                        { name: 'Midnight', value: '/time set midnight' },
                                )
                ),
        new SlashCommandBuilder()
                .setName('weather')
                .setDescription('Change the weather in Minecraft')
                .addStringOption(opt =>
                        opt.setName('type')
                                .setDescription('Weather type')
                                .setRequired(true)
                                .addChoices(
                                        { name: 'Clear', value: '/weather clear' },
                                        { name: 'Rain', value: '/weather rain' },
                                        { name: 'Thunder', value: '/weather thunder' },
                                )
                ),
].map(cmd => cmd.toJSON());

const HELP_TEXT = `**EraIstrefi — Commands**

**Slash commands (type \`/\` to see them):**
\`/help\` — Show this list
\`/status\` — Check connection status
\`/uptime\` — How long the bot has been connected
\`/join\` — Make the bot join the server
\`/disconnect\` — Disconnect the bot  *(admin only if role set)*
\`/say <message>\` — Say something in Minecraft  *(admin only if role set)*
\`/cmd <command>\` — Run a Minecraft command  *(admin only if role set)*
\`/inventory\` — Show the bot's inventory
\`/pos\` — Show the bot's coordinates
\`/time <day|night|noon|midnight>\` — Change the time
\`/weather <clear|rain|thunder>\` — Change the weather

**Quick phrases (just type these):**
\`make it day\` • \`make it night\` • \`make it noon\` • \`make it midnight\`
\`clear weather\` • \`make it rain\` • \`make it thunder\` • \`stop rain\`

${chatChannelId ? `**Chat relay:** Any message in <#${chatChannelId}> is sent to Minecraft chat.` : ''}`;

const isAdmin = (interaction: ChatInputCommandInteraction): boolean => {
        if (!adminRoleId) return true;
        const member = interaction.member;
        if (!member) return false;
        if (Array.isArray(member.roles)) return (member.roles as string[]).includes(adminRoleId);
        return (member.roles as any).cache?.has(adminRoleId) ?? false;
};

const handleSlash = async (
        interaction: ChatInputCommandInteraction,
        sendStatus: (msg: string) => void
): Promise<void> => {
        const { commandName } = interaction;

        if (commandName === 'help') {
                await interaction.reply({ content: HELP_TEXT });
                return;
        }

        if (commandName === 'status') {
                const online = isConnected();
                await interaction.reply(online
                        ? `✅ Bot is **connected** to \`${CONFIG.client.host}\` as **${CONFIG.client.username}**\n⏱️ Uptime: **${getUptime()}**`
                        : `❌ Bot is **not connected** to the Minecraft server.`
                );
                return;
        }

        if (commandName === 'uptime') {
                const online = isConnected();
                await interaction.reply(online
                        ? `⏱️ Bot has been connected for **${getUptime()}**`
                        : `❌ Bot is not currently connected.`
                );
                return;
        }

        if (commandName === 'inventory') {
                if (!isConnected()) { await interaction.reply('❌ Bot is not connected to the server.'); return; }
                const items = getInventory();
                if (items.length === 0) {
                        await interaction.reply('🎒 Bot\'s inventory is empty.');
                        return;
                }
                const list = items.slice(0, 40).join('\n');
                const extra = items.length > 40 ? `\n*...and ${items.length - 40} more*` : '';
                await interaction.reply(`🎒 **Bot's Inventory (${items.length} stacks):**\n\`\`\`\n${list}${extra}\n\`\`\``);
                return;
        }

        if (commandName === 'pos') {
                const pos = getPosition();
                if (!pos) { await interaction.reply('❌ Bot is not connected to the server.'); return; }
                await interaction.reply(`📍 **Bot's Position:**\`\`\`\nX: ${pos.x}  Y: ${pos.y}  Z: ${pos.z}\n\`\`\``);
                return;
        }

        if (commandName === 'join') {
                if (isConnected()) { await interaction.reply('Bot is already connected to the server.'); return; }
                await interaction.reply(`⏳ Attempting to join \`${CONFIG.client.host}\`... I'll update you here.`);
                onStatusChange(sendStatus);
                joinBot();
                return;
        }

        if (commandName === 'disconnect') {
                if (!isAdmin(interaction)) { await interaction.reply({ content: '🔒 You need the admin role to use this command.', flags: MessageFlags.Ephemeral }); return; }
                const success = disconnectBot();
                await interaction.reply(success ? '🔌 Bot has been disconnected.' : '❌ Bot is not currently connected.');
                return;
        }

        if (commandName === 'say') {
                if (!isAdmin(interaction)) { await interaction.reply({ content: '🔒 You need the admin role to use this command.', flags: MessageFlags.Ephemeral }); return; }
                const msg = interaction.options.getString('message', true);
                const success = sayInGame(msg);
                await interaction.reply(success ? `💬 Said in Minecraft: **${msg}**` : '❌ Bot is not connected to the server.');
                return;
        }

        if (commandName === 'cmd') {
                if (!isAdmin(interaction)) { await interaction.reply({ content: '🔒 You need the admin role to use this command.', flags: MessageFlags.Ephemeral }); return; }
                const raw = interaction.options.getString('command', true).trim();
                const command = raw.startsWith('/') ? raw : `/${raw}`;
                const success = runMinecraftCommand(command);
                await interaction.reply(success ? `Running: \`${command}\`` : '❌ Bot is not connected to the server.');
                return;
        }

        if (commandName === 'time') {
                const command = interaction.options.getString('period', true);
                const success = runMinecraftCommand(command);
                await interaction.reply(success ? `✅ Done! Ran: \`${command}\`` : '❌ Bot is not connected to the server.');
                return;
        }

        if (commandName === 'weather') {
                const command = interaction.options.getString('type', true);
                const success = runMinecraftCommand(command);
                await interaction.reply(success ? `✅ Done! Ran: \`${command}\`` : '❌ Bot is not connected to the server.');
                return;
        }
};

const handleMessage = (message: Message, sendStatus: (msg: string) => void): void => {
        if (message.author.bot) return;
        const content = message.content.trim();
        const lower = content.toLowerCase();

        // Discord → Minecraft chat relay
        if (chatChannelId && message.channelId === chatChannelId) {
                if (content) {
                        const name = (message.member?.displayName ?? message.author.username).slice(0, 20);
                        sayInGame(`[D] ${name}: ${content}`);
                }
                return;
        }

        if (lower === PREFIX + 'help') { message.reply(HELP_TEXT); return; }

        if (lower === PREFIX + 'status') {
                const online = isConnected();
                message.reply(online
                        ? `✅ Connected to \`${CONFIG.client.host}\` as **${CONFIG.client.username}** — up for **${getUptime()}**`
                        : `❌ Bot is **not connected** to the Minecraft server.`
                );
                return;
        }

        if (lower === PREFIX + 'uptime') {
                message.reply(isConnected() ? `⏱️ Connected for **${getUptime()}**` : '❌ Bot is not connected.');
                return;
        }

        if (lower === PREFIX + 'inventory') {
                if (!isConnected()) { message.reply('❌ Bot is not connected.'); return; }
                const items = getInventory();
                if (items.length === 0) { message.reply('🎒 Inventory is empty.'); return; }
                const list = items.slice(0, 40).join('\n');
                message.reply(`🎒 **Inventory (${items.length} stacks):**\n\`\`\`\n${list}\n\`\`\``);
                return;
        }

        if (lower === PREFIX + 'pos') {
                const pos = getPosition();
                if (!pos) { message.reply('❌ Bot is not connected.'); return; }
                message.reply(`📍 **Position:** X: ${pos.x}  Y: ${pos.y}  Z: ${pos.z}`);
                return;
        }

        if (lower === PREFIX + 'join') {
                if (isConnected()) { message.reply('Bot is already connected to the server.'); return; }
                message.reply(`⏳ Attempting to join \`${CONFIG.client.host}\`...`);
                onStatusChange(sendStatus);
                joinBot();
                return;
        }

        if (lower === PREFIX + 'disconnect') {
                const success = disconnectBot();
                message.reply(success ? '🔌 Bot has been disconnected.' : '❌ Bot is not currently connected.');
                return;
        }

        if (content.toLowerCase().startsWith(PREFIX + 'say ')) {
                const msg = content.slice(PREFIX.length + 'say '.length).trim();
                const success = sayInGame(msg);
                message.reply(success ? `💬 Said: **${msg}**` : '❌ Bot is not connected.');
                return;
        }

        if (content.startsWith(PREFIX + 'cmd ')) {
                const raw = content.slice(PREFIX.length + 'cmd '.length).trim();
                const command = raw.startsWith('/') ? raw : `/${raw}`;
                const success = runMinecraftCommand(command);
                message.reply(success ? `Running: \`${command}\`` : '❌ Bot is not connected.');
                return;
        }

        for (const [phrase, command] of Object.entries(COMMAND_MAP)) {
                if (lower === phrase || lower === PREFIX + phrase) {
                        const success = runMinecraftCommand(command);
                        message.reply(success ? `✅ Done! Ran: \`${command}\`` : '❌ Bot is not connected.');
                        return;
                }
        }
};

export default (): void => {
        const token = process.env.DISCORD_BOT_TOKEN;
        if (!token) {
                console.log('[Discord] No DISCORD_BOT_TOKEN set — Discord commands disabled.');
                return;
        }

        const client = new Client({
                intents: [
                        GatewayIntentBits.Guilds,
                        GatewayIntentBits.GuildMessages,
                        GatewayIntentBits.MessageContent,
                ],
        });

        client.once(Events.ClientReady, async (c) => {
                console.log(`[Discord] Logged in as ${c.user.tag}`);

                // Register slash commands
                try {
                        const rest = new REST({ version: '10' }).setToken(token);
                        await rest.put(Routes.applicationCommands(c.user.id), { body: SLASH_COMMANDS });
                        console.log('[Discord] Slash commands registered.');
                } catch (err) {
                        console.error('[Discord] Failed to register slash commands:', err);
                }

                // Set up status channel for persistent alerts
                let statusChannel: TextChannel | null = null;
                if (statusChannelId) {
                        try {
                                statusChannel = (await client.channels.fetch(statusChannelId)) as TextChannel;
                                console.log(`[Discord] Status channel set: #${statusChannel.name}`);
                        } catch {
                                console.warn(`[Discord] Could not find statusChannelId: ${statusChannelId}`);
                        }
                }

                const sendToStatus = (msg: string): void => {
                        if (!statusChannel) return;
                        const isImportant = msg.includes('✅') || msg.includes('🚫') || msg.includes('💀');
                        const ping = isImportant && alertRoleId ? `<@&${alertRoleId}> ` : '';
                        statusChannel.send(ping + msg).catch(() => {});
                };

                // Persistent status updates (connect/disconnect/death/retry)
                onPersistentUpdate(sendToStatus);

                // Player join/leave alerts
                onPlayerJoin(msg => statusChannel?.send(msg).catch(() => {}));
                onPlayerLeave(msg => statusChannel?.send(msg).catch(() => {}));

                // Minecraft → Discord chat relay
                let chatChannel: TextChannel | null = null;
                if (chatChannelId) {
                        try {
                                chatChannel = (await client.channels.fetch(chatChannelId)) as TextChannel;
                                console.log(`[Discord] Chat relay channel set: #${chatChannel.name}`);
                        } catch {
                                console.warn(`[Discord] Could not find chatChannelId: ${chatChannelId}`);
                        }
                }
                onChatMessage((username, message) => {
                        chatChannel?.send(`**<${username}>** ${message}`).catch(() => {});
                });
        });

        client.on(Events.InteractionCreate, async (interaction) => {
                if (!interaction.isChatInputCommand()) return;
                const channel = interaction.channel as TextChannel;
                const sendStatus = (msg: string) => channel?.send(msg).catch(() => {});
                try {
                        await handleSlash(interaction, sendStatus);
                } catch (err) {
                        console.error('[Discord] Slash command error:', err);
                        if (!interaction.replied) await interaction.reply({ content: '❌ Something went wrong.', flags: MessageFlags.Ephemeral });
                }
        });

        client.on(Events.MessageCreate, (message) => {
                const channel = message.channel as TextChannel;
                const sendStatus = (msg: string) => channel.send(msg).catch(() => {});
                handleMessage(message, sendStatus);
        });

        client.login(token).catch(err => {
                console.error(`[Discord] Failed to login: ${err}`);
        });
};
