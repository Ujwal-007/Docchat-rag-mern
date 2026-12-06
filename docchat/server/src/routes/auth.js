import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(50),
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: process.env.COOKIE_SAMESITE || 'lax',
  secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
  path: '/api/auth',
  maxAge: 7 * 24 * 3600 * 1000,
});

function makeTokens(user) {
  const accessToken = jwt.sign({ id: user.id, name: user.name }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: '15m',
  });
  const refreshToken = jwt.sign(
    { id: user.id, jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
  return { accessToken, refreshToken };
}

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

async function startSession(user, res, status = 200) {
  const { accessToken, refreshToken } = makeTokens(user);
  user.refreshHashes = [...user.refreshHashes, sha(refreshToken)].slice(-5);
  await user.save();
  res.cookie('refreshToken', refreshToken, cookieOpts());
  res.status(status).json({ accessToken, user: publicUser(user) });
}

router.post(
  '/register',
  asyncH(async (req, res) => {
    const { name, email, password } = registerSchema.parse(req.body);
    if (await User.findOne({ email: email.toLowerCase() })) {
      throw new HttpError(409, 'Email already registered');
    }
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
    await startSession(user, res, 201);
  })
);

router.post(
  '/login',
  asyncH(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new HttpError(401, 'Invalid email or password');
    }
    await startSession(user, res);
  })
);

// Refresh-token rotation: each refresh token works once. If an old one is
// replayed, we treat it as theft and revoke every session for that user.
router.post(
  '/refresh',
  asyncH(async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (!token) throw new HttpError(401, 'No refresh token');
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    } catch {
      throw new HttpError(401, 'Invalid refresh token');
    }
    const user = await User.findById(payload.id);
    if (!user) throw new HttpError(401, 'Invalid refresh token');
    const h = sha(token);
    if (!user.refreshHashes.includes(h)) {
      user.refreshHashes = [];
      await user.save();
      throw new HttpError(401, 'Refresh token reuse detected');
    }
    user.refreshHashes = user.refreshHashes.filter((x) => x !== h);
    await startSession(user, res);
  })
);

router.post(
  '/logout',
  asyncH(async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (token) {
      try {
        const { id } = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
        const user = await User.findById(id);
        if (user) {
          user.refreshHashes = user.refreshHashes.filter((x) => x !== sha(token));
          await user.save();
        }
      } catch {
        /* token already invalid, nothing to revoke */
      }
    }
    res.clearCookie('refreshToken', { ...cookieOpts(), maxAge: undefined });
    res.status(204).end();
  })
);

router.get(
  '/me',
  requireAuth,
  asyncH(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) throw new HttpError(404, 'User not found');
    res.json({ user: publicUser(user) });
  })
);

export default router;
