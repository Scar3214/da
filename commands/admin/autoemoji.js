const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const locale = require('../../utils/locale');
const { success, error } = require('../../utils/embeds');
const db = require('../../database/db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('autoemoji')
    .setDescription('إضافة أوتو إيموجي')
    .addStringOption(o => o.setName('trigger').setDescription('نص التشغيل').setRequired(true))
    .addStringOption(o => o.setName('emoji').setDescription('الإيموجي المراد تفاعل البوت به').setRequired(true))
    .addBooleanOption(o => o.setName('delete_message').setDescription('مسح رسالة العضو بعد التفاعل'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    const trigger = interaction.options.getString('trigger').toLowerCase();
    const emoji = interaction.options.getString('emoji');
    const deleteTrigger = interaction.options.getBoolean('delete_message') ? 1 : 0;

    const existing = db.getAutoEmojis(interaction.guildId).find(r => r.trigger === trigger);
    if (existing) return interaction.reply({ embeds: [error(locale.get('general.alreadyExists'))], flags: ['Ephemeral'] });

    db.addAutoEmoji(interaction.guildId, trigger, emoji, deleteTrigger);
    return interaction.reply({ embeds: [success(locale.get('moderation.autoEmojiAdded', { trigger, emoji }))] });
  }
};
