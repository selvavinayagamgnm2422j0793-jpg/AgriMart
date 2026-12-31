import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';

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
  farmerVerificationStatus: string;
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

const NON_SIGNABLE_PARAMS = new Set([
  'file',
  'api_key',
  'cloud_name',
  'resource_type',
  'signature',
]);

function normalizeEnvValue(raw?: string): string {
  let value = (raw || '')
    .trim()
    .replace(/^(?:\\r|\\n)+|(?:\\r|\\n)+$/g, '')
    .trim();
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    const matchingStraight = (first === '"' && last === '"') || (first === "'" && last === "'");
    const matchingSmart = (first === '\u201c' && last === '\u201d') || (first === '\u2018' && last === '\u2019');
    if (matchingStraight || matchingSmart) {
      value = value.slice(1, -1).trim();
    }
  }
  return value;
}

interface CloudinaryEnvDiagnostics {
  apiKeyLength: number;
  apiKeyIsNumeric: boolean;
  apiSecretLength: number;
  hadFormattingCleanup: boolean;
  hasCloudinaryUrlEnv: boolean;
}

function getCloudinaryConfigWithDiagnostics(): {
  config: CloudinaryConfig;
  diagnostics: CloudinaryEnvDiagnostics;
} | null {
  const rawCloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
  const rawApiKey = process.env.CLOUDINARY_API_KEY || '';
  const rawApiSecret = process.env.CLOUDINARY_API_SECRET || '';

  const cloudName = normalizeEnvValue(rawCloudName);
  const apiKey = normalizeEnvValue(rawApiKey);
  const apiSecret = normalizeEnvValue(rawApiSecret);

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  if (/\s|\//.test(cloudName)) {
    throw new CloudinaryHttpError(
      503,
      'CLOUDINARY_CLOUD_NAME contains invalid whitespace or slashes. Set it to your exact Cloudinary cloud name (e.g. h38gul9n).'
    );
  }
  if (apiSecret.startsWith('cloudinary://') || apiSecret.startsWith('CLOUDINARY_API_SECRET=')) {
    throw new CloudinaryHttpError(
      503,
      'CLOUDINARY_API_SECRET must contain only the API secret value, not a full CLOUDINARY_URL or variable-name prefix.'
    );
  }
  if (apiKey.startsWith('cloudinary://') || apiKey.startsWith('CLOUDINARY_API_KEY=')) {
    throw new CloudinaryHttpError(
      503,
      'CLOUDINARY_API_KEY must contain only the numeric API key value, not a full CLOUDINARY_URL or variable-name prefix.'
    );
  }

  return {
    config: { cloudName, apiKey, apiSecret },
    diagnostics: {
      apiKeyLength: apiKey.length,
      apiKeyIsNumeric: /^[0-9]+$/.test(apiKey),
      apiSecretLength: apiSecret.length,
      hadFormattingCleanup:
        rawCloudName !== cloudName || rawApiKey !== apiKey || rawApiSecret !== apiSecret,
      hasCloudinaryUrlEnv: Boolean((process.env.CLOUDINARY_URL || '').trim()),
    },
  };
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  return getCloudinaryConfigWithDiagnostics()?.config || null;
}

export function isCloudinaryConfigured(): boolean {
  try {
    return getCloudinaryConfigWithDiagnostics() !== null;
  } catch {
    return false;
  }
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

  let farmerVerificationStatus = '';
  if (profileExists && role === 'farmer') {
    try {
      const farmerResp = await fetch(`${baseUrl}/farmerProfiles/${encodeURIComponent(user.uid)}`, {
        method: 'GET',
        headers,
      });
      if (farmerResp.ok) {
        const farmerDoc = (await farmerResp.json()) as {
          fields?: {
            verificationStatus?: { stringValue?: string };
          };
        };
        farmerVerificationStatus = (farmerDoc.fields?.verificationStatus?.stringValue || '')
          .trim()
          .toLowerCase();
      } else if (farmerResp.status !== 404) {
        throw new CloudinaryHttpError(
          502,
          'Unable to verify farmer approval status with Firestore right now. Please try again.'
        );
      }
    } catch (err) {
      if (err instanceof CloudinaryHttpError) throw err;
      throw new CloudinaryHttpError(
        502,
        'Unable to verify farmer approval status with Firestore right now. Please try again.'
      );
    }
  }

  return { profileExists, role, status, farmerVerificationStatus, isAdmin };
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
 * Builds a clean map containing ONLY valid signable Cloudinary parameters
 * (never file, api_key, cloud_name, resource_type, or signature) and signs it
 * using the official Cloudinary Node.js SDK `cloudinary.utils.api_sign_request()`.
 */
export function buildSignableCloudinaryParams(
  rawParams: Record<string, string | number | readonly string[] | undefined | null>
): Record<string, string | number> {
  const clean: Record<string, string | number> = {};
  for (const key of Object.keys(rawParams).sort()) {
    if (NON_SIGNABLE_PARAMS.has(key)) continue;
    const rawVal = rawParams[key];
    if (rawVal === undefined || rawVal === null) continue;
    const normalized = Array.isArray(rawVal)
      ? rawVal.map((item) => String(item).trim()).filter(Boolean).join(',')
      : typeof rawVal === 'number'
        ? rawVal
        : String(rawVal).trim();
    if (normalized === '' || (typeof normalized === 'number' && !Number.isFinite(normalized))) {
      continue;
    }
    clean[key] = normalized;
  }
  return Object.freeze(clean);
}

export const CLOUDINARY_SIGNATURE_ALGORITHM = 'sha1' as const;
export const CLOUDINARY_SIGNATURE_VERSION = 2 as const;

export function buildExpectedStringToSign(
  params: Record<string, string | number>
): string {
  return Object.keys(params)
    .sort((a, b) => a.localeCompare(b))
    .filter((key) => !NON_SIGNABLE_PARAMS.has(key) && params[key] !== undefined && params[key] !== '')
    .map((key) => `${key}=${String(params[key])}`.replace(/&/g, '%26'))
    .join('&');
}

export function signCloudinaryParams(
  params: Record<string, string | number | readonly string[] | undefined | null>,
  apiSecret: string,
  cloudName?: string,
  apiKey?: string
): string {
  const cleanSecret = normalizeEnvValue(apiSecret);
  if (!cleanSecret) {
    throw new CloudinaryHttpError(
      503,
      'Cloudinary API secret is missing on the server.'
    );
  }
  if (cloudName && apiKey) {
    cloudinary.config({
      cloud_name: normalizeEnvValue(cloudName),
      api_key: normalizeEnvValue(apiKey),
      api_secret: cleanSecret,
      secure: true,
      signature_algorithm: CLOUDINARY_SIGNATURE_ALGORITHM,
      signature_version: CLOUDINARY_SIGNATURE_VERSION,
    });
  }
  const signable = buildSignableCloudinaryParams(params);
  return cloudinary.utils.api_sign_request(signable, cleanSecret);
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
  uploadParams: Record<string, string | number>;
}

export async function createSignedCloudinaryUpload(
  authorizationHeader: string | undefined | string[],
  rawBody: unknown
): Promise<SignedUploadPayload> {
  const loaded = getCloudinaryConfigWithDiagnostics();
  if (!loaded) {
    console.warn('[cloudinary/sign-upload] Missing one or more server env vars (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
    throw new CloudinaryHttpError(
      503,
      'Cloudinary image uploads are not configured on the server yet. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your server/Vercel environment variables.'
    );
  }
  const { config, diagnostics } = loaded;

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
    const isActiveFarmer =
      authz.profileExists && authz.role === 'farmer' && authz.status === 'active';
    const isApprovedFarmer =
      isActiveFarmer && authz.farmerVerificationStatus === 'approved';
    if (!authz.isAdmin && !isApprovedFarmer) {
      throw new CloudinaryHttpError(
        403,
        isActiveFarmer
          ? 'Only admin-approved farmer accounts can upload product images. Please wait for your farm verification to be approved.'
          : 'Only approved active farmer accounts can upload product images.'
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

  // Frozen exact map of signable upload parameters (excludes file, api_key, cloud_name, resource_type, signature)
  const uploadParams = buildSignableCloudinaryParams({
    allowed_formats: allowedFormats,
    folder,
    public_id: publicId,
    timestamp,
  });

  const signature = signCloudinaryParams(
    uploadParams,
    config.apiSecret,
    config.cloudName,
    config.apiKey
  );

  // Safe credential-free diagnostic log to pinpoint any Vercel env/parameter issues
  console.info(
    '[cloudinary/sign-upload] Signed upload request',
    JSON.stringify({
      cloudName: config.cloudName,
      purpose: input.purpose,
      resourceType,
      folder,
      timestamp,
      signedKeys: Object.keys(uploadParams),
      signaturePrefix: signature.slice(0, 8),
      signatureAlgorithm: CLOUDINARY_SIGNATURE_ALGORITHM,
      signatureVersion: CLOUDINARY_SIGNATURE_VERSION,
      ...diagnostics,
      uidPrefix: user.uid.slice(0, 8),
    })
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
    uploadParams,
  };
}

export async function deleteCloudinaryAsset(
  authorizationHeader: string | undefined | string[],
  rawBody: unknown
): Promise<{ ok: true; publicId: string; result: string }> {
  const loaded = getCloudinaryConfigWithDiagnostics();
  if (!loaded) {
    throw new CloudinaryHttpError(
      503,
      'Cloudinary is not configured on the server. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your server/Vercel environment variables.'
    );
  }
  const { config, diagnostics } = loaded;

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
  const destroyParams = buildSignableCloudinaryParams({
    public_id: publicId,
    timestamp,
  });
  const signature = signCloudinaryParams(
    destroyParams,
    config.apiSecret,
    config.cloudName,
    config.apiKey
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
    console.warn(
      '[cloudinary/delete] Destroy request failed',
      JSON.stringify({
        cloudName: config.cloudName,
        httpStatus: resp.status,
        errorMessage: payload.error?.message || 'unknown',
        ...diagnostics,
        uidPrefix: user.uid.slice(0, 8),
      })
    );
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
