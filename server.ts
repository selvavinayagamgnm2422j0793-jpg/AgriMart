import crypto from 'node:crypto';
import fs from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  AdminDeleteHttpError,
  deleteUserAccountWithServiceAccount,
  isServiceAccountConfigured,
  wasUidDeletedByAdmin,
} from './serverAdminDelete.ts';
import {
  CloudinaryHttpError,
  createSignedCloudinaryUpload,
  deleteCloudinaryAsset,
  isCloudinaryConfigured,
} from './api/_cloudinary.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

const ai = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const app = express();
app.set('trust proxy', 1);

// Razorpay webhook requires raw body for exact HMAC verification
app.post(
  '/api/payments/razorpay/webhook',
  express.raw({ type: 'application/json' }),
  (req: Request, res: Response) => {
    if (!RAZORPAY_WEBHOOK_SECRET) {
      res.status(503).json({
        error: 'Razorpay webhook secret is not configured on the server.',
      });
      return;
    }

    const signature = req.header('x-razorpay-signature');
    if (!signature || !Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'Missing webhook signature or payload.' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(req.body)
      .digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    try {
      const event = JSON.parse(req.body.toString('utf8')) as { event?: string; payload?: unknown };
      res.status(200).json({
        received: true,
        event: event.event || 'unknown',
      });
    } catch {
      res.status(400).json({ error: 'Invalid JSON webhook body.' });
    }
  }
);

app.use(express.json({ limit: '1mb' }));

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseWebApiKey = (() => {
  try {
    const raw = fs.readFileSync(firebaseConfigPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  } catch {
    return '';
  }
})();

async function verifyFirebaseIdToken(
  req: Request
): Promise<{ uid: string; email?: string; emailVerified?: boolean } | null> {
  const authHeader = req.header('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length < 20 || !firebaseWebApiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    ok: true,
    service: 'agrimart-api',
    timestamp: new Date().toISOString(),
  });
});

// Public server capability status (never leaks secrets)
app.get('/api/config/status', (_req: Request, res: Response) => {
  res.json({
    razorpayConfigured: Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET),
    razorpayKeyId: RAZORPAY_KEY_ID ? RAZORPAY_KEY_ID : null,
    razorpayMode: RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'live' : 'test',
    geminiConfigured: Boolean(ai),
    adminDeleteBackendConfigured: isServiceAccountConfigured(),
    cloudinaryConfigured: isCloudinaryConfigured(),
  });
});

// Create real Razorpay Order via REST API (Test Mode first)
const createOrderSchema = z.object({
  amountInRupees: z.number().positive().max(1000000),
  receipt: z.string().min(3).max(40).regex(/^[a-zA-Z0-9_\-]+$/),
  notes: z.record(z.string(), z.string().max(120)).optional(),
});

const recentPaymentOrders = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

app.post('/api/payments/razorpay/order', async (req: Request, res: Response) => {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    res.status(503).json({
      error:
        'Razorpay test keys are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets, or choose Cash on Delivery if enabled.',
    });
    return;
  }

  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid payment order request.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const idempotencyKey = req.header('x-idempotency-key') || parsed.data.receipt;
  const cached = recentPaymentOrders.get(idempotencyKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.status(200).json(cached.payload);
    return;
  }

  const amountPaise = Math.round(parsed.data.amountInRupees * 100);
  const authHeader = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');

  try {
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: parsed.data.receipt,
        notes: parsed.data.notes || {},
      }),
    });

    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      res.status(response.status).json({
        error: 'Failed to create Razorpay order.',
        providerError: (data.error as { description?: string } | undefined)?.description || 'Gateway error',
      });
      return;
    }

    const payload = {
      orderId: data.id,
      amount: data.amount,
      currency: data.currency,
      keyId: RAZORPAY_KEY_ID,
    };
    recentPaymentOrders.set(idempotencyKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      payload,
    });
    if (recentPaymentOrders.size > 500) {
      const oldestKey = recentPaymentOrders.keys().next().value;
      if (oldestKey) recentPaymentOrders.delete(oldestKey);
    }

    res.status(200).json(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach Razorpay.';
    res.status(502).json({ error: msg });
  }
});

// Server-side cryptographic HMAC-SHA256 verification of Razorpay payment
const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(5).max(120),
  razorpay_payment_id: z.string().min(5).max(120),
  razorpay_signature: z.string().min(10).max(256),
});

app.post('/api/payments/razorpay/verify', (req: Request, res: Response) => {
  if (!RAZORPAY_KEY_SECRET) {
    res.status(503).json({
      error: 'Razorpay secret is not configured on the server.',
    });
    return;
  }

  const parsed = verifyPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ verified: false, error: 'Invalid verification parameters.' });
    return;
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
  const payload = `${razorpay_order_id}|${razorpay_payment_id}`;
  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(payload)
    .digest('hex');

  const sigBuf = Buffer.from(razorpay_signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(400).json({ verified: false, error: 'Payment signature verification failed.' });
    return;
  }

  res.status(200).json({
    verified: true,
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    verifiedAt: new Date().toISOString(),
  });
});

// Grounded AI Agriculture Shopping Assistant (Gemini Interactions API)
const assistantSchema = z.object({
  message: z.string().min(1).max(600),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1200),
      })
    )
    .max(10)
    .optional(),
  catalog: z
    .array(
      z.object({
        id: z.string().max(128),
        name: z.string().max(140),
        categoryName: z.string().max(80),
        storeName: z.string().max(120),
        price: z.number(),
        unit: z.string().max(30),
        stock: z.number(),
        organic: z.boolean(),
        state: z.string().max(80),
        district: z.string().max(80),
      })
    )
    .max(60)
    .default([]),
  categories: z.array(z.string().max(80)).max(30).default([]),
});

app.post('/api/assistant', async (req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  const parsed = assistantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assistant request.' });
    return;
  }

  const { message, history = [], catalog, categories } = parsed.data;

  const catalogLines =
    catalog.length > 0
      ? catalog
          .map(
            (p) =>
              `- [${p.id}] ${p.name} | Category: ${p.categoryName} | Farm: ${p.storeName} (${p.district}, ${p.state}) | Price: ₹${p.price}/${p.unit} | Stock: ${p.stock} | ${p.organic ? 'Organic' : 'Conventional'}`
          )
          .join('\n')
      : '(The live Firestore catalog currently has zero active products.)';

  const systemInstruction = `You are AgriMart's shopping assistant for an Indian multi-vendor direct-from-farm marketplace.
Rules:
1. Recommend ONLY products present in the LIVE CATALOG below. NEVER invent product names, prices, stock quantities, discounts, or farmer names.
2. When recommending a product, cite its exact name, price per unit in ₹, farm name, and stock availability from the live catalog.
3. If the live catalog is empty or lacks a matching item, state that clearly and suggest browsing the available categories (${categories.join(', ') || 'Fresh Vegetables, Fresh Fruits, Rice and Grains, Millets, Pulses and Lentils, Spices, Dairy Products'}).
4. Keep answers concise, warm, practical, and focused on Indian agriculture produce, storage tips, cooking pairings, and shopping on AgriMart.

LIVE CATALOG:
${catalogLines}`;

  const conversationInput = [
    ...history.map((turn) => ({
      type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: turn.text }],
    })),
    {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: message }],
    },
  ];

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: conversationInput,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply =
      interaction.output_text?.trim() ||
      'I could not generate a recommendation right now. Please try rephrasing your question.';

    const recommendedIds = catalog
      .filter((p) => reply.toLowerCase().includes(p.name.toLowerCase()))
      .slice(0, 4)
      .map((p) => p.id);

    res.status(200).json({ reply, recommendedIds });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Assistant request failed.';
    res.status(502).json({ error: msg });
  }
});

// Order Cancellation Refund Hook (never simulates fake refund success)
const cancelOrderSchema = z.object({
  orderId: z.string().min(3).max(128),
  sellerOrderId: z.string().min(3).max(128),
  reason: z.string().min(1).max(300),
  razorpayPaymentId: z.string().min(4).max(128).optional(),
  amountInRupees: z.number().positive().max(1000000).optional(),
});

app.post('/api/orders/cancel', async (req: Request, res: Response) => {
  const verifiedUser = await verifyFirebaseIdToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Valid Firebase authentication token required.' });
    return;
  }

  const parsed = cancelOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cancellation request payload.' });
    return;
  }

  const { orderId, sellerOrderId, reason, razorpayPaymentId, amountInRupees } = parsed.data;
  if (!razorpayPaymentId) {
    res.status(200).json({
      refundStatus: 'pending',
      message: 'No payment reference supplied. Refund queued for admin review.',
    });
    return;
  }

  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    res.status(200).json({
      refundStatus: 'pending',
      message:
        'Razorpay server credentials are not configured. Refund stays pending manual review until provider confirmation.',
    });
    return;
  }

  const basicAuth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
  try {
    const refundBody: Record<string, unknown> = {
      notes: { orderId, sellerOrderId, reason: reason.slice(0, 120) },
    };
    if (amountInRupees) {
      refundBody.amount = Math.round(amountInRupees * 100);
    }

    const rpResp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(refundBody),
      }
    );
    const rpData = (await rpResp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!rpResp.ok) {
      res.status(200).json({
        refundStatus: 'pending',
        message:
          (rpData.error as { description?: string } | undefined)?.description ||
          'Refund could not be auto-initiated with Razorpay. Queued for manual review.',
      });
      return;
    }

    res.status(200).json({
      refundStatus: 'initiated',
      refundId: typeof rpData.id === 'string' ? rpData.id : undefined,
      message: 'Refund initiated with Razorpay. Settlement status updates once confirmed.',
    });
  } catch {
    res.status(200).json({
      refundStatus: 'pending',
      message: 'Payment provider unreachable. Refund queued for manual verification.',
    });
  }
});

// Admin Block/Unblock User Hook (documents requirement for Firebase Admin SDK / Cloud Function)
const blockUserSchema = z.object({
  targetUid: z.string().min(4).max(128),
  blocked: z.boolean(),
});

app.post('/api/admin/users/block', async (req: Request, res: Response) => {
  const verifiedUser = await verifyFirebaseIdToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Valid Firebase admin authentication token required.' });
    return;
  }

  const parsed = blockUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user status payload.' });
    return;
  }

  // Note: Full Firebase Auth account disablement (updateUser({ disabled })) runs via
  // the deployed 2nd-gen Cloud Function `adminSetUserAccountStatus` using firebase-admin.
  res.status(200).json({
    acknowledged: true,
    targetUid: parsed.data.targetUid,
    blocked: parsed.data.blocked,
    authDisabledViaAdminSdk: false,
    note: 'Firestore user status updated by admin rules. Deploy Cloud Function adminSetUserAccountStatus to also disable Firebase Auth sign-in tokens server-side.',
  });
});

// Spark-tier compatible Permanent User Deletion endpoint (requires FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS)
const deleteUserSchema = z.object({
  targetUid: z.string().min(4).max(128),
  reason: z.string().trim().min(3).max(400),
});

app.post('/api/admin/users/delete', async (req: Request, res: Response) => {
  const verifiedUser = await verifyFirebaseIdToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Valid Firebase administrator authentication token required.' });
    return;
  }

  const parsed = deleteUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid target UID and deletion reason (3–400 characters).' });
    return;
  }

  try {
    const result = await deleteUserAccountWithServiceAccount({
      callerUid: verifiedUser.uid,
      callerEmail: verifiedUser.email || 'admin',
      targetUid: parsed.data.targetUid,
      reason: parsed.data.reason,
    });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof AdminDeleteHttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[admin-delete] Unexpected error:', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({
      error: 'Unexpected server error while deleting account. No success was recorded; check server logs.',
    });
  }
});

// Self-check whether caller's own UID has an immutable admin `delete_user` audit entry
app.post('/api/auth/check-deleted', async (req: Request, res: Response) => {
  const verifiedUser = await verifyFirebaseIdToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Valid Firebase authentication token required.' });
    return;
  }
  const result = await wasUidDeletedByAdmin(verifiedUser.uid);
  res.status(200).json(result);
});

// Authenticated Cloudinary signed direct-upload endpoint (mirrors Vercel /api/cloudinary/sign-upload)
app.post('/api/cloudinary/sign-upload', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const signedPayload = await createSignedCloudinaryUpload(req.headers.authorization, req.body);
    res.status(200).json(signedPayload);
  } catch (err) {
    if (err instanceof CloudinaryHttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[cloudinary/sign-upload] Unexpected error:', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({ error: 'Could not prepare image upload right now. Please try again.' });
  }
});

// Authenticated ownership-verified Cloudinary deletion endpoint (mirrors Vercel /api/cloudinary/delete)
app.post('/api/cloudinary/delete', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const result = await deleteCloudinaryAsset(req.headers.authorization, req.body);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof CloudinaryHttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[cloudinary/delete] Unexpected error:', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({ error: 'Could not delete image right now. Please try again.' });
  }
});

async function startServer() {
  const httpServer = createHttpServer(app);
  const disableHmr = process.env.DISABLE_HMR === 'true';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AgriMart server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AgriMart server:', err);
  process.exit(1);
});
