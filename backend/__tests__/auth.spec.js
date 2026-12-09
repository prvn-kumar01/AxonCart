const crypto = require('crypto');
const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');

const authRouter = require('../routes/auth');

jest.mock('bcryptjs');
jest.mock('jsonwebtoken');
jest.mock('../models/user');

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user');

const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

describe('Auth API', () => {
  let app;

  beforeAll(() => {
    process.env.JWT_SECRET = 'testsecret';
    bcrypt.genSalt.mockResolvedValue('salt');
    bcrypt.hash.mockImplementation(pw => Promise.resolve(`hashed-${pw}`));
    bcrypt.compare.mockImplementation((pw, hash) => Promise.resolve(hash === `hashed-${pw}`));
    jwt.sign.mockImplementation((payload, secret, opts, cb) => cb(null, 'jwt-token'));
    jwt.verify.mockImplementation(() => ({ user: { id: 'u1', role: 'customer' } }));

    User.findOne = jest.fn();
    User.findById = jest.fn();
    User.prototype.save = jest.fn().mockResolvedValue();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    bcrypt.genSalt.mockResolvedValue('salt');
    bcrypt.hash.mockImplementation(pw => Promise.resolve(`hashed-${pw}`));
    bcrypt.compare.mockImplementation((pw, hash) => Promise.resolve(hash === `hashed-${pw}`));
    jwt.sign.mockImplementation((payload, secret, opts, cb) => cb(null, 'jwt-token'));
    jwt.verify.mockImplementation(() => ({ user: { id: 'u1', role: 'customer' } }));

    app = express();
    app.use(bodyParser.json());
    app.use('/api/auth', authRouter);
  });

  describe('POST /api/auth/register', () => {
    it('200 → new user and sets HttpOnly cookie', async () => {
      User.findOne.mockResolvedValue(null);
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Alice', email: 'Alice@Example.com', password: 'secret123' });
      expect(res.status).toBe(200);
      expect(res.body.token).toBe('jwt-token');
      expect(res.body.user).toMatchObject({ name: 'Alice', email: 'alice@example.com', role: 'customer' });
      expect(res.headers['set-cookie']?.join(';')).toContain('nexus_auth_token=jwt-token');
      expect(res.headers['set-cookie']?.join(';')).toContain('HttpOnly');
      expect(User.findOne).toHaveBeenCalledWith({ email: 'alice@example.com' });
      expect(bcrypt.hash).toHaveBeenCalledWith('secret123', 'salt');
      expect(User.prototype.save).toHaveBeenCalled();
    });

    it('400 → validation errors', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'bad', password: '123' });
      expect(res.status).toBe(400);
      expect(res.body.errors).toBeInstanceOf(Array);
    });

    it('400 → user exists', async () => {
      User.findOne.mockResolvedValue({ id: 'x', email: 'a@b.com' });
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Bob', email: 'a@b.com', password: 'abcdef' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ msg: 'User already exists' });
    });
  });

  describe('POST /api/auth/login', () => {
    it('200 → valid creds and sets HttpOnly cookie', async () => {
      User.findOne.mockResolvedValue({ id: 'uid', name: 'Tester', email: 'u@e.com', password: 'hashed-pass', role: 'customer' });
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'u@e.com', password: 'pass' });
      expect(res.status).toBe(200);
      expect(res.body.token).toBe('jwt-token');
      expect(res.body.user).toEqual({ id: 'uid', name: 'Tester', email: 'u@e.com', role: 'customer' });
      expect(res.headers['set-cookie']?.join(';')).toContain('nexus_auth_token=jwt-token');
      expect(res.headers['set-cookie']?.join(';')).toContain('HttpOnly');
    });

    it('400 → validation errors', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'not-an-email' });
      expect(res.status).toBe(400);
      expect(res.body.errors).toBeInstanceOf(Array);
    });

    it('400 → no user', async () => {
      User.findOne.mockResolvedValue(null);
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'x@y.com', password: 'doesntmatter' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ msg: 'Invalid credentials' });
    });

    it('400 → wrong password', async () => {
      User.findOne.mockResolvedValue({ id: 'uid', password: 'hashed-wrong' });
      bcrypt.compare.mockResolvedValue(false);
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'u@e.com', password: 'pass' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ msg: 'Invalid credentials' });
    });
  });

  describe('GET /api/auth/me', () => {
    it('401 → requires token', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('200 → returns user profile with valid Bearer token', async () => {
      User.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({ _id: 'u1', name: 'Alice', email: 'alice@example.com', role: 'customer' }),
      });

      const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer valid-token');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ _id: 'u1', name: 'Alice', email: 'alice@example.com', role: 'customer' });
    });

    it('200 → returns user profile with HttpOnly session cookie', async () => {
      User.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({ _id: 'u1', name: 'Alice', email: 'alice@example.com', role: 'customer' }),
      });

      const res = await request(app).get('/api/auth/me').set('Cookie', ['nexus_auth_token=valid-cookie-token']);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ _id: 'u1', name: 'Alice', email: 'alice@example.com', role: 'customer' });
    });

    it('200 → clears auth cookie on POST /api/auth/logout', async () => {
      const res = await request(app).post('/api/auth/logout');
      expect(res.status).toBe(200);
      expect(res.headers['set-cookie']?.join(';')).toContain('nexus_auth_token=;');
    });
  });

  describe('POST /api/auth/forgot-password & /verify-email', () => {
    it('200 → issues reset token when email exists (non-prod) without leaking missing accounts', async () => {
      const mockUser = { id: 'u1', save: User.prototype.save };
      User.findOne.mockResolvedValue(mockUser);

      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'found@e.com' });
      expect(res.status).toBe(200);
      expect(res.body.msg).toMatch(/If an account matches/i);
      expect(mockUser.resetPasswordTokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(mockUser.save).toHaveBeenCalled();
    });

    it('200 → returns identical generic response when email is not found (prevents enumeration)', async () => {
      User.findOne.mockResolvedValue(null);
      const res = await request(app)
        .post('/api/auth/verify-email')
        .send({ email: 'no@one.com' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        msg: 'If an account matches that email, a verification code has been issued.',
      });
    });

    it('400 → validation error', async () => {
      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'bad' });
      expect(res.status).toBe(400);
      expect(res.body.errors).toBeInstanceOf(Array);
    });
  });

  describe('POST /api/auth/reset-password', () => {
    it('200 → resets password when valid non-expired token is supplied', async () => {
      const mockUser = {
        id: 'u1',
        resetPasswordTokenHash: hashToken('123456'),
        resetPasswordExpiresAt: new Date(Date.now() + 60_000),
        save: User.prototype.save,
      };
      User.findOne.mockResolvedValue(mockUser);

      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ email: 'e@x.com', token: '123456', password: 'newpass123' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ msg: 'Password successfully reset' });
      expect(bcrypt.hash).toHaveBeenCalledWith('newpass123', 'salt');
      expect(mockUser.resetPasswordTokenHash).toBeNull();
      expect(mockUser.resetPasswordExpiresAt).toBeNull();
      expect(User.prototype.save).toHaveBeenCalled();
    });

    it('400 → rejects reset attempt without token', async () => {
      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ email: 'e@x.com', password: 'newpass123' });
      expect(res.status).toBe(400);
      expect(res.body.errors).toBeInstanceOf(Array);
    });

    it('400 → rejects invalid or expired token', async () => {
      User.findOne.mockResolvedValue({
        id: 'u1',
        resetPasswordTokenHash: hashToken('999999'),
        resetPasswordExpiresAt: new Date(Date.now() + 60_000),
      });

      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ email: 'e@x.com', token: '000000', password: 'newpass123' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ msg: 'Invalid or expired reset code' });
    });
  });
});
