require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bodyParser = require('body-parser');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

const PORT = process.env.PORT || 5001;
const JWT_SECRET = process.env.JWT_SECRET || 'ronygram_secret_key_2024';

if (!process.env.JWT_SECRET) {
    console.warn('[WARN] JWT_SECRET is not set. Using an insecure default. Set the JWT_SECRET environment variable before deploying to production.');
}

// --- Monotonic ID counter (avoids same-millisecond collisions) ---
let _idCounter = 0;
const nextId = () => `${Date.now()}-${++_idCounter}`;

// --- In-Memory Stores ---
const users = new Map(); // id -> user object
const messages = []; // { id, senderId, receiverId, content, image, timestamp }
const posts = []; // { id, userId, image, caption, likes: [userId], comments: [], timestamp }

// --- Uploads Directory ---
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

// --- Middleware ---
app.use(cors());
app.use(bodyParser.json());
app.use('/uploads', express.static(uploadsDir));

// --- Rate Limiters ---
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' }
});

const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' }
});

// --- Multer Config (image uploads, max 5 MB) ---
const storage = multer.diskStorage({
    destination: uploadsDir,
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, `avatar-${nextId()}${ext}`);
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
            return cb(new Error('Only image files are allowed'));
        }
        cb(null, true);
    }
});

// --- Auth Middleware ---
const authMiddleware = require('./middleware/auth');

// --- Helpers ---
const publicUser = (u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    bio: u.bio || '',
    avatar: u.avatar || null
});

// Version of a user that is safe to show to other people (no email)
const otherUser = (u) => ({
    id: u.id,
    username: u.username,
    bio: u.bio || '',
    avatar: u.avatar || null
});

// Turn a stored post into what the frontend receives.
// Author name/avatar are looked up each time, so a new profile photo shows on old posts.
const serializePost = (p, viewerId) => {
    const author = users.get(p.userId);
    return {
        id: p.id,
        userId: p.userId,
        username: author ? author.username : 'deleted user',
        avatar: author ? author.avatar || null : null,
        image: p.image,
        caption: p.caption,
        likeCount: p.likes.length,
        liked: p.likes.includes(viewerId),
        comments: p.comments.map(c => {
            const cu = users.get(c.userId);
            return {
                id: c.id,
                userId: c.userId,
                username: cu ? cu.username : 'deleted user',
                avatar: cu ? cu.avatar || null : null,
                text: c.text,
                timestamp: c.timestamp
            };
        }),
        timestamp: p.timestamp
    };
};

// ============================================================
// AUTH ROUTES
// ============================================================

// POST /api/auth/register
app.post('/api/auth/register', authLimiter, async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    for (const u of users.values()) {
        if (u.username === username) return res.status(400).json({ error: 'Username already taken' });
        if (u.email === email) return res.status(400).json({ error: 'Email already registered' });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const id = nextId();
    const user = { id, username, email, password: hashedPassword, bio: '', avatar: null };
    users.set(id, user);
    const token = jwt.sign({ id, username }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user: publicUser(user) });
});

// POST /api/auth/login
app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { username, password } = req.body;
    const user = Array.from(users.values()).find(u => u.username === username);
    if (!user) return res.status(400).json({ error: 'Invalid credentials' });
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: publicUser(user) });
});

// GET /api/auth/me
app.get('/api/auth/me', apiLimiter, authMiddleware, (req, res) => {
    const user = users.get(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(publicUser(user));
});

// ============================================================
// USER / PROFILE ROUTES
// ============================================================

// GET /api/users  — list all users except self (for chat)
app.get('/api/users', apiLimiter, authMiddleware, (req, res) => {
    const list = Array.from(users.values())
        .filter(u => u.id !== req.user.id)
        .map(publicUser);
    res.json(list);
});

// PUT /api/users/profile  — update bio / username / email
app.put('/api/users/profile', apiLimiter, authMiddleware, (req, res) => {
    const { username, bio, email } = req.body;
    const user = users.get(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (username && username !== user.username) {
        for (const u of users.values()) {
            if (u.username === username && u.id !== user.id) {
                return res.status(400).json({ error: 'Username already taken' });
            }
        }
        user.username = username;
    }
    if (bio !== undefined) user.bio = bio;
    if (email !== undefined) user.email = email;
    users.set(user.id, user);
    res.json(publicUser(user));
});

// POST /api/users/avatar  — upload profile picture
app.post('/api/users/avatar', apiLimiter, authMiddleware, upload.single('avatar'), (req, res) => {
    const user = users.get(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    user.avatar = `/uploads/${req.file.filename}`;
    users.set(user.id, user);
    res.json(publicUser(user));
});

// GET /api/users/:id  — another user's public profile
app.get('/api/users/:id', apiLimiter, authMiddleware, (req, res) => {
    const u = users.get(req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    const postCount = posts.filter(p => p.userId === u.id).length;
    res.json({ ...otherUser(u), postCount });
});

// GET /api/users/:id/posts  — all posts by one user, newest first
app.get('/api/users/:id/posts', apiLimiter, authMiddleware, (req, res) => {
    const list = posts
        .filter(p => p.userId === req.params.id)
        .sort((a, b) => b.timestamp - a.timestamp)
        .map(p => serializePost(p, req.user.id));
    res.json(list);
});

// ============================================================
// POST ROUTES (feed, likes, comments)
// ============================================================

// GET /api/posts  — the feed: everyone's posts, newest first
app.get('/api/posts', apiLimiter, authMiddleware, (req, res) => {
    const list = [...posts]
        .sort((a, b) => b.timestamp - a.timestamp)
        .map(p => serializePost(p, req.user.id));
    res.json(list);
});

// POST /api/posts  — create a post (image + optional caption)
app.post('/api/posts', apiLimiter, authMiddleware, upload.single('image'), (req, res) => {
    if (!users.get(req.user.id)) return res.status(404).json({ error: 'User not found' });
    if (!req.file) return res.status(400).json({ error: 'An image is required' });
    const caption = typeof req.body.caption === 'string' ? req.body.caption.slice(0, 500) : '';
    const post = {
        id: nextId(),
        userId: req.user.id,
        image: `/uploads/${req.file.filename}`,
        caption,
        likes: [],
        comments: [],
        timestamp: Date.now()
    };
    posts.push(post);
    res.status(201).json(serializePost(post, req.user.id));
});

// DELETE /api/posts/:id  — delete your own post
app.delete('/api/posts/:id', apiLimiter, authMiddleware, (req, res) => {
    const idx = posts.findIndex(p => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Post not found' });
    if (posts[idx].userId !== req.user.id) return res.status(403).json({ error: 'Not your post' });
    posts.splice(idx, 1);
    res.json({ ok: true });
});

// POST /api/posts/:id/like  — like / unlike (toggle)
app.post('/api/posts/:id/like', apiLimiter, authMiddleware, (req, res) => {
    const post = posts.find(p => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const i = post.likes.indexOf(req.user.id);
    if (i === -1) post.likes.push(req.user.id);
    else post.likes.splice(i, 1);
    res.json(serializePost(post, req.user.id));
});

// POST /api/posts/:id/comments  — add a comment
app.post('/api/posts/:id/comments', apiLimiter, authMiddleware, (req, res) => {
    const post = posts.find(p => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const text = typeof req.body.text === 'string' ? req.body.text.trim().slice(0, 500) : '';
    if (!text) return res.status(400).json({ error: 'Comment cannot be empty' });
    post.comments.push({
        id: nextId(),
        userId: req.user.id,
        text,
        timestamp: Date.now()
    });
    res.status(201).json(serializePost(post, req.user.id));
});

// ============================================================
// CHAT ROUTES
// ============================================================

// GET /api/chat/:userId  — message history between me and userId
app.get('/api/chat/:userId', apiLimiter, authMiddleware, (req, res) => {
    const myId = req.user.id;
    const otherId = req.params.userId;
    const conversation = messages
        .filter(m =>
            (m.senderId === myId && m.receiverId === otherId) ||
            (m.senderId === otherId && m.receiverId === myId)
        )
        .sort((a, b) => a.timestamp - b.timestamp);
    res.json(conversation);
});

// POST /api/chat/upload  — upload an image to send in chat
app.post('/api/chat/upload', apiLimiter, authMiddleware, upload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    res.json({ image: `/uploads/${req.file.filename}` });
});

// ============================================================
// HEALTH CHECK
// ============================================================
app.get('/api/health', (req, res) => {
    res.json({ message: 'API is running!', users: users.size, posts: posts.length });
});

// ============================================================
// SOCKET.IO — Real-Time Chat
// ============================================================
const connectedUsers = new Map(); // userId -> socketId

io.on('connection', (socket) => {
    socket.on('register', (userId) => {
        connectedUsers.set(userId, socket.id);
        socket.userId = userId;
    });

    socket.on('send_message', (data) => {
        const { senderId, receiverId, content, image } = data;
        const safeImage = typeof image === 'string' && image.startsWith('/uploads/') ? image : null;
        if (!senderId || !receiverId || (!content && !safeImage)) return;
        const message = {
            id: nextId(),
            senderId,
            receiverId,
            content: content || '',
            image: safeImage,
            timestamp: Date.now()
        };
        messages.push(message);

        const receiverSocket = connectedUsers.get(receiverId);
        if (receiverSocket) {
            io.to(receiverSocket).emit('receive_message', message);
        }
        socket.emit('receive_message', message);
    });

    socket.on('disconnect', () => {
        if (socket.userId) {
            connectedUsers.delete(socket.userId);
        }
    });
});

// ============================================================
// START
// ============================================================
server.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
