import request from 'supertest';
import app from '../src/app.js';

describe('API basics (no database needed)', () => {
  test('health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });

  test('documents and chats require authentication', async () => {
    expect((await request(app).get('/api/documents')).status).toBe(401);
    expect((await request(app).get('/api/chats')).status).toBe(401);
  });

  test('register rejects short passwords', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Test', email: 'a@b.com', password: '123' });
    expect(res.status).toBe(400);
  });

  test('unknown route returns 404', async () => {
    expect((await request(app).get('/api/nope')).status).toBe(404);
  });
});
