import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import defaultApp, { app } from '../app.js';
import indexApp from '../index.js';
import vercelApiApp from '../api/index.js';
import {
  isPublicIpAddress,
  validateDataImagePayload,
  verifyImageUrlOnServer,
} from '../utils/ssrfImageValidator.js';
import {
  getServerLocalDateString,
  isValidCalendarDate,
  validateFutureEventDateOnServer,
} from '../utils/validation.js';
import { getServerAuth } from '../config/auth.js';

async function withTestServer(fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('Vercel entrypoints export callable Express application function and respond on GET /', async () => {
  assert.equal(typeof defaultApp, 'function');
  assert.equal(typeof indexApp, 'function');
  assert.equal(typeof vercelApiApp, 'function');

  await withTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; message: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.message, 'Uddomi API is running');
  });
});

test('CORS allows deployed Vercel frontend origins and rejects untrusted origins', async () => {
  await withTestServer(async (baseUrl) => {
    for (const allowedOrigin of [
      'https://uddomi-client-ehfv.vercel.app',
      'https://uddomi-client.vercel.app',
      'https://uddomi--client-.vercel.app',
      'http://localhost:3000',
    ]) {
      const res = await fetch(`${baseUrl}/api/events`, {
        headers: { Origin: allowedOrigin },
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), allowedOrigin);
      assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
    }

    const blockedRes = await fetch(`${baseUrl}/api/events`, {
      headers: { Origin: 'https://evil-attacker.example.com' },
    });
    assert.equal(blockedRes.status, 403);
  });
});

test('SSRF validator blocks private, loopback, link-local IPs, credentials, and SVG/HTML payloads', async () => {
  assert.equal(isPublicIpAddress('127.0.0.1'), false);
  assert.equal(isPublicIpAddress('10.0.0.1'), false);
  assert.equal(isPublicIpAddress('172.16.0.1'), false);
  assert.equal(isPublicIpAddress('192.168.1.10'), false);
  assert.equal(isPublicIpAddress('169.254.169.254'), false);
  assert.equal(isPublicIpAddress('::1'), false);
  assert.equal(isPublicIpAddress('::ffff:127.0.0.1'), false);
  assert.equal(isPublicIpAddress('93.184.216.34'), true);

  for (const dangerous of [
    'http://127.0.0.1:4000/api/health',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal.jpg',
    'http://[::1]:3000/secret.png',
    'https://user:pass@images.unsplash.com/photo.jpg',
    'https://example.com/file.pdf',
    'https://example.com/vector.svg',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64'),
  ]) {
    const result = await verifyImageUrlOnServer(dangerous);
    assert.equal(result.valid, false, `Expected blocked: ${dangerous}`);
  }

  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  assert.equal(validateDataImagePayload(validPng).valid, true);
});

test('POST /api/validate-image rejects non-string injection payloads with 400 and SSRF targets with valid:false', async () => {
  await withTestServer(async (baseUrl) => {
    const nosqlRes = await fetch(`${baseUrl}/api/validate-image`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: { $gt: '' } }),
    });
    assert.equal(nosqlRes.status, 400);

    const ssrfRes = await fetch(`${baseUrl}/api/validate-image`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data/' }),
    });
    assert.equal(ssrfRes.status, 200);
    const body = (await ssrfRes.json()) as { valid: boolean };
    assert.equal(body.valid, false);
  });
});

test('Server event date validator enforces strictly future calendar dates', () => {
  const yesterday = getServerLocalDateString(-1);
  const today = getServerLocalDateString(0);
  const tomorrow = getServerLocalDateString(1);

  assert.equal(isValidCalendarDate('2026-02-30'), false);
  assert.equal(validateFutureEventDateOnServer(yesterday).valid, false);
  assert.equal(validateFutureEventDateOnServer(today).valid, false);
  assert.equal(validateFutureEventDateOnServer('2026-02-30').valid, false);
  assert.equal(validateFutureEventDateOnServer(tomorrow).valid, true);
});

test('GET /api/events safely neutralizes NoSQL operator query parameters', async () => {
  await withTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/events?category[$ne]=Donation&search[$gt]=`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data));
  });
});

test('Protected endpoints reject unauthenticated requests with 401', async () => {
  await withTestServer(async (baseUrl) => {
    for (const [method, endpoint] of [
      ['POST', '/api/events'],
      ['PUT', '/api/events/evt-123'],
      ['DELETE', '/api/events/evt-123'],
      ['GET', '/api/user/joined-events'],
      ['GET', '/api/user/manage-events'],
      ['GET', '/api/user/favorites'],
      ['PUT', '/api/user/profile'],
    ] as const) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { 'content-type': 'application/json' },
        ...(method === 'POST' || method === 'PUT' ? { body: JSON.stringify({}) } : {}),
      });
      assert.equal(res.status, 401, `Expected 401 for ${method} ${endpoint}`);
    }
  });
});

test('Authenticated users can create, join, favorite, and only owners can edit or delete events', async () => {
  const auth = await getServerAuth();

  await withTestServer(async (baseUrl) => {
    const emailOwner = `owner_${Date.now()}@example.com`;
    const emailOther = `other_${Date.now()}@example.com`;

    const ownerSignUp = await auth.handler(
      new Request(`${baseUrl}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: baseUrl,
          host: new URL(baseUrl).host,
        },
        body: JSON.stringify({
          name: 'Event Owner',
          email: emailOwner,
          password: 'Password123',
        }),
      })
    );
    assert.equal(ownerSignUp.status, 200);
    const ownerBody = (await ownerSignUp.json()) as { token?: string };
    assert.ok(ownerBody.token);

    const otherSignUp = await auth.handler(
      new Request(`${baseUrl}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: baseUrl,
          host: new URL(baseUrl).host,
        },
        body: JSON.stringify({
          name: 'Other Volunteer',
          email: emailOther,
          password: 'Password123',
        }),
      })
    );
    assert.equal(otherSignUp.status, 200);
    const otherBody = (await otherSignUp.json()) as { token?: string };
    assert.ok(otherBody.token);

    const createRes = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerBody.token}`,
      },
      body: JSON.stringify({
        title: 'Security Verified Park Cleanup',
        eventType: 'Cleanup',
        date: getServerLocalDateString(7),
        location: 'Central Community Park',
        description: 'Cleaning walkways, planting native shrubs, and sorting recyclables together.',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdPayload = (await createRes.json()) as { event: { id: string } };
    const eventId = createdPayload.event.id;

    // Non-owner cannot edit or delete
    const nonOwnerEdit = await fetch(`${baseUrl}/api/events/${eventId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${otherBody.token}`,
      },
      body: JSON.stringify({ title: 'Hijacked Title' }),
    });
    assert.equal(nonOwnerEdit.status, 403);

    const nonOwnerDelete = await fetch(`${baseUrl}/api/events/${eventId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${otherBody.token}` },
    });
    assert.equal(nonOwnerDelete.status, 403);

    // Other user can join, favorite, and leave
    const joinRes = await fetch(`${baseUrl}/api/events/${eventId}/join`, {
      method: 'POST',
      headers: { authorization: `Bearer ${otherBody.token}` },
    });
    assert.equal(joinRes.status, 200);

    const favRes = await fetch(`${baseUrl}/api/events/${eventId}/favorite`, {
      method: 'POST',
      headers: { authorization: `Bearer ${otherBody.token}` },
    });
    assert.equal(favRes.status, 200);
    assert.equal(((await favRes.json()) as { favorited: boolean }).favorited, true);

    const leaveRes = await fetch(`${baseUrl}/api/events/${eventId}/leave`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${otherBody.token}` },
    });
    assert.equal(leaveRes.status, 200);

    // Clean up created test event via owner
    const ownerDelete = await fetch(`${baseUrl}/api/events/${eventId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${ownerBody.token}` },
    });
    assert.equal(ownerDelete.status, 200);
  });
});

test('PUT /api/user/profile validates non-empty string names', async () => {
  const auth = await getServerAuth();

  await withTestServer(async (baseUrl) => {
    const email = `profile_${Date.now()}@example.com`;
    const signUp = await auth.handler(
      new Request(`${baseUrl}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: baseUrl,
          host: new URL(baseUrl).host,
        },
        body: JSON.stringify({
          name: 'Profile Tester',
          email,
          password: 'Password123',
        }),
      })
    );
    const { token } = (await signUp.json()) as { token?: string };

    const badRes = await fetch(`${baseUrl}/api/user/profile`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: '   ' }),
    });
    assert.equal(badRes.status, 400);
  });
});
