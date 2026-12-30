import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type CloudinaryUploadPurpose = 'product' | 'review' | 'verification';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface FirebaseProjectConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
}

export interface VerifiedFirebaseUser {
  idToken: string;
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface FirestoreUserAuthorization {
  profileExists: boolean;
  role: string;
  status: string;
  isAdmin: boolean;
}

export class CloudinaryHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PRODUCT_IMAGES = 8;

const DEFAULT_PROJECT_ID = 'tangential-yew-pdrm3';
const DEFAULT_DATABASE_ID = 'ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c';
const ADMIN_EMAIL = 'selvavinayagam603@gmail.com';

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const VERIFICATION_MIME_TYPES = new Set([
  ...IMAGE_MIME_TYPES,
  'application/pdf',
]);

const PUBLIC_ID_PATTERN =
  /^agrimart\/(products|reviews|verifications)\/([a-zA-Z0-9_-]{1,128})\/([a-zA-Z0-9_-]{1,140})$/;

const FILENAME_EXT_TO_FORMAT = new Map<string, string>([
  ['.jpg', 'jpg'],
  ['.jpeg', 'jpg'],
  ['.png', 'png'],
  ['.webp', 'webp'],
  ['.pdf', 'pdf'],
]);

const MIME_TO_FORMAT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig() !== null;
}

export function loadFirebaseProjectConfig(): FirebaseProjectConfig {
  const envApiKey = (process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const envDatabaseId = (process.env.FIREBASE_DATABASE_ID || '').trim();

  let fileConfig: { apiKey?: string; projectId?: string; firestoreDatabaseId?: string } = {};
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(moduleDir, '../firebase-applet-config.json'),
  ];

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate)) {
      try {
        const raw = fs.readFileSync(candidate, 'utf8');
        fileConfig = JSON.parse(raw) as typeof fileConfig;
        break;
      } catch {
        // Continue to next candidate
      }
    }
  }

  return {
    apiKey: envApiKey || (typeof fileConfig.apiKey === 'string' ? fileConfig.apiKey : ''),
    projectId:
      envProjectId ||
      (typeof fileConfig.projectId === 'string' ? fileConfig.projectId : DEFAULT_PROJECT_ID),
    firestoreDatabaseId:
      envDatabaseId ||
      (typeof fileConfig.firestoreDatabaseId === 'string'
        ? fileConfig.firestoreDatabaseId
        : DEFAULT_DATABASE_ID),
  };
}

export async function verifyFirebaseIdTokenFromHeader(
  authorizationHeader: string | undefined | string[]
): Promise<VerifiedFirebaseUser | null> {
  const headerValue = Array.isArray(authorizationHeader)
    ? authorizationHeader[0] || ''
    : authorizationHeader || '';
  if (!headerValue.startsWith('Bearer ')) return null;
  const idToken = headerValue.slice('Bearer '.length).trim();
  if (!idToken || idToken.length < 20) return null;

  const { apiKey } = loadFirebaseProjectConfig();
  if (!apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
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
      idToken,
      uid: user.localId,
      email: (user.email || '').trim().toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function fetchFirestoreUserAuthorization(
  user: VerifiedFirebaseUser
): Promise<FirestoreUserAuthorization> {
  const { projectId, firestoreDatabaseId } = loadFirebaseProjectConfig();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;

  const headers = {
    Authorization: `Bearer ${user.idToken}`,
  };

  let isAdmin = user.emailVerified && user.email === ADMIN_EMAIL;
  if (!isAdmin && user.emailVerified) {
    try {
      const adminResp = await fetch(`${baseUrl}/admins/${encodeURIComponent(user.uid)}`, {
        method: 'GET',
        headers,
      });
      if (adminResp.ok) {
        isAdmin = true;
      }
    } catch {
      // Non-fatal; continue checking user profile
    }
  }

  let profileExists = false;
  let role = '';
  let status = '';

  try {
    const userResp = await fetch(`${baseUrl}/users/${encodeURIComponent(user.uid)}`, {
      method: 'GET',
      headers,
    });
    if (userResp.ok) {
      const docData = (await userResp.json()) as {
        fields?: {
          role?: { stringValue?: string };
          status?: { stringValue?: string };
        };
      };
      profileExists = true;
      role = (docData.fields?.role?.stringValue || '').trim().toLowerCase();
      status = (docData.fields?.status?.stringValue || '').trim().toLowerCase();
    } else if (userResp.status !== 404) {
      throw new CloudinaryHttpError(
        502,
        'Unable to verify account permissions with Firestore right now. Please try again.'
      );
    }
  } catch (err) {
    if (err instanceof CloudinaryHttpError) throw err;
    throw new CloudinaryHttpError(
      502,
      'Unable to verify account permissions with Firestore right now. Please try again.'
    );
  }

  return { profileExists, role, status, isAdmin };
}

export interface ValidatedUploadInput {
  purpose: CloudinaryUploadPurpose;
  contentType: string;
  fileSize: number;
  filename: string;
}

export function validateUploadRequestBody(body: unknown): ValidatedUploadInput {
  if (!body || typeof body !== 'object') {
    throw new CloudinaryHttpError(400, 'Invalid upload request payload.');
  }

  const raw = body as Record<string, unknown>;
  const rawPurpose = typeof raw.purpose === 'string' ? raw.purpose.trim().toLowerCase() : 'product';
  const purpose: CloudinaryUploadPurpose =
    rawPurpose === 'review' || rawPurpose === 'verification' ? rawPurpose : 'product';

  const contentType =
    typeof raw.contentType === 'string' ? raw.contentType.trim().toLowerCase() : '';
  const allowedSet = purpose === 'verification' ? VERIFICATION_MIME_TYPES : IMAGE_MIME_TYPES;

  if (!allowedSet.has(contentType)) {
    throw new CloudinaryHttpError(
      400,
      purpose === 'verification'
        ? 'Unsupported file type. Upload a JPG, PNG, WebP image, or PDF document.'
        : 'Unsupported image type. Only JPG, PNG, and WebP images are allowed.'
    );
  }

  const fileSize = Number(raw.fileSize);
  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    throw new CloudinaryHttpError(400, 'Invalid file size.');
  }
  if (fileSize > MAX_IMAGE_FILE_BYTES) {
    throw new CloudinaryHttpError(
      400,
      'File exceeds the maximum allowed size of 5 MB per image.'
    );
  }

  const rawName = typeof raw.filename === 'string' ? raw.filename.trim() : '';
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

  if (safeName) {
    const ext = path.extname(safeName).toLowerCase();
    if (ext) {
      const extFormat = FILENAME_EXT_TO_FORMAT.get(ext);
      const mimeFormat = MIME_TO_FORMAT[contentType];
      if (!extFormat || (mimeFormat && extFormat !== mimeFormat)) {
        throw new CloudinaryHttpError(
          400,
          'File extension does not match the declared file type.'
        );
      }
    }
  }

  return {
    purpose,
    contentType,
    fileSize: Math.round(fileSize),
    filename: safeName,
  };
}

export function getUploadFolder(purpose: CloudinaryUploadPurpose, uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) {
    throw new CloudinaryHttpError(400, 'Invalid user identifier.');
  }
  if (purpose === 'review') return `agrimart/reviews/${safeUid}`;
  if (purpose === 'verification') return `agrimart/verifications/${safeUid}`;
  return `agrimart/products/${safeUid}`;
}

export function generateSafePublicIdLeaf(prefix: string): string {
  const rand = crypto.randomBytes(6).toString('hex');
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'img';
  return `${safePrefix}_${Date.now()}_${rand}`;
}

/**
 * Signs Cloudinary upload/destroy parameters using SHA-1 as required by the
 * Cloudinary Signed REST API specification:
 * sort keys alphabetically, join with '&', append API secret directly, SHA-1 hex.
 */
export function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const toSign = Object.keys(params)
    .sort()
    .filter((key) => params[key] !== undefined && params[key] !== '')
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
}

export function validateDeletePublicId(
  publicId: unknown,
  callerUid: string,
  isAdmin: boolean
): { publicId: string; folderKind: 'products' | 'reviews' | 'verifications'; ownerUid: string } {
  if (typeof publicId !== 'string') {
    throw new CloudinaryHttpError(400, 'A valid image public ID is required.');
  }
  const trimmed = publicId.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.length > 260) {
    throw new CloudinaryHttpError(400, 'Invalid image public ID.');
  }
  const match = PUBLIC_ID_PATTERN.exec(trimmed);
  if (!match) {
    throw new CloudinaryHttpError(
      400,
      'Image public ID does not belong to an allowed AgriMart folder.'
    );
  }
  const folderKind = match[1] as 'products' | 'reviews' | 'verifications';
  const ownerUid = match[2];

  if (!isAdmin && ownerUid !== callerUid) {
    throw new CloudinaryHttpError(403, 'You do not have permission to delete this image.');
  }

  return { publicId: trimmed, folderKind, ownerUid };
}

export interface SignedUploadPayload {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  expectedPublicId: string;
  allowedFormats: string;
  maxFileBytes: number;
  resourceType: 'image' | 'auto';
}

export async function createSignedCloudinaryUpload(
  authorizationHeader: string | undefined | string[],
  rawBody: unknown
): Promise<SignedUploadPayload> {
  const config = getCloudinaryConfig();
  if (!config) {
    throw new CloudinaryHttpError(
      503,
      'Cloudinary image uploads are not configured on the server yet. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your server/Vercel environment variables.'
    );
  }

  const user = await verifyFirebaseIdTokenFromHeader(authorizationHeader);
  if (!user) {
    throw new CloudinaryHttpError(401, 'Please sign in with a valid account to upload images.');
  }
  if (!user.emailVerified) {
    throw new CloudinaryHttpError(
      403,
      'Please verify your email address before uploading images.'
    );
  }

  const input = validateUploadRequestBody(rawBody);
  const authz = await fetchFirestoreUserAuthorization(user);

  if (input.purpose === 'product') {
    const isAuthorizedFarmer =
      authz.profileExists && authz.role === 'farmer' && authz.status === 'active';
    if (!authz.isAdmin && !isAuthorizedFarmer) {
      throw new CloudinaryHttpError(
        403,
        'Only authorized active farmer accounts can upload product images.'
      );
    }
  } else if (input.purpose === 'review') {
    const isActiveCustomerOrUser = authz.profileExists && authz.status === 'active';
    if (!authz.isAdmin && !isActiveCustomerOrUser) {
      throw new CloudinaryHttpError(
        403,
        'Only active signed-in accounts can upload review photos.'
      );
    }
  } else if (authz.profileExists && authz.status === 'suspended' && !authz.isAdmin) {
    throw new CloudinaryHttpError(403, 'Your account is suspended and cannot upload files.');
  }

  const folder = getUploadFolder(input.purpose, user.uid);
  const publicId = generateSafePublicIdLeaf(
    input.purpose === 'product' ? 'prod' : input.purpose === 'review' ? 'rev' : 'doc'
  );
  const allowedFormats =
    input.purpose === 'verification' ? 'jpg,jpeg,png,webp,pdf' : 'jpg,jpeg,png,webp';
  const resourceType: 'image' | 'auto' =
    input.purpose === 'verification' ? 'auto' : 'image';
  const timestamp = Math.floor(Date.now() / 1000);

  const signature = signCloudinaryParams(
    {
      allowed_formats: allowedFormats,
      folder,
      public_id: publicId,
      timestamp,
    },
    config.apiSecret
  );

  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`,
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    timestamp,
    signature,
    folder,
    publicId,
    expectedPublicId: `${folder}/${publicId}`,
    allowedFormats,
    maxFileBytes: MAX_IMAGE_FILE_BYTES,
    resourceType,
  };
}

export async function deleteCloudinaryAsset(
  authorizationHeader: string | undefined | string[],
  rawBody: unknown
): Promise<{ ok: true; publicId: string; result: string }> {
  const config = getCloudinaryConfig();
  if (!config) {
    throw new CloudinaryHttpError(
      503,
      'Cloudinary is not configured on the server. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your server/Vercel environment variables.'
    );
  }

  const user = await verifyFirebaseIdTokenFromHeader(authorizationHeader);
  if (!user) {
    throw new CloudinaryHttpError(401, 'Valid Firebase authentication token required.');
  }
  if (!user.emailVerified) {
    throw new CloudinaryHttpError(403, 'Email verification required to delete images.');
  }

  const bodyObj = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {};
  const authz = await fetchFirestoreUserAuthorization(user);
  const { publicId } = validateDeletePublicId(bodyObj.publicId, user.uid, authz.isAdmin);

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams(
    {
      public_id: publicId,
      timestamp,
    },
    config.apiSecret
  );

  const formBody = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: config.apiKey,
    signature,
  });

  const resp = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/destroy`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
    }
  );

  const payload = (await resp.json().catch(() => ({}))) as {
    result?: string;
    error?: { message?: string };
  };

  if (!resp.ok) {
    throw new CloudinaryHttpError(
      resp.status >= 400 && resp.status < 600 ? resp.status : 502,
      payload.error?.message || 'Failed to delete image from Cloudinary.'
    );
  }

  const result = payload.result || 'unknown';
  if (result !== 'ok' && result !== 'not found') {
    throw new CloudinaryHttpError(502, `Unexpected Cloudinary delete result: ${result}`);
  }

  return { ok: true, publicId, result };
}
