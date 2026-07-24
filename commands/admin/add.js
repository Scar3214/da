const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const locale = require('../../utils/locale');
const { success, error } = require('../../utils/embeds');
const db = require('../../database/db');
const { checkLevelUp } = require('../../utils/levels');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('add')
    .setDescription('إضافة أشياء للعضو')
    .addSubcommand(sub =>
      sub.setName('xp')
        .setDescription('إضافة نقاط خبرة لعضو')
        .addUserOption(o => o.setName('user').setDescription('العضو المراد إضافة الخبرة له').setRequired(true))
        .addIntegerOption(o => o.setName('amount').setDescription('كمية نقاط الخبرة').setRequired(true).setMinValue(1))
        .addStringOption(o => o.setName('reason').setDescription('سبب إضافة الخبرة'))
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'xp') {
      const target = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      const reason = interaction.options.getString('reason') || 'بدون سبب محدد';

      if (!target) return interaction.reply({ embeds: [error(locale.get('general.userNotFound'))], flags: ['Ephemeral'] });
      if (target.bot) return interaction.reply({ embeds: [error('لا يمكنك إضافة خبرة للبوتات.')], flags: ['Ephemeral'] });

      await interaction.deferReply().catch(() => null);

      db.addXPAdmin(target.id, interaction.guildId, amount);
      await checkLevelUp(interaction.client, target.id, interaction.guildId, interaction.channelId).catch(() => null);

      return interaction.editReply({
        embeds: [success(locale.get('moderation.xpAdded', { amount: String(amount), user: `<@${target.id}>`, reason }))]
      });
    }
  }
};
