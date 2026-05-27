# AternosBOT — Setup for Dummies (24/7)

## 1. Get a Discord bot token
1. https://discord.com/developers/applications → **New Application**.
2. Left sidebar → **Bot** → **Reset Token** → copy it.
3. Same page → enable **Message Content Intent** (toggle ON, save).
4. Left sidebar → **OAuth2 → URL Generator** → check `bot` + `applications.commands`,
   then under permissions check **Send Messages, Read Message History, Use Slash Commands**.
   Copy the generated URL, open it, invite the bot to your server.

## 2. Get your Discord channel IDs
In Discord: **Settings → Advanced → Developer Mode ON**.
Right-click a channel → **Copy Channel ID**. You need two:
- `chatChannelId` — channel for Minecraft↔Discord chat relay
- `statusChannelId` — channel for connection alerts

(Optional) Right-click a role → **Copy Role ID** for `adminRoleId` / `alertRoleId`.

## 3. Fill in `config.json`
```json
{
  "client": {
    "enabled": true,
    "host": "your-server.aternos.me",
    "port": 25565,
    "username": "YourBotName",
    "version": "1.21.1"
  },
  "discord": {
    "chatChannelId": "...",
    "statusChannelId": "...",
    "adminRoleId": "",
    "alertRoleId": ""
  }
}
```

## 4. Fill in `.env`
Rename `.env.example` to `.env` and paste your Discord token:
```
DISCORD_BOT_TOKEN=your_token_here
AUTO_CONNECT=true
```

## 5. Deploy to Render (free 24/7 hosting)
1. Push this folder to a **GitHub** repo.
2. https://render.com → **New → Web Service** → connect the repo.
3. Render auto-detects `render.yaml`. Confirm.
4. **Environment** tab → add `DISCORD_BOT_TOKEN` with your token.
5. Click **Deploy**. Wait ~2 min. Copy the URL Render gives you (e.g. `https://aternosbot.onrender.com`).

## 6. Keep it awake 24/7 (Render free tier sleeps after 15 min)
1. https://uptimerobot.com → free account → **+ Add New Monitor**.
2. Type: **HTTP(s)**. URL: your Render URL. Interval: **5 minutes**.
3. Save. UptimeRobot will ping your bot forever — it never sleeps.

## 7. Start your Aternos server
The bot auto-joins. If it disconnects, it auto-reconnects every few seconds.

---

## Discord commands
- `/help` — list all commands
- `/status`, `/uptime`, `/pos`, `/inventory`
- `/join`, `/disconnect`
- `/say <msg>`, `/cmd <command>` (admin)
- `/time`, `/weather`
- Anything typed in the chat channel → relayed to Minecraft.
- Real Minecraft player chat → relayed to Discord (server messages filtered out).

## Local testing
```bash
npm install
npm start
```
