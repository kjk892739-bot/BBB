require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  PermissionFlagsBits
} = require("discord.js");

const admin = require("firebase-admin");

// ========================================
// 1. ตรวจสอบ Environment Variables
// ========================================

const requiredEnv = [
  "FIREBASE_SERVICE_ACCOUNT_BASE64",
  "DISCORD_TOKEN",
  "DISCORD_APPLICATION_CHANNEL_ID",
  "DISCORD_ACTIVITY_CHANNEL_ID"
];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`❌ Missing environment variable: ${key}`);
    process.exit(1);
  }
}

// ========================================
// 2. เชื่อมต่อ Firebase
// ========================================

try {
  const serviceAccount = JSON.parse(
    Buffer.from(
      process.env.FIREBASE_SERVICE_ACCOUNT_BASE64,
      "base64"
    ).toString("utf8")
  );

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });

} catch (error) {
  console.error("❌ Firebase initialization failed:", error.message);
  process.exit(1);
}

const db = admin.firestore();

// ========================================
// 3. ตั้งค่า Discord Client
// ========================================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds
  ]
});

const APPLICATION_CHANNEL_ID =
  process.env.DISCORD_APPLICATION_CHANNEL_ID;

const ACTIVITY_CHANNEL_ID =
  process.env.DISCORD_ACTIVITY_CHANNEL_ID;

// ========================================
// 4. ค่าระบบ
// ========================================

const POLL_INTERVAL = 15000;

let isChecking = false;

// ========================================
// 5. ฟังก์ชันสร้าง Embed
// ========================================

function createEmbed(title, description, color) {
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(description)
    .setColor(color)
    .setFooter({
      text: "BABY-B COMMUNITY SYSTEM"
    })
    .setTimestamp();
}

// ========================================
// 6. ดึง Discord Channel
// ========================================

async function getChannel(channelId) {
  const channel = await client.channels.fetch(channelId);

  if (!channel || !channel.isTextBased()) {
    throw new Error(`ไม่พบ Text Channel: ${channelId}`);
  }

  return channel;
}

// ========================================
// 7. แจ้งเตือนใบสมัครใหม่
// ========================================

async function checkApplications() {
  const channel = await getChannel(
    APPLICATION_CHANNEL_ID
  );

  const snapshot = await db
    .collection("applications")
    .where("status", "==", "pending")
    .limit(20)
    .get();

  for (const applicationDoc of snapshot.docs) {
    const application = applicationDoc.data();

    if (application.discordNotified === true) {
      continue;
    }

    const lockRef = db
      .collection("notificationLogs")
      .doc(`application_${applicationDoc.id}`);

    // ป้องกันการประมวลผลใบสมัครเดิมซ้ำ
    const lockCreated = await db.runTransaction(
      async (transaction) => {
        const lockDoc = await transaction.get(lockRef);

        if (lockDoc.exists) {
          return false;
        }

        transaction.create(lockRef, {
          type: "application",
          applicationId: applicationDoc.id,
          status: "processing",
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return true;
      }
    );

    if (!lockCreated) {
      continue;
    }

    try {
      const embed = createEmbed(
        "📩 มีใบสมัครสมาชิกใหม่!",
        [
          `**ชื่อในเกม:** ${application.gameName || "-"}`,
          `**Discord:** ${application.discordUsername || "-"}`,
          `**Discord ID:** ${application.discordId || "-"}`,
          `**อายุ:** ${application.age || "-"}`,
          `**ประสบการณ์:** ${application.experience || "-"}`,
          `**เหตุผล:** ${application.reason || "-"}`,
          "",
          `**รหัสใบสมัคร:** ${applicationDoc.id}`,
          "",
          "กรุณาตรวจสอบใบสมัครผ่านหน้า Admin"
        ].join("\n"),
        0xff2d8d
      );

      await channel.send({
        embeds: [embed],
        allowedMentions: {
          parse: []
        }
      });

      await db.runTransaction(async (transaction) => {
        const applicationRef = db
          .collection("applications")
          .doc(applicationDoc.id);

        transaction.update(applicationRef, {
          discordNotified: true
        });

        transaction.update(lockRef, {
          status: "sent",
          sentAt: admin.firestore.FieldValue.serverTimestamp()
        });
      });

      console.log(
        `✅ Application notification sent: ${applicationDoc.id}`
      );

    } catch (error) {
      console.error(
        `❌ Application notification failed: ${applicationDoc.id}`,
        error
      );

      await lockRef.delete().catch(() => {});
    }
  }
}

// ========================================
// 8. แปลงเวลาเริ่มกิจกรรม
// ========================================

function getActivityStartTime(activity) {
  if (!activity.startAt) {
    return null;
  }

  if (typeof activity.startAt.toDate === "function") {
    return activity.startAt.toDate();
  }

  const date = new Date(activity.startAt);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

// ========================================
// 9. ตรวจสอบกิจกรรม
// ========================================

async function checkActivities() {
  const channel = await getChannel(
    ACTIVITY_CHANNEL_ID
  );

  const snapshot = await db
    .collection("activities")
    .where("active", "==", true)
    .get();

  const now = Date.now();

  for (const activityDoc of snapshot.docs) {
    const activity = activityDoc.data();

    const startTime = getActivityStartTime(activity);

    if (!startTime) {
      console.warn(
        `⚠️ กิจกรรมไม่มีเวลาเริ่มต้น: ${activityDoc.id}`
      );
      continue;
    }

    const startTimestamp = startTime.getTime();

    const remaining = startTimestamp - now;

    // ไม่แจ้งกิจกรรมที่ผ่านไปแล้วเกิน 1 นาที
    if (remaining < -60000) {
      continue;
    }

    // แจ้งก่อนเริ่ม 1 นาที
    if (remaining <= 60000 && remaining > 0) {
      await sendActivityNotification(
        channel,
        activityDoc.id,
        activity,
        "before"
      );
    }

    // แจ้งเมื่อถึงเวลาเริ่มกิจกรรม
    if (remaining <= 0 && remaining >= -60000) {
      await sendActivityNotification(
        channel,
        activityDoc.id,
        activity,
        "start"
      );
    }
  }
}

// ========================================
// 10. ส่งข้อความแจ้งเตือนกิจกรรม
// ========================================

async function sendActivityNotification(
  channel,
  activityId,
  activity,
  notificationType
) {
  const logId = `activity_${activityId}_${notificationType}`;

  const logRef = db
    .collection("notificationLogs")
    .doc(logId);

  // ตรวจสอบว่ากิจกรรมนี้เคยแจ้งแล้วหรือไม่
  const lockCreated = await db.runTransaction(
    async (transaction) => {
      const logDoc = await transaction.get(logRef);

      if (logDoc.exists) {
        return false;
      }

      transaction.create(logRef, {
        type: "activity",
        activityId,
        notificationType,
        status: "processing",
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });

      return true;
    }
  );

  if (!lockCreated) {
    return;
  }

  try {
    const isStarting = notificationType === "start";

    const title = isStarting
      ? "🚨 กิจกรรมเริ่มต้นแล้ว!"
      : "⏰ กิจกรรมกำลังจะเริ่มใน 1 นาที!";

    const description = [
      `**กิจกรรม:** ${activity.name || "ไม่ระบุชื่อ"}`,
      `**รายละเอียด:** ${activity.description || "-"}`,
      "",
      isStarting
        ? "กิจกรรมเริ่มต้นแล้ว สามารถเข้าร่วมได้!"
        : "เตรียมตัวให้พร้อมสำหรับกิจกรรม!"
    ].join("\n");

    const embed = createEmbed(
      title,
      description,
      isStarting ? 0x2ecc71 : 0xffb020
    );

    await channel.send({
      content: "@everyone",
      embeds: [embed],
      allowedMentions: {
        parse: ["everyone"]
      }
    });

    await logRef.update({
      status: "sent",
      sentAt: admin.firestore.FieldValue.serverTimestamp()
    });

    console.log(
      `✅ Activity notification sent: ${activity.name} (${notificationType})`
    );

  } catch (error) {
    console.error(
      `❌ Activity notification failed: ${activityId}`,
      error
    );

    // ลบ Log เพื่อให้ระบบลองส่งใหม่ในการตรวจสอบครั้งถัดไป
    await logRef.delete().catch(() => {});
  }
}

// ========================================
// 11. ระบบตรวจสอบข้อมูลทั้งหมด
// ========================================

async function runChecks() {
  if (isChecking) {
    return;
  }

  isChecking = true;

  try {
    await checkApplications();
    await checkActivities();

  } catch (error) {
    console.error("❌ Bot checking error:", error);

  } finally {
    isChecking = false;
  }
}

// ========================================
// 12. เมื่อบอทออนไลน์
// ========================================

client.once("ready", async () => {
  console.log("--------------------------------");
  console.log("🐝 BABY-B DISCORD BOT ONLINE");
  console.log(`🤖 Bot: ${client.user.tag}`);
  console.log("🕒 Timezone: Asia/Bangkok");
  console.log("--------------------------------");

  // ตรวจสอบทันทีเมื่อเริ่มทำงาน
  await runChecks();

  // ตรวจสอบซ้ำทุก 15 วินาที
  setInterval(runChecks, POLL_INTERVAL);
});

// ========================================
// 13. จัดการ Error
// ========================================

client.on("error", (error) => {
  console.error("❌ Discord Client Error:", error);
});

process.on("unhandledRejection", (error) => {
  console.error("❌ Unhandled Rejection:", error);
});

process.on("uncaughtException", (error) => {
  console.error("❌ Uncaught Exception:", error);
});

// ========================================
// 14. เข้าสู่ระบบ Discord
// ========================================

client.login(process.env.DISCORD_TOKEN);
