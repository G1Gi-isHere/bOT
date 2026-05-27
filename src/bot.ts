import Mineflayer from 'mineflayer';
import { sleep, getRandom } from "./utils.ts";
import CONFIG from "../config.json" with {type: 'json'};

let loop: NodeJS.Timeout | undefined;
let bot: Mineflayer.Bot | undefined;
let connected = false;
let manuallyDisconnected = false;
let reconnecting = false;
let connectedAt: Date | null = null;

type StatusCallback = (msg: string) => void;
type PlayerCallback = (name: string) => void;
type ChatCallback = (username: string, message: string) => void;

let statusCallback: StatusCallback | null = null;
let persistentCallback: StatusCallback | null = null;
let playerJoinCallback: PlayerCallback | null = null;
let playerLeaveCallback: PlayerCallback | null = null;
let chatCallback: ChatCallback | null = null;

export const onStatusChange = (cb: StatusCallback): void => { statusCallback = cb; };
export const onPersistentUpdate = (cb: StatusCallback): void => { persistentCallback = cb; };
export const onPlayerJoin = (cb: PlayerCallback): void => { playerJoinCallback = cb; };
export const onPlayerLeave = (cb: PlayerCallback): void => { playerLeaveCallback = cb; };
export const onChatMessage = (cb: ChatCallback): void => { chatCallback = cb; };

const notify = (msg: string): void => {
        console.log(msg);
        statusCallback?.(msg);
        persistentCallback?.(msg);
};

export const isConnected = (): boolean => connected;

export const getInventory = (): string[] => {
        if (!bot || !connected) return [];
        return bot.inventory.items().map(item => `${item.count}x ${item.displayName}`);
};

export const getPosition = (): { x: number; y: number; z: number } | null => {
        if (!bot || !connected || !bot.entity) return null;
        const { x, y, z } = bot.entity.position;
        return { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
};

export const getUptime = (): string => {
        if (!connectedAt) return 'Not connected';
        const totalSeconds = Math.floor((Date.now() - connectedAt.getTime()) / 1000);
        const h = Math.floor(totalSeconds / 3600);
        const m = Math.floor((totalSeconds % 3600) / 60);
        const s = totalSeconds % 60;
        if (h > 0) return `${h}h ${m}m ${s}s`;
        if (m > 0) return `${m}m ${s}s`;
        return `${s}s`;
};

export const runMinecraftCommand = (command: string): boolean => {
        if (!bot || !connected) {
                console.log(`[Discord] Bot not connected, cannot run: ${command}`);
                return false;
        }
        try { bot.chat(command); } catch (e) { console.log(`[Discord] chat failed: ${(e as Error).message}`); return false; }
        console.log(`[Discord] Ran command: ${command}`);
        return true;
};

export const sayInGame = (message: string): boolean => {
        if (!bot || !connected) return false;
        try { bot.chat(message); } catch (e) { console.log(`[Discord] say failed: ${(e as Error).message}`); return false; }
        console.log(`[Discord] Bot said: ${message}`);
        return true;
};

const teardown = (): void => {
        if (loop) { clearInterval(loop); loop = undefined; }
        connected = false;
        connectedAt = null;
        if (bot) {
                try { bot.removeAllListeners(); } catch {}
                try { (bot as any)._client?.removeAllListeners?.(); } catch {}
                try { (bot as any)._client?.socket?.removeAllListeners?.(); } catch {}
                try { (bot as any)._client?.socket?.on?.('error', () => {}); } catch {}
                try { bot.quit(); } catch {}
                try { bot.end(); } catch {}
                bot = undefined;
        }
};

export const disconnectBot = (): boolean => {
        if (!bot || !connected) return false;
        manuallyDisconnected = true;
        teardown();
        console.log('[Discord] Bot manually disconnected.');
        return true;
};

export const joinBot = (): boolean => {
        if (connected || reconnecting) return false;
        manuallyDisconnected = false;
        createBot();
        return true;
};

const scheduleReconnect = async (reason: string): Promise<void> => {
        if (manuallyDisconnected || reconnecting) return;
        reconnecting = true;
        const secs = CONFIG.action.retryDelay / 1000;
        notify(`⏳ ${reason} — retrying in ${secs} seconds...`);
        teardown();
        await sleep(CONFIG.action.retryDelay);
        reconnecting = false;
        if (manuallyDisconnected) return;
        createBot();
};

const createBot = (): void => {
        if (bot) teardown();
        notify(`🔄 Connecting to \`${CONFIG.client.host}\`...`);

        try {
                bot = Mineflayer.createBot({
                        host: CONFIG.client.host,
                        port: +CONFIG.client.port,
                        username: CONFIG.client.username,
                        ...(CONFIG.client.version ? { version: CONFIG.client.version } : {}),
                } as const);
        } catch (e) {
                void scheduleReconnect(`❌ Failed to create bot: ${(e as Error).message}`);
                return;
        }

        const thisBot = bot;

        // CRITICAL: use .on (not .once) so repeated socket errors (ECONNRESET on write
        // after the connection already dropped) don't crash the Node process.
        thisBot.on('error', (error: Error & { code?: string }) => {
                // ECONNRESET / EPIPE during/after disconnect is expected — log quietly.
                if (error.code === 'ECONNRESET' || error.code === 'EPIPE') {
                        console.log(`[Bot] Socket ${error.code} (connection dropped)`);
                        return;
                }
                notify(`❌ Error: ${error.message}`);
        });

        // Attach an error swallower to the underlying TCP socket as a last-resort
        // guard against unhandled 'error' events from the network layer.
        const attachSocketGuard = (): void => {
                try {
                        const client: any = (thisBot as any)._client;
                        const sock = client?.socket;
                        if (sock && !sock.__guarded) {
                                sock.__guarded = true;
                                sock.on('error', (err: Error & { code?: string }) => {
                                        console.log(`[Bot] Socket error: ${err.code || err.message}`);
                                });
                        }
                        if (client && !client.__guarded) {
                                client.__guarded = true;
                                client.on('error', (err: Error) => {
                                        console.log(`[Bot] Client error: ${err.message}`);
                                });
                        }
                } catch {}
        };
        attachSocketGuard();

        thisBot.once('kicked', rawResponse => {
                const extractReason = (v: any): string => {
                        if (typeof v === 'string') return v;
                        if (typeof v !== 'object' || v === null) return String(v);
                        if (v.type === 'compound' && v.value) return extractReason(v.value);
                        if (v.translate?.value) return v.translate.value;
                        if (v.translate) return extractReason(v.translate);
                        if (v.text) return v.text;
                        if (v.with?.[0]) return extractReason(v.with[0]);
                        return JSON.stringify(v);
                };
                let reason: string;
                try {
                        const parsed = typeof rawResponse === 'string' ? JSON.parse(rawResponse) : rawResponse;
                        reason = extractReason(parsed);
                } catch {
                        reason = String(rawResponse);
                }
                notify(`🚫 Kicked: ${reason}`);
                // 'end' will fire right after — let it trigger the single reconnect.
        });

        thisBot.once('end', (reason?: string) => {
                if (thisBot !== bot) return; // stale listener from old bot
                void scheduleReconnect(`🔌 Disconnected${reason ? ` (${reason})` : ''}`);
        });

        thisBot.once('login', () => {
                notify(`🔑 Logging in as **${CONFIG.client.username}**...`);
                attachSocketGuard();
        });

        thisBot.once('spawn', () => {
                connected = true;
                connectedAt = new Date();
                notify(`✅ **${CONFIG.client.username}** is now connected to \`${CONFIG.client.host}\`!`);

                thisBot.on('death', () => {
                        notify(`💀 Bot died — auto-respawning in 1s...`);
                        setTimeout(() => { try { (thisBot as any).respawn(); } catch {} }, 1000);
                });

                thisBot.on('chat', (username, message) => {
                        if (!username) return;
                        if (username === CONFIG.client.username) return;
                        if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) return;
                        if (!thisBot.players[username]) return;
                        if (message.startsWith('/')) return;
                        console.log(`[MC Chat] <${username}> ${message}`);
                        chatCallback?.(username, message);
                });

                thisBot.on('playerJoined', player => {
                        if (player.username === CONFIG.client.username) return;
                        const msg = `👤 **${player.username}** joined the server.`;
                        console.log(`[MC] ${msg}`);
                        playerJoinCallback?.(msg);
                });

                thisBot.on('playerLeft', player => {
                        if (player.username === CONFIG.client.username) return;
                        const msg = `👋 **${player.username}** left the server.`;
                        console.log(`[MC] ${msg}`);
                        playerLeaveCallback?.(msg);
                });

                const changePos = async (): Promise<void> => {
                        try {
                                const lastAction = getRandom(CONFIG.action.commands) as Mineflayer.ControlState;
                                const halfChance = Math.random() < 0.5;
                                thisBot.setControlState('sprint', halfChance);
                                thisBot.setControlState(lastAction, true);
                                await sleep(CONFIG.action.holdDuration / 2);
                                thisBot.clearControlStates();
                        } catch {}
                };

                const changeView = async (): Promise<void> => {
                        try {
                                const yaw = (Math.random() * Math.PI) - (0.5 * Math.PI);
                                const pitch = (Math.random() * Math.PI) - (0.5 * Math.PI);
                                await thisBot.look(yaw, pitch, false);
                        } catch {}
                };

                if (loop) clearInterval(loop);
                loop = setInterval(() => {
                        if (thisBot !== bot || !connected) return;
                        void changeView();
                        void changePos();
                }, CONFIG.action.holdDuration);
        });
};

// Last-resort safety net: never let an unhandled socket error kill the process.
process.on('uncaughtException', (err: Error & { code?: string }) => {
        if (err?.code === 'ECONNRESET' || err?.code === 'EPIPE') {
                console.log(`[Process] Swallowed ${err.code} from socket`);
                return;
        }
        console.error('[Process] Uncaught:', err);
});
process.on('unhandledRejection', reason => {
        console.error('[Process] Unhandled rejection:', reason);
});

export default (): void => {
        if (!CONFIG.client.enabled) {
                console.log('[Bot] Disabled in config — not connecting.');
                return;
        }
        if (process.env.AUTO_CONNECT === 'false') {
                console.log('[Bot] AUTO_CONNECT=false — use /join in Discord to connect.');
                return;
        }
        createBot();
};
