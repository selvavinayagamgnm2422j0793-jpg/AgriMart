import { auth } from '../lib/firebase';
import type { ProductImageAsset } from '../types';

export type CloudinaryUploadPurpose = 'product' | 'review' | 'verification';

export const CLOUDINARY_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const CLOUDINARY_MAX_PRODUCT_IMAGES = 8;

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

interface SignUploadResponse {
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
  uploadParams?: Record<string, string | number>;
}

interface CloudinaryUploadJsonResponse {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
}

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

export function resolveCloudinaryMimeType(file: File): string {
  const direct = (file.type || '').trim().toLowerCase();
  if (direct) return direct;
  const dotIdx = file.name.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = file.name.slice(dotIdx).toLowerCase();
    return EXT_TO_MIME[ext] || '';
  }
  return '';
}

export function validateCloudinaryFile(
  file: File,
  purpose: CloudinaryUploadPurpose = 'product'
): string | null {
  const mime = resolveCloudinaryMimeType(file);
  const allowed = purpose === 'verification' ? VERIFICATION_MIME_TYPES : IMAGE_MIME_TYPES;
  if (!allowed.has(mime)) {
    return purpose === 'verification'
      ? `"${file.name}" must be a JPG, PNG, WebP image, or PDF document.`
      : `"${file.name}" must be a JPG, PNG, or WebP image.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" appears to be empty.`;
  }
  if (file.size > CLOUDINARY_MAX_FILE_BYTES) {
    return `"${file.name}" exceeds the 5 MB limit per image.`;
  }
  return null;
}

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading images.');
  }
  try {
    return await user.getIdToken();
  } catch {
    throw new Error('Could not verify your session. Please sign in again and retry.');
  }
}

export async function uploadImageToCloudinary(
  file: File,
  options: {
    purpose?: CloudinaryUploadPurpose;
    onProgress?: (percent: number) => void;
  } = {}
): Promise<ProductImageAsset> {
  const purpose = options.purpose || 'product';
  const validationError = validateCloudinaryFile(file, purpose);
  if (validationError) {
    throw new Error(validationError);
  }

  const contentType = resolveCloudinaryMimeType(file);
  const idToken = await getBearerToken();

  // 1. Request short-lived authenticated upload signature from server (/api/cloudinary/sign-upload)
  let signResp: Response;
  try {
    signResp = await fetch('/api/cloudinary/sign-upload', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        filename: file.name,
        contentType,
        fileSize: file.size,
        purpose,
      }),
    });
  } catch {
    throw new Error('Could not reach the upload server. Please check your connection and try again.');
  }

  const signData = (await signResp.json().catch(() => ({}))) as Partial<SignUploadResponse> & {
    error?: string;
  };
  if (!signResp.ok) {
    throw new Error(
      signData.error ||
        (signResp.status === 503
          ? 'Image upload service is not configured yet. Please contact the administrator.'
          : 'Failed to authorize image upload.')
    );
  }

  if (
    !signData.uploadUrl ||
    !signData.apiKey ||
    !signData.timestamp ||
    !signData.signature ||
    !signData.folder ||
    !signData.publicId
  ) {
    throw new Error('Server returned an incomplete upload signature. Please try again.');
  }

  // 2. Upload file directly from browser to Cloudinary using the EXACT signed uploadParams
  // returned by the server (guarantees zero parameter drift between signing and upload).
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', signData.apiKey);
  formData.append('signature', signData.signature);

  const nonSignableKeys = new Set([
    'file',
    'api_key',
    'cloud_name',
    'resource_type',
    'signature',
  ]);

  const signedEntries =
    signData.uploadParams && typeof signData.uploadParams === 'object'
      ? Object.entries(signData.uploadParams)
      : Object.entries({
          allowed_formats: signData.allowedFormats,
          folder: signData.folder,
          public_id: signData.publicId,
          timestamp: signData.timestamp,
        });

  const sentSignedParams: Record<string, string> = {};
  for (const [key, value] of signedEntries) {
    if (
      nonSignableKeys.has(key) ||
      value === undefined ||
      value === null ||
      value === ''
    ) {
      continue;
    }
    const strValue = String(value);
    sentSignedParams[key] = strValue;
    formData.append(key, strValue);
  }

  const sentStringToSign = Object.keys(sentSignedParams)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => `${key}=${sentSignedParams[key]}`.replace(/&/g, '%26'))
    .join('&');

  return new Promise<ProductImageAsset>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signData.uploadUrl!, true);
    xhr.timeout = 90_000;

    xhr.upload.onprogress = (event) => {
      if (options.onProgress && event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.max(5, Math.round((event.loaded / event.total) * 100)));
        options.onProgress(pct);
      }
    };

    xhr.onerror = () => {
      reject(new Error(`Network error while uploading "${file.name}". Please try again.`));
    };

    xhr.ontimeout = () => {
      reject(new Error(`Upload timed out for "${file.name}". Please try again on a stable connection.`));
    };

    xhr.onload = () => {
      let parsed: CloudinaryUploadJsonResponse = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as CloudinaryUploadJsonResponse;
      } catch {
        parsed = {};
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const rawErr = parsed.error?.message || '';
        const isInvalidSig = rawErr.toLowerCase().includes('invalid signature');
        if (isInvalidSig) {
          const match = /String to sign - '([^']*)'/i.exec(rawErr);
          const cloudinaryStringToSign = match ? match[1] : null;
          const paramsMatch =
            cloudinaryStringToSign !== null
              ? cloudinaryStringToSign === sentStringToSign
              : null;

          // Safe credential-free diagnostic log (no api_key, api_secret, signature, or tokens)
          console.error('[cloudinary/upload] Invalid Signature diagnostic:', {
            cloudName: signData.cloudName,
            httpStatus: xhr.status,
            sentSignedKeys: Object.keys(sentSignedParams).sort(),
            hasBackendUploadParams: Boolean(signData.uploadParams),
            paramsMatch,
            sentStringToSign,
            cloudinaryStringToSign,
          });

          const diagnosticHint =
            paramsMatch === false
              ? ' Signed parameters did not match what Cloudinary received — check that the latest Vercel deployment is live.'
              : paramsMatch === true
                ? ' Signed parameters matched exactly, which indicates CLOUDINARY_API_SECRET does not match CLOUDINARY_API_KEY / CLOUDINARY_CLOUD_NAME in Vercel.'
                : '';

          reject(
            new Error(
              `Cloudinary rejected the upload signature.${diagnosticHint} Verify CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in Vercel and redeploy.`
            )
          );
          return;
        }
        reject(new Error(rawErr || `Failed to upload "${file.name}" (HTTP ${xhr.status}).`));
        return;
      }

      if (
        typeof parsed.secure_url !== 'string' ||
        !parsed.secure_url.startsWith('https://') ||
        typeof parsed.public_id !== 'string' ||
        !parsed.public_id
      ) {
        reject(new Error(`Cloudinary did not return a valid image URL for "${file.name}".`));
        return;
      }

      if (options.onProgress) {
        options.onProgress(100);
      }

      resolve({
        secure_url: parsed.secure_url,
        public_id: parsed.public_id,
      });
    };

    xhr.send(formData);
  });
}

export async function deleteCloudinaryImage(publicId: string): Promise<boolean> {
  const trimmed = (publicId || '').trim();
  if (!trimmed || !trimmed.startsWith('agrimart/')) {
    return false;
  }

  try {
    const idToken = await getBearerToken();
    const resp = await fetch('/api/cloudinary/delete', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ publicId: trimmed }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}
