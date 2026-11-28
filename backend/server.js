// =================================
// BABY B - BACKEND SERVER
// =================================

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");

const app = express();
const PORT = process.env.PORT || 3000;

// =================================
// BASIC SETTINGS
// =================================

app.use(cors({
    origin: process.env.WEBSITE_URL
}));

app.use(express.json({
    limit: "20kb"
}));

// =================================
// FIREBASE CONNECTION
// =================================

if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw new Error("Missing Firebase service account");
}

const serviceAccount = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

// =================================
// AUTHENTICATION
// =================================

async function verifyUser(req, res, next) {

    try {

        const authorization = req.headers.authorization;

        if (!authorization ||
            !authorization.startsWith("Bearer ")) {

            return res.status(401).json({
                success: false,
                message: "กรุณาเข้าสู่ระบบ"
            });

        }

        const token = authorization.split(" ")[1];

        const decoded = await admin.auth().verifyIdToken(token);

        req.user = decoded;

        next();

    } catch (error) {

        return res.status(401).json({
            success: false,
            message: "การยืนยันตัวตนไม่สำเร็จ"
        });

    }

}

// =================================
// HOME API
// =================================

app.get("/", (req, res) => {

    res.json({
        name: "BABY B",
        status: "ONLINE",
        version: "1.0.0"
    });

});

// =================================
// APPLICATION API
// =================================

app.post("/api/applications", verifyUser, async (req, res) => {

    try {

        const {
            icName,
            icAge,
            icGender,
            ocName,
            ocAge,
            ocGender,
            level,
            onlineHours,
            memberType,
            reason,
            discordId
        } = req.body;

        if (
            !icName ||
            !ocName ||
            !memberType ||
            !reason ||
            !discordId
        ) {

            return res.status(400).json({
                success: false,
                message: "กรุณากรอกข้อมูลให้ครบ"
            });

        }

        if (!/^\d{17,20}$/.test(String(discordId))) {

            return res.status(400).json({
                success: false,
                message: "Discord ID ไม่ถูกต้อง"
            });

        }

        const application = {

            uid: req.user.uid,

            icName,
            icAge,
            icGender,

            ocName,
            ocAge,
            ocGender,

            level,
            onlineHours,

            memberType,
            reason,

            discordId,

            status: "pending",

            createdAt: admin.firestore.FieldValue.serverTimestamp()

        };

        const result = await db
            .collection("applications")
            .add(application);

        // ส่งแจ้งเตือน Discord
        const { sendApplicationCard } = require("./bot");

        await sendApplicationCard(application);

        res.status(201).json({

            success: true,

            message: "ส่งใบสมัครเรียบร้อยแล้ว",

            applicationId: result.id

        });

    } catch (error) {

        console.error("Application Error:", error);

        res.status(500).json({

            success: false,

            message: "ไม่สามารถส่งใบสมัครได้"

        });

    }

});

// =================================
// SERVER START
// =================================

app.listen(PORT, () => {

    console.log("--------------------------------");
    console.log("BABY B BACKEND STARTED");
    console.log("PORT:", PORT);
    console.log("--------------------------------");

});
