// =====================================
// BABY B - DISCORD NOTIFICATION BOT
// =====================================

require("dotenv").config();

const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    Events
} = require("discord.js");

// =====================================
// BOT SETTINGS
// =====================================

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds
    ]
});

let botReady = false;

client.once(Events.ClientReady, (bot) => {

    botReady = true;

    console.log("--------------------------------");
    console.log("BABY B DISCORD BOT ONLINE");
    console.log("BOT:", bot.user.tag);
    console.log("--------------------------------");

});

// =====================================
// WAIT FOR BOT
// =====================================

async function waitForBot() {

    if (botReady) return;

    await new Promise((resolve, reject) => {

        const timeout = setTimeout(() => {
            reject(new Error("Discord Bot connection timeout"));
        }, 15000);

        client.once(Events.ClientReady, () => {
            clearTimeout(timeout);
            resolve();
        });

    });

}

// =====================================
// SEND APPLICATION CARD
// =====================================

async function sendApplicationCard(data) {

    await waitForBot();

    const channel = await client.channels.fetch(
        process.env.DISCORD_APPLICATION_CHANNEL
    );

    if (!channel || !channel.isTextBased()) {
        throw new Error("Application channel not found");
    }

    const embed = new EmbedBuilder()

        .setColor("#ff3d9a")

        .setTitle("BABY B | NEW APPLICATION")

        .setDescription(
            "มีสมาชิกส่งใบสมัครเข้าแก๊งใหม่!"
        )

        .addFields(

            {
                name: "ชื่อ IC",
                value: String(data.icName || "-"),
                inline: true
            },

            {
                name: "อายุ IC",
                value: String(data.icAge || "-"),
                inline: true
            },

            {
                name: "เพศ IC",
                value: String(data.icGender || "-"),
                inline: true
            },

            {
                name: "ชื่อ OC",
                value: String(data.ocName || "-"),
                inline: true
            },

            {
                name: "อายุ OC",
                value: String(data.ocAge || "-"),
                inline: true
            },

            {
                name: "เพศ OC",
                value: String(data.ocGender || "-"),
                inline: true
            },

            {
                name: "เลเวล",
                value: String(data.level || "-"),
                inline: true
            },

            {
                name: "ชั่วโมงออนไลน์",
                value: String(data.onlineHours || "-"),
                inline: true
            },

            {
                name: "สายที่สมัคร",
                value: String(data.memberType || "-"),
                inline: true
            },

            {
                name: "เหตุผลที่อยากเข้าแก๊ง",
                value: String(data.reason || "-").slice(0, 1024),
                inline: false
            },

            {
                name: "Discord ผู้สมัคร",
                value: `<@${data.discordId}>`,
                inline: false
            },

            {
                name: "สถานะใบสมัคร",
                value: "🟡 รอตรวจสอบ",
                inline: false
            }

        )

        .setFooter({
            text: "BABY B OFFICIAL SYSTEM"
        })

        .setTimestamp();

    await channel.send({

        embeds: [embed],

        allowedMentions: {
            users: [data.discordId]
        }

    });

    console.log("Application notification sent!");

}

// =====================================
// BOT LOGIN
// =====================================

client.login(process.env.DISCORD_BOT_TOKEN);

// =====================================
// EXPORT
// =====================================

module.exports = {
    sendApplicationCard
};
