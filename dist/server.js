"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_dns_1 = __importDefault(require("node:dns"));
node_dns_1.default.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const mongoose_1 = __importDefault(require("mongoose"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const questions_1 = require("./questions");
const QuizResult_1 = __importDefault(require("./QuizResult"));
const user_1 = __importDefault(require("./user"));
const app = (0, express_1.default)();
const PORT = Number(process.env.PORT) || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "";
if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from the environment variables.");
}
app.use((0, cors_1.default)());
app.use(express_1.default.json());
// Authentication middleware
function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.status(401).json({ message: "Please log in first." });
        return;
    }
    const token = authHeader.substring(7);
    try {
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        if (typeof decoded.userId !== "string") {
            res.status(401).json({ message: "Invalid token." });
            return;
        }
        req.userId = decoded.userId;
        next();
    }
    catch {
        res.status(401).json({
            message: "Your login session is invalid or expired. Please log in again.",
        });
    }
}
// Register a new user
app.post("/api/auth/register", async (req, res) => {
    try {
        const { name, email, password } = req.body ?? {};
        if (typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            name.trim().length < 2 ||
            name.trim().length > 100 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
            password.length < 8 ||
            password.length > 72) {
            res.status(400).json({
                message: "Enter a valid name and email. Password must be 8–72 characters.",
            });
            return;
        }
        const normalizedEmail = email.trim().toLowerCase();
        const existingUser = await user_1.default.findOne({
            email: normalizedEmail,
        });
        if (existingUser) {
            res.status(409).json({
                message: "An account with this email already exists.",
            });
            return;
        }
        const hashedPassword = await bcryptjs_1.default.hash(password, 12);
        const user = await user_1.default.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
        });
        res.status(201).json({
            message: "Registration successful! You can now log in.",
            user: {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
            },
        });
    }
    catch (error) {
        if (error.code === 11000) {
            res.status(409).json({
                message: "An account with this email already exists.",
            });
            return;
        }
        console.error("Registration error:", error);
        res.status(500).json({ message: "Registration failed." });
    }
});
// Login
app.post("/api/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body ?? {};
        if (typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password) {
            res.status(400).json({
                message: "Email and password are required.",
            });
            return;
        }
        const user = await user_1.default.findOne({
            email: email.trim().toLowerCase(),
        }).select("+password");
        if (!user || !(await bcryptjs_1.default.compare(password, user.password))) {
            res.status(401).json({
                message: "Invalid email or password.",
            });
            return;
        }
        const token = jsonwebtoken_1.default.sign({ userId: user._id.toString() }, JWT_SECRET, { expiresIn: "1h" });
        res.json({
            message: "Login successful.",
            token,
            user: {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
            },
        });
    }
    catch (error) {
        console.error("Login error:", error);
        res.status(500).json({ message: "Login failed." });
    }
});
// Get questions without revealing correct answers
app.get("/api/questions", (_req, res) => {
    const safeQuestions = questions_1.questions.map(({ correctAnswer, ...question }) => question);
    res.json(safeQuestions);
});
// Submit quiz answers
app.post("/api/submit", authenticateToken, async (req, res) => {
    try {
        const answers = req.body?.answers;
        if (!answers ||
            typeof answers !== "object" ||
            answers === null ||
            Array.isArray(answers)) {
            res.status(400).json({
                message: "Please provide valid answers.",
            });
            return;
        }
        const questionMap = new Map(questions_1.questions.map((question) => [String(question.id), question]));
        for (const [questionId, answer] of Object.entries(answers)) {
            const question = questionMap.get(questionId);
            if (!question ||
                typeof answer !== "number" ||
                !Number.isInteger(answer) ||
                answer < 0 ||
                answer >= question.options.length) {
                res.status(400).json({
                    message: "One or more answers are invalid.",
                });
                return;
            }
        }
        let score = 0;
        for (const question of questions_1.questions) {
            if (answers[String(question.id)] === question.correctAnswer) {
                score++;
            }
        }
        const total = questions_1.questions.length;
        const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
        const savedResult = await QuizResult_1.default.create({
            userId: req.userId,
            score,
            total,
            percentage,
            answers,
        });
        res.status(201).json({
            message: `You scored ${score} out of ${total}!`,
            resultId: savedResult._id.toString(),
            score,
            total,
            percentage,
        });
    }
    catch (error) {
        console.error("Error saving quiz result:", error);
        res.status(500).json({
            message: "Could not save quiz result.",
        });
    }
});
// Get results for the logged-in user
app.get("/api/results", authenticateToken, async (req, res) => {
    try {
        const results = await QuizResult_1.default.find({
            userId: req.userId,
        })
            .select("score total percentage createdAt")
            .sort({ createdAt: -1 })
            .limit(20);
        res.json(results);
    }
    catch (error) {
        console.error("Error fetching results:", error);
        res.status(500).json({
            message: "Could not fetch quiz results.",
        });
    }
});
// Leaderboard
app.get("/api/leaderboard", async (_req, res) => {
    try {
        const leaderboard = await QuizResult_1.default.aggregate([
            {
                $group: {
                    _id: "$userId",
                    bestScore: { $max: "$score" },
                    total: { $max: "$total" },
                    bestPercentage: { $max: "$percentage" },
                },
            },
            { $sort: { bestScore: -1, bestPercentage: -1 } },
            { $limit: 10 },
            {
                $lookup: {
                    from: "users",
                    localField: "_id",
                    foreignField: "_id",
                    as: "student",
                },
            },
            { $unwind: "$student" },
            {
                $project: {
                    _id: 0,
                    name: "$student.name",
                    score: "$bestScore",
                    total: 1,
                    percentage: "$bestPercentage",
                },
            },
        ]);
        res.json(leaderboard);
    }
    catch (error) {
        console.error("Error fetching leaderboard:", error);
        res.status(500).json({
            message: "Could not fetch leaderboard.",
        });
    }
});
// Connect to MongoDB and start the server
async function startServer() {
    try {
        const mongoUri = process.env.MONGO_URI;
        if (!mongoUri) {
            throw new Error("MONGO_URI is missing from the environment variables.");
        }
        await mongoose_1.default.connect(mongoUri);
        console.log("Connected to MongoDB successfully!");
        app.listen(PORT, "0.0.0.0", () => {
            console.log(`Backend server running on port ${PORT}`);
        });
    }
    catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
}
void startServer();
