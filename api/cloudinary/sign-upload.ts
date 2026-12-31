import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CloudinaryHttpError,
  createSignedCloudinaryUpload,
} from '../_cloudinary.js';

interface NodeApiRequest extends IncomingMessage {
  body?: unknown;
}

interface NodeApiResponse extends ServerResponse {
  status?: (code: number) => NodeApiResponse;
  json?: (data: unknown) => void;
}

function sendJson(res: NodeApiResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const nextRes = res.status(statusCode);
    if (typeof nextRes.json === 'function') {
      nextRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: NodeApiRequest): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        throw new CloudinaryHttpError(400, 'Invalid JSON request body.');
      }
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  const maxBodyBytes = 64 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBodyBytes) {
      throw new CloudinaryHttpError(413, 'Request body too large.');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new CloudinaryHttpError(400, 'Invalid JSON request body.');
  }
}

export default async function handler(req: NodeApiRequest, res: NodeApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const signedPayload = await createSignedCloudinaryUpload(req.headers.authorization, body);
    sendJson(res, 200, signedPayload);
  } catch (err) {
    if (err instanceof CloudinaryHttpError) {
      console.warn(
        '[cloudinary/sign-upload] Request rejected',
        JSON.stringify({ status: err.status, reason: err.message })
      );
      sendJson(res, err.status, { error: err.message });
      return;
    }
    console.error('[cloudinary/sign-upload] Unexpected error:', err instanceof Error ? err.message : 'unknown');
    sendJson(res, 500, { error: 'Could not prepare image upload right now. Please try again.' });
  }
}
