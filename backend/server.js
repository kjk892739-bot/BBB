require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const admin = require("firebase-admin");
const path = require("path");

const app = express();

const PORT = process.env.PORT || 3000;

app.use(helmet({
    crossOriginResourcePolicy: {
        policy: "cross-origin"
    }
}));

app.use(cors({
    origin: process.env.FRONTEND_URL,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({
    limit: "100kb"
}));

app.use(express.static(path.join(__dirname, "../")));

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false
});

app.use("/api/", limiter);

// =====================================
// FIREBASE INITIALIZATION
// =====================================

if (!admin.apps.length) {
    const encoded = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;

    if (!encoded) {
        throw new Error("Missing Firebase service account configuration");
    }

    const serviceAccount = JSON.parse(
        Buffer.from(encoded, "base64").toString("utf8")
    );

    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}

const db = admin.firestore();

// =====================================
// AUTHENTICATION
// =====================================

async function authenticate(req, res, next) {
    try {
        const header = req.headers.authorization;

        if (!header || !header.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "กรุณาเข้าสู่ระบบ"
            });
        }

        const token = header.split(" ")[1];

        const decoded = await admin.auth().verifyIdToken(token);

        req.user = decoded;

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Authentication failed"
        });
    }
}

async function requireAdmin(req, res, next) {
    try {
        if (
            !process.env.ADMIN_UID ||
            req.user.uid !== process.env.ADMIN_UID
        ) {
            return res.status(403).json({
                success: false,
                message: "ไม่มีสิทธิ์เข้าถึงระบบ Admin"
            });
        }

        next();

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Authorization error"
        });
    }
}

// =====================================
// AUDIT LOG
// =====================================

async function createLog(uid, action, details = {}) {
    await db.collection("adminLogs").add({
        uid,
        action,
        details,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
}

// =====================================
// HEALTH CHECK
// =====================================

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        service: "BABY-B API",
        status: "running",
        timestamp: new Date().toISOString()
    });
});

// =====================================
// APPLICATION SYSTEM
// =====================================

app.post("/api/applications", async (req, res) => {
    try {
        const {
            gameName,
            discordUsername,
            discordId,
            age,
            experience,
            reason,
            contact
        } = req.body;

        const fields = {
            gameName,
            discordUsername,
            discordId,
            age,
            experience,
            reason,
            contact
        };

        for (const [key, value] of Object.entries(fields)) {
            if (
                typeof value !== "string" ||
                !value.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: `ข้อมูล ${key} ไม่ถูกต้อง`
                });
            }
        }

        if (
            gameName.length > 50 ||
            discordUsername.length > 50 ||
            discordId.length > 30 ||
            reason.length > 1000 ||
            contact.length > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "ข้อมูลบางรายการยาวเกินกำหนด"
            });
        }

        const parsedAge = Number(age);

        if (
            !Number.isInteger(parsedAge) ||
            parsedAge < 1 ||
            parsedAge > 99
        ) {
            return res.status(400).json({
                success: false,
                message: "อายุไม่ถูกต้อง"
            });
        }

        const existing = await db
            .collection("applications")
            .where("discordId", "==", discordId.trim())
            .where("status", "==", "pending")
            .limit(1)
            .get();

        if (!existing.empty) {
            return res.status(409).json({
                success: false,
                message: "คุณมีใบสมัครที่กำลังรอพิจารณา"
            });
        }

        const application = {
            gameName: gameName.trim(),
            discordUsername: discordUsername.trim(),
            discordId: discordId.trim(),
            age: parsedAge,
            experience: experience.trim(),
            reason: reason.trim(),
            contact: contact.trim(),
            status: "pending",
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        };

        const ref = await db
            .collection("applications")
            .add(application);

        res.status(201).json({
            success: true,
            message: "ส่งใบสมัครเรียบร้อยแล้ว",
            applicationId: ref.id
        });

    } catch (error) {
        console.error("Application Error:", error);

        res.status(500).json({
            success: false,
            message: "ไม่สามารถส่งใบสมัครได้"
        });
    }
});

// =====================================
// ADMIN APPLICATIONS
// =====================================

app.get(
    "/api/admin/applications",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            const snapshot = await db
                .collection("applications")
                .orderBy("createdAt", "desc")
                .get();

            const applications = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));

            res.json({
                success: true,
                data: applications
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "ไม่สามารถโหลดใบสมัครได้"
            });
        }
    }
);

// =====================================
// UPDATE APPLICATION STATUS
// =====================================

app.put(
    "/api/admin/applications/:id",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            const { status } = req.body;

            const allowed = [
                "pending",
                "approved",
                "rejected"
            ];

            if (!allowed.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "สถานะไม่ถูกต้อง"
                });
            }

            const ref = db
                .collection("applications")
                .doc(req.params.id);

            const doc = await ref.get();

            if (!doc.exists) {
                return res.status(404).json({
                    success: false,
                    message: "ไม่พบใบสมัคร"
                });
            }

            await ref.update({
                status,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });

            await createLog(
                req.user.uid,
                "UPDATE_APPLICATION",
                {
                    applicationId: req.params.id,
                    status
                }
            );

            res.json({
                success: true,
                message: "อัปเดตสถานะเรียบร้อย"
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "ไม่สามารถอัปเดตสถานะได้"
            });
        }
    }
);

// =====================================
// MEMBERS
// =====================================

app.get("/api/members", async (req, res) => {
    try {
        const snapshot = await db
            .collection("members")
            .where("visible", "==", true)
            .get();

        const members = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        res.json({
            success: true,
            data: members
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "ไม่สามารถโหลดสมาชิกได้"
        });
    }
});

app.post(
    "/api/admin/members",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            const {
                name,
                role,
                rank,
                status,
                visible
            } = req.body;

            if (
                typeof name !== "string" ||
                typeof role !== "string" ||
                typeof rank !== "string"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "ข้อมูลสมาชิกไม่ถูกต้อง"
                });
            }

            const ref = await db.collection("members").add({
                name: name.trim(),
                role: role.trim(),
                rank: rank.trim(),
                status: status || "active",
                visible: visible !== false,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            await createLog(req.user.uid, "CREATE_MEMBER", {
                memberId: ref.id
            });

            res.status(201).json({
                success: true,
                id: ref.id
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "ไม่สามารถเพิ่มสมาชิกได้"
            });
        }
    }
);

app.delete(
    "/api/admin/members/:id",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            await db.collection("members")
                .doc(req.params.id)
                .delete();

            await createLog(req.user.uid, "DELETE_MEMBER", {
                memberId: req.params.id
            });

            res.json({
                success: true,
                message: "ลบสมาชิกเรียบร้อย"
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "ไม่สามารถลบสมาชิกได้"
            });
        }
    }
);

// =====================================
// ACTIVITIES
// =====================================

app.get("/api/activities", async (req, res) => {
    try {
        const snapshot = await db
            .collection("activities")
            .get();

        const activities = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        res.json({
            success: true,
            data: activities
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "ไม่สามารถโหลดกิจกรรมได้"
        });
    }
});

app.post(
    "/api/admin/activities",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            const {
                name,
                time,
                enabled
            } = req.body;

            if (
                typeof name !== "string" ||
                typeof time !== "string" ||
                !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "ข้อมูลกิจกรรมหรือเวลาไม่ถูกต้อง"
                });
            }

            const ref = await db.collection("activities").add({
                name: name.trim(),
                time,
                enabled: enabled !== false,
                timezone: "Asia/Bangkok",
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            await createLog(req.user.uid, "CREATE_ACTIVITY", {
                activityId: ref.id
            });

            res.status(201).json({
                success: true,
                id: ref.id
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "ไม่สามารถสร้างกิจกรรมได้"
            });
        }
    }
);

// =====================================
// RULES
// =====================================

app.get("/api/rules", async (req, res) => {
    try {
        const snapshot = await db
            .collection("rules")
            .orderBy("order", "asc")
            .get();

        res.json({
            success: true,
            data: snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }))
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "ไม่สามารถโหลดกฎได้"
        });
    }
});

app.put(
    "/api/admin/rules/:id",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            const { title, content, order } = req.body;

            if (
                typeof title !== "string" ||
                typeof content !== "string"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "ข้อมูลกฎไม่ถูกต้อง"
                });
            }

            await db.collection("rules")
                .doc(req.params.id)
                .update({
                    title,
                    content,
                    order: Number(order) || 0,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });

            await createLog(req.user.uid, "UPDATE_RULE", {
                ruleId: req.params.id
            });

            res.json({
                success: true,
                message: "แก้ไขกฎเรียบร้อย"
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "ไม่สามารถแก้ไขกฎได้"
            });
        }
    }
);

// =====================================
// WEBSITE SETTINGS
// =====================================

app.get("/api/settings", async (req, res) => {
    try {
        const doc = await db
            .collection("settings")
            .doc("website")
            .get();

        res.json({
            success: true,
            data: doc.exists ? doc.data() : {}
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "ไม่สามารถโหลดการตั้งค่าได้"
        });
    }
});

app.put(
    "/api/admin/settings",
    authenticate,
    requireAdmin,
    async (req, res) => {
        try {
            await db.collection("settings")
                .doc("website")
                .set(req.body, { merge: true });

            await createLog(req.user.uid, "UPDATE_SETTINGS");

            res.json({
                success: true,
                message: "บันทึกการตั้งค่าแล้ว"
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "บันทึกการตั้งค่าไม่สำเร็จ"
            });
        }
    }
);

// =====================================
// START SERVER
// =====================================

app.listen(PORT, () => {
    console.log(`BABY-B API running on port ${PORT}`);
});
