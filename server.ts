import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import crypto from 'crypto';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { createServer as createHttpServer } from 'http';
import { Server } from 'socket.io';
import { connect, migrate, query, one, lit, inList } from './qubrix';

dotenv.config();

// shortcut: without JWT_SECRET in .env a random one is made per start, so everyone is logged out on restart; set it to keep logins.
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

const parseList = (v: any) => { try { return Array.isArray(v) ? v : JSON.parse(v || '[]'); } catch { return []; } };
const toProfile = (row: any) => {
  if (!row) return null;
  const { password_hash, ...p } = row;
  return { ...p, subjects: parseList(p.subjects), time_slots: parseList(p.time_slots), score: p.score ?? 0 };
};
const getProfile = async (id: string) => toProfile(await one(`SELECT * FROM profiles WHERE id = ${lit(id)}`));
const nameMap = async (ids: string[]) => {
  if (ids.length === 0) return {} as Record<string, string>;
  const rows = await query(`SELECT id, name FROM profiles WHERE id IN ${inList(ids)}`);
  return Object.fromEntries(rows.map(p => [p.id, p.name])) as Record<string, string>;
};

async function startServer() {
  console.log('Starting server...');
  try {
    await connect();
    await migrate();
    console.log('Connected to QubrixDB');

    const app = express();
    const httpServer = createHttpServer(app);
    const io = new Server(httpServer, {
      cors: {
        origin: "*",
        methods: ["GET", "POST"]
      }
    });
    const PORT = 3000;

    app.use(express.json());
    app.use(cors());
    app.use(cookieParser());

    // --- Socket.io Logic ---
    io.on('connection', (socket) => {
      console.log('User connected:', socket.id);

      socket.on('join_session', (sessionId) => {
        socket.join(sessionId);
        console.log(`User ${socket.id} joined session: ${sessionId}`);
      });

      socket.on('send_message', async (data) => {
        const { sessionId, userId, content, userName } = data;
        const created_at = new Date().toISOString();

        // Broadcast to room
        io.to(sessionId).emit('receive_message', { userId, userName, content, created_at });

        // Persist to QubrixDB
        try {
          await query(`INSERT INTO messages (id, session_id, user_id, content, created_at) VALUES (${lit(uuidv4())}, ${lit(sessionId)}, ${lit(userId)}, ${lit(content)}, ${lit(created_at)})`);
        } catch (err) {
          console.error('Error persisting message:', err);
        }
      });

      socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
      });
    });

    // Health check
    app.get('/api/health', (req, res) => {
      res.json({ status: 'ok', timestamp: new Date() });
    });

    // --- Auth Middleware ---
    const authenticateToken = async (req: any, res: any, next: any) => {
      const authHeader = req.headers['authorization'];
      const token = req.cookies.token || (authHeader && authHeader.split(' ')[1]);

      if (!token) return res.status(401).json({ message: 'Unauthorized' });

      try {
        const payload: any = jwt.verify(token, JWT_SECRET);
        req.user = { id: payload.sub, email: payload.email, user_metadata: { name: payload.name } };
        next();
      } catch (err) {
        return res.status(403).json({ message: 'Forbidden' });
      }
    };

    // --- API Routes ---

    // Auth
    app.post('/api/register', async (req, res) => {
      try {
        const { name, email, password } = req.body;
        if (typeof email !== 'string' || !email.includes('@')) return res.status(400).json({ message: 'A valid email is required' });
        if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });
        const normEmail = email.trim().toLowerCase();

        if (await one(`SELECT id FROM profiles WHERE email = ${lit(normEmail)}`)) {
          return res.status(400).json({ message: 'User already registered' });
        }

        const hash = await bcrypt.hash(password, 10);
        await query(`INSERT INTO profiles (id, name, email, password_hash, subjects, time_slots, score) VALUES (${lit(uuidv4())}, ${lit(name || 'Student')}, ${lit(normEmail)}, ${lit(hash)}, '[]', '[]', 0)`);

        res.status(201).json({ message: 'User registered successfully' });
      } catch (err) {
        console.error('Register error:', err);
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    app.post('/api/login', async (req, res) => {
      try {
        const { email, password } = req.body;
        const user = typeof email === 'string'
          ? await one(`SELECT * FROM profiles WHERE email = ${lit(email.trim().toLowerCase())}`)
          : null;
        if (user && !user.password_hash) {
          return res.status(401).json({ message: 'This account uses Google sign-in' });
        }
        if (!user || typeof password !== 'string' || !(await bcrypt.compare(password, user.password_hash))) {
          return res.status(401).json({ message: 'Invalid login credentials' });
        }
        signIn(res, user);
      } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    const signIn = (res: express.Response, user: any) => {
      const token = jwt.sign({ sub: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
      res.cookie('token', token, { httpOnly: true, secure: true, sameSite: 'none' });
      res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
    };

    // Google sign-in: the browser gets an ID token from Google Identity Services; we check it with Google
    const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
    app.get('/api/config', (_req, res) => res.json({ googleClientId: GOOGLE_CLIENT_ID || null }));

    app.post('/api/auth/google', async (req, res) => {
      try {
        if (!GOOGLE_CLIENT_ID) return res.status(503).json({ message: 'Google sign-in is not set up' });
        const { credential } = req.body;
        if (typeof credential !== 'string' || !credential) return res.status(400).json({ message: 'Missing Google credential' });
        // shortcut: Google's tokeninfo endpoint costs one request per sign-in; switch to google-auth-library at high volume
        const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
        const info: any = r.ok ? await r.json() : null;
        const valid = info
          && info.aud === GOOGLE_CLIENT_ID
          && ['accounts.google.com', 'https://accounts.google.com'].includes(info.iss)
          && (info.email_verified === 'true' || info.email_verified === true)
          && Number(info.exp) * 1000 > Date.now()
          && typeof info.email === 'string';
        if (!valid) return res.status(401).json({ message: 'Google sign-in failed' });

        const email = info.email.trim().toLowerCase();
        let user = await one(`SELECT * FROM profiles WHERE email = ${lit(email)}`);
        if (!user) {
          const id = uuidv4();
          await query(`INSERT INTO profiles (id, name, email, password_hash, subjects, time_slots, score) VALUES (${lit(id)}, ${lit(info.name || email.split('@')[0])}, ${lit(email)}, '', '[]', '[]', 0)`);
          user = await one(`SELECT * FROM profiles WHERE id = ${lit(id)}`);
        }
        signIn(res, user);
      } catch (error) {
        console.error('Google sign-in error:', error);
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    app.post('/api/logout', async (req, res) => {
      res.clearCookie('token');
      res.json({ message: 'Logged out' });
    });

    // Profile
    app.get('/api/profile', authenticateToken, async (req: any, res) => {
      try {
        const data = await getProfile(req.user.id);
        if (!data) return res.status(404).json({ message: 'User not found' });
        res.json(data);
      } catch (err) {
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    app.post('/api/profile', authenticateToken, async (req: any, res) => {
      try {
        const subjects = Array.isArray(req.body.subjects) ? req.body.subjects : [];
        const time_slots = Array.isArray(req.body.time_slots) ? req.body.time_slots : [];
        const score = (subjects.length * 10) + (time_slots.length * 15);

        await query(`UPDATE profiles SET subjects = ${lit(subjects)}, time_slots = ${lit(time_slots)}, score = ${lit(score)}, updated_at = ${lit(new Date())} WHERE id = ${lit(req.user.id)}`);
        res.json({ message: 'Profile updated', profile: await getProfile(req.user.id) });
      } catch (err: any) {
        res.status(400).json({ message: err.message });
      }
    });

    // Matching Logic
    app.get('/api/matches', authenticateToken, async (req: any, res) => {
      try {
        const currentUser = await getProfile(req.user.id);
        if (!currentUser) return res.status(404).json({ message: 'User not found' });

        const allUsers = (await query(`SELECT * FROM profiles WHERE id <> ${lit(req.user.id)}`)).map(toProfile);
        console.log(`Found ${allUsers.length} other users for matching`);

        const matches = allUsers
          .map((otherUser: any) => {
            const commonSubjects = currentUser.subjects.filter((s: string) => otherUser.subjects.includes(s));
            const commonSlots = currentUser.time_slots.filter((a: string) => otherUser.time_slots.includes(a));

            if (commonSubjects.length > 0 && commonSlots.length > 0) {
              const match_score = (commonSubjects.length * 10) + (commonSlots.length * 15);
              return {
                id: otherUser.id,
                name: otherUser.name,
                commonSubjects,
                commonSlots,
                score: match_score
              };
            }
            return null;
          })
          .filter(m => m !== null)
          .sort((a: any, b: any) => b.score - a.score);

        res.json(matches);
      } catch (err) {
        console.error('Matches route error:', err);
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    // Sessions
    app.post('/api/session/create', authenticateToken, async (req: any, res) => {
      const { partnerId, subject, timeSlot } = req.body;

      try {
        const matchId = uuidv4();
        await query(`INSERT INTO matches (id, user1_id, user2_id, common_subject, common_time, status) VALUES (${lit(matchId)}, ${lit(req.user.id)}, ${lit(partnerId)}, ${lit(subject)}, ${lit(timeSlot)}, 'accepted')`);

        const sessionId = uuidv4();
        const newSession = {
          id: sessionId,
          match_id: matchId,
          subject,
          time_slot: timeSlot,
          meeting_link: `https://meet.jit.si/${sessionId}`,
          status: 'active',
          created_at: new Date().toISOString()
        };

        await query(`INSERT INTO sessions (id, match_id, subject, time_slot, meeting_link, status, created_at) VALUES (${[newSession.id, newSession.match_id, subject, timeSlot, newSession.meeting_link, newSession.status, newSession.created_at].map(lit).join(', ')})`);

        // Add participants
        await query(`INSERT INTO session_participants (id, session_id, user_id) VALUES (${lit(uuidv4())}, ${lit(sessionId)}, ${lit(req.user.id)}), (${lit(uuidv4())}, ${lit(sessionId)}, ${lit(partnerId)})`);

        res.status(201).json(newSession);
      } catch (err: any) {
        console.error('Session create error:', err);
        res.status(400).json({ message: err.message });
      }
    });

    app.get('/api/sessions', authenticateToken, async (req: any, res) => {
      try {
        // Find sessions via participants
        const participantRecords = await query(`SELECT session_id FROM session_participants WHERE user_id = ${lit(req.user.id)}`);
        const sessionIds = participantRecords.map(r => r.session_id);
        console.log(`Found ${sessionIds.length} sessions for user ${req.user.id}`);
        if (sessionIds.length === 0) return res.json([]);

        const sessions = await query(`SELECT * FROM sessions WHERE id IN ${inList(sessionIds)}`);
        const allParticipants = await query(`SELECT session_id, user_id FROM session_participants WHERE session_id IN ${inList(sessionIds)}`);
        const profileMap = await nameMap([...new Set(allParticipants.map(p => p.user_id))]);

        // Map back to frontend expected format
        const formattedSessions = sessions.map(s => {
          const participants = allParticipants
            .filter(p => p.session_id === s.id && p.user_id !== req.user.id)
            .map(p => profileMap[p.user_id] || 'Partner');

          return {
            ...s,
            timeSlot: s.time_slot,
            meetingLink: s.meeting_link,
            createdAt: s.created_at,
            participants: participants.length > 0 ? participants : ['Study Partner']
          };
        });

        res.json(formattedSessions);
      } catch (err) {
        console.error('Sessions fetch error:', err);
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    app.delete('/api/session/:id', authenticateToken, async (req: any, res) => {
      const { id } = req.params;
      try {
        // Check if user is participant
        const participant = await one(`SELECT id FROM session_participants WHERE session_id = ${lit(id)} AND user_id = ${lit(req.user.id)}`);
        if (!participant) {
          return res.status(403).json({ message: 'Not authorized to delete this session' });
        }

        // No cascades in QubrixDB, so delete dependents by hand
        await query(`DELETE FROM messages WHERE session_id = ${lit(id)}`);
        await query(`DELETE FROM session_participants WHERE session_id = ${lit(id)}`);
        await query(`DELETE FROM sessions WHERE id = ${lit(id)}`);

        res.json({ message: 'Session deleted' });
      } catch (err) {
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    // Chat History
    app.get('/api/chat/:sessionId', authenticateToken, async (req: any, res) => {
      const { sessionId } = req.params;
      try {
        const messages = await query(`SELECT * FROM messages WHERE session_id = ${lit(sessionId)} ORDER BY created_at ASC`);
        const profileMap = await nameMap([...new Set(messages.map(m => m.user_id))]);

        res.json(messages.map(m => ({
          userId: m.user_id,
          userName: profileMap[m.user_id] || 'Unknown',
          content: m.content,
          created_at: m.created_at
        })));
      } catch (err) {
        res.status(500).json({ message: 'Internal server error' });
      }
    });

    // Vite middleware for development
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }

    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    throw err;
  }
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
