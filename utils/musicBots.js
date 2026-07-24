// Manages additional Discord bot accounts ("music bots") that each get their
// own persistent gateway connection + their own Lavalink manager, so more
// than one bot can play music at the same time (e.g. in different servers,
// or different voice channels of the same server).
//
// IMPORTANT: each token here must belong to a REAL Discord bot application
// (created via the Discord Developer Portal), and that bot must be invited
// to the server separately by the server owner (with Connect/Speak
// permissions) — this does not turn a personal user account into a bot.

const { Client, GatewayIntentBits } = require('discord.js');
const { setupMusic } = require('./music');
const db = require('../database/db');

let musicBotClients = new Map(); // token -> { client, ready, label }

async function startMusicBot(token) {
  const botClient = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates
    ]
  });

  setupMusic(botClient);

  const entry = { client: botClient, ready: false, label: token.slice(0, 6) + '...' };
  musicBotClients.set(token, entry);

  botClient.once('ready', () => {
    entry.ready = true;
    entry.label = botClient.user.tag;
    console.log(`[MusicBots] ${botClient.user.tag} is online and ready to play music.`);
  });

  botClient.on('error', (err) => {
    console.error(`[MusicBots] Client error (${entry.label}):`, err.message);
  });

  try {
    await botClient.login(token);
  } catch (err) {
    console.error('[MusicBots] Failed to log in with a music bot token:', err.message);
    musicBotClients.delete(token);
  }
}

async function loadMusicBots() {
  const tokens = db.getMusicBotTokens();
  for (const token of tokens) {
    if (!musicBotClients.has(token)) {
      await startMusicBot(token);
    }
  }
}

// Call this after saving new tokens from the dashboard so changes apply
// without needing a full bot restart.
async function reloadMusicBots() {
  const tokens = new Set(db.getMusicBotTokens());

  // Stop bots whose tokens were removed
  for (const [token, entry] of musicBotClients.entries()) {
    if (!tokens.has(token)) {
      entry.client.destroy().catch(() => {});
      musicBotClients.delete(token);
    }
  }

  // Start any newly added tokens
  for (const token of tokens) {
    if (!musicBotClients.has(token)) {
      await startMusicBot(token);
    }
  }
}

// Returns a list of { id, tag, client } for every music bot that is online
// AND is a member of the given guild (so it can actually join a voice channel there).
function getAvailableMusicBots(guildId) {
  const list = [];
  for (const entry of musicBotClients.values()) {
    if (entry.ready && entry.client.guilds.cache.has(guildId)) {
      list.push({ id: entry.client.user.id, tag: entry.client.user.tag, client: entry.client });
    }
  }
  return list;
}

function getMusicBotClientById(botId) {
  for (const entry of musicBotClients.values()) {
    if (entry.ready && entry.client.user.id === botId) return entry.client;
  }
  return null;
}

module.exports = { loadMusicBots, reloadMusicBots, getAvailableMusicBots, getMusicBotClientById };
