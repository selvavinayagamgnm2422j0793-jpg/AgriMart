import crypto from 'node:crypto';
import fs from 'node:fs';

interface ServiceAccountJson {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface ServerDeleteUserResult {
  ok: boolean;
  targetUid: string;
  role: string;
  archivedProducts: number;
  deletedFromAuth: boolean;
  deletedFromFirestore: boolean;
  via: 'server_admin_rest';
}

export class AdminDeleteHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_PROJECT_ID = 'tangential-yew-pdrm3';
const DEFAULT_DATABASE_ID = 'ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c';

function loadServiceAccount(): ServiceAccountJson | null {
  const inline = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  const credPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();

  try {
    let raw = '';
    if (inline) {
      raw = inline.startsWith('{')
        ? inline
        : Buffer.from(inline, 'base64').toString('utf8');
    } else if (credPath && fs.existsSync(credPath)) {
      raw = fs.readFileSync(credPath, 'utf8');
    } else {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<ServiceAccountJson>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      console.error('[admin-delete] Service account JSON is missing required fields.');
      return null;
    }
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      private_key: parsed.private_key.replace(/\\n/g, '\n'),
      token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
    };
  } catch (err) {
    console.error('[admin-delete] Failed to parse service account configuration:', err instanceof Error ? err.message : 'invalid JSON');
    return null;
  }
}

export function isServiceAccountConfigured(): boolean {
  return loadServiceAccount() !== null;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(sa: ServiceAccountJson): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope:
        'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const resp = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    console.error('[admin-delete] OAuth token exchange failed:', resp.status, errText.slice(0, 200));
    throw new AdminDeleteHttpError(502, 'Could not authenticate server credentials with Google IAM.');
  }
  const data = (await resp.json()) as { access_token: string; expires_in?: number };
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return data.access_token;
}

interface FirestoreDoc {
  name: string;
  fields?: Record<string, Record<string, unknown>>;
}

function getStringField(doc: FirestoreDoc | null, key: string): string {
  const val = doc?.fields?.[key]?.stringValue;
  return typeof val === 'string' ? val : '';
}

function makeFirestoreBase(projectId: string, databaseId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

async function fsGet(base: string, token: string, docPath: string): Promise<FirestoreDoc | null> {
  const resp = await fetch(`${base}/${docPath}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    console.error('[admin-delete] Firestore GET failed:', docPath, resp.status);
    throw new AdminDeleteHttpError(502, 'Failed to read account records from Firestore.');
  }
  return (await resp.json()) as FirestoreDoc;
}

async function fsQueryEquals(
  base: string,
  token: string,
  collectionId: string,
  fieldPath: string,
  value: string
): Promise<FirestoreDoc[]> {
  const resp = await fetch(`${base}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit: 500,
      },
    }),
  });
  if (!resp.ok) {
    console.error('[admin-delete] Firestore QUERY failed:', collectionId, fieldPath, resp.status);
    throw new AdminDeleteHttpError(502, `Failed to verify related ${collectionId} records.`);
  }
  const rows = (await resp.json()) as Array<{ document?: FirestoreDoc }>;
  return rows.map((r) => r.document).filter((d): d is FirestoreDoc => Boolean(d));
}

async function fsDeleteName(token: string, fullDocName: string): Promise<void> {
  const resp = await fetch(`https://firestore.googleapis.com/v1/${fullDocName}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.ok || resp.status === 404) return;
  console.error('[admin-delete] Firestore DELETE failed:', resp.status);
  throw new AdminDeleteHttpError(502, 'Failed to delete one or more Firestore account records.');
}

async function fsDeletePath(base: string, token: string, docPath: string): Promise<void> {
  const resp = await fetch(`${base}/${docPath}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.ok || resp.status === 404) return;
  console.error('[admin-delete] Firestore DELETE failed:', docPath, resp.status);
  throw new AdminDeleteHttpError(502, `Failed to delete ${docPath}.`);
}

async function fsPatchName(
  token: string,
  fullDocName: string,
  fields: Record<string, Record<string, unknown>>,
  updateMask: string[]
): Promise<void> {
  const qs = updateMask.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
  const resp = await fetch(`https://firestore.googleapis.com/v1/${fullDocName}?${qs}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
  if (!resp.ok && resp.status !== 404) {
    console.error('[admin-delete] Firestore PATCH failed:', resp.status);
    throw new AdminDeleteHttpError(502, 'Failed to update archived marketplace records.');
  }
}

async function fsCreateAuditLog(
  base: string,
  token: string,
  fields: Record<string, Record<string, unknown>>
): Promise<void> {
  const resp = await fetch(`${base}/auditLogs`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
  if (!resp.ok) {
    console.error('[admin-delete] Audit log write warning:', resp.status);
  }
}

export async function deleteUserAccountWithServiceAccount(params: {
  callerUid: string;
  callerEmail: string;
  targetUid: string;
  reason: string;
}): Promise<ServerDeleteUserResult> {
  const sa = loadServiceAccount();
  if (!sa) {
    throw new AdminDeleteHttpError(
      503,
      'Permanent deletion backend is not configured yet. Deploy Cloud Function "adminDeleteUserAccount" (Blaze plan) or add FIREBASE_SERVICE_ACCOUNT_JSON to the server environment (Spark-compatible). No account data was deleted.'
    );
  }

  const projectId = sa.project_id || DEFAULT_PROJECT_ID;
  const databaseId = process.env.FIREBASE_DATABASE_ID || DEFAULT_DATABASE_ID;
  const base = makeFirestoreBase(projectId, databaseId);
  const accessToken = await getGoogleAccessToken(sa);

  // 1. Verify caller is an active Administrator strictly from the named Firestore database
  const [callerAdminDoc, callerUserDoc] = await Promise.all([
    fsGet(base, accessToken, `admins/${encodeURIComponent(params.callerUid)}`),
    fsGet(base, accessToken, `users/${encodeURIComponent(params.callerUid)}`),
  ]);
  const callerIsAdmin =
    Boolean(callerAdminDoc) || getStringField(callerUserDoc, 'role') === 'admin';
  if (!callerIsAdmin) {
    throw new AdminDeleteHttpError(403, 'Administrator privileges are required to delete accounts.');
  }

  const { targetUid, reason } = params;
  if (targetUid === params.callerUid) {
    throw new AdminDeleteHttpError(409, 'Administrators cannot delete their own account.');
  }

  // 2. Fetch target docs strictly by exact Firebase UID (handles duplicate email profiles safely)
  const [targetAdminDoc, targetUserDoc, targetFarmerDoc, targetPartnerDoc] = await Promise.all([
    fsGet(base, accessToken, `admins/${encodeURIComponent(targetUid)}`),
    fsGet(base, accessToken, `users/${encodeURIComponent(targetUid)}`),
    fsGet(base, accessToken, `farmerProfiles/${encodeURIComponent(targetUid)}`),
    fsGet(base, accessToken, `deliveryPartners/${encodeURIComponent(targetUid)}`),
  ]);

  if (targetAdminDoc || getStringField(targetUserDoc, 'role') === 'admin') {
    throw new AdminDeleteHttpError(409, 'Administrator accounts are protected and cannot be deleted.');
  }

  const targetRole =
    getStringField(targetUserDoc, 'role') ||
    (targetFarmerDoc ? 'farmer' : targetPartnerDoc ? 'delivery' : 'customer');
  const targetEmail = getStringField(targetUserDoc, 'email');
  const targetName = getStringField(targetUserDoc, 'fullName') || targetUid;

  // 3. Farmer obligation checks (safe even if farmerProfiles sub-doc is missing)
  if (targetRole === 'farmer' || Boolean(targetFarmerDoc)) {
    const [sellerOrders, payouts, farmerDelivs] = await Promise.all([
      fsQueryEquals(base, accessToken, 'sellerOrders', 'sellerId', targetUid),
      fsQueryEquals(base, accessToken, 'payouts', 'sellerId', targetUid),
      fsQueryEquals(base, accessToken, 'deliveryRequests', 'sellerId', targetUid),
    ]);
    const unresolvedOrders = sellerOrders.filter((d) => {
      const st = getStringField(d, 'status');
      return st !== 'Delivered' && st !== 'Cancelled' && st !== 'Refunded';
    });
    const unresolvedPayouts = payouts.filter((d) => {
      const st = getStringField(d, 'status');
      return st === 'pending' || st === 'processing';
    });
    const openDeliveries = farmerDelivs.filter((d) => {
      const st = getStringField(d, 'status');
      return st !== 'delivered' && st !== 'cancelled';
    });
    if (unresolvedOrders.length > 0 || unresolvedPayouts.length > 0 || openDeliveries.length > 0) {
      throw new AdminDeleteHttpError(
        409,
        `Cannot delete farmer while obligations remain: ${unresolvedOrders.length} unresolved order(s), ${unresolvedPayouts.length} pending payout(s), ${openDeliveries.length} active delivery request(s).`
      );
    }
  }

  // 4. Delivery partner active assignment check
  if (targetRole === 'delivery' || Boolean(targetPartnerDoc)) {
    const assigned = await fsQueryEquals(
      base,
      accessToken,
      'deliveryRequests',
      'assignedPartnerId',
      targetUid
    );
    const openAssigned = assigned.filter((d) => {
      const st = getStringField(d, 'status');
      return st !== 'delivered' && st !== 'cancelled';
    });
    if (openAssigned.length > 0) {
      throw new AdminDeleteHttpError(
        409,
        `Cannot delete delivery partner while ${openAssigned.length} active delivery assignment(s) remain open.`
      );
    }
  }

  // 5. Revoke tokens & delete Firebase Auth account FIRST (retry-safe on USER_NOT_FOUND)
  // Doing Auth deletion before Firestore cleanup guarantees a transient Auth error
  // never leaves an orphaned Auth email with a missing Firestore profile.
  const idBase = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}`;
  await fetch(`${idBase}/accounts:update`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      localId: targetUid,
      validSince: String(Math.floor(Date.now() / 1000)),
    }),
  }).catch(() => undefined);

  const delAuthResp = await fetch(`${idBase}/accounts:delete`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ localId: targetUid }),
  });

  if (!delAuthResp.ok) {
    const body = (await delAuthResp.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const errCode = body.error?.message || '';
    if (errCode !== 'USER_NOT_FOUND') {
      console.error('[admin-delete] Auth delete failed:', { targetUid, projectId, status: delAuthResp.status, errCode });
      throw new AdminDeleteHttpError(
        502,
        'Firebase Authentication deletion failed before removing Firestore records. No account data was deleted; retry deletion to complete cleanly.'
      );
    }
  }

  const nowIso = new Date().toISOString();

  // 6. Archive farmer products & disable store (safe when sub-docs are missing)
  let archivedProducts = 0;
  if (targetRole === 'farmer' || Boolean(targetFarmerDoc)) {
    const prods = await fsQueryEquals(base, accessToken, 'products', 'sellerId', targetUid);
    for (const p of prods) {
      await fsPatchName(
        accessToken,
        p.name,
        {
          status: { stringValue: 'archived' },
          stock: { integerValue: '0' },
          deliveryAvailable: { booleanValue: false },
          updatedAt: { timestampValue: nowIso },
        },
        ['status', 'stock', 'deliveryAvailable', 'updatedAt']
      );
      archivedProducts += 1;
    }

    const storeDoc = await fsGet(base, accessToken, `stores/${encodeURIComponent(targetUid)}`);
    if (storeDoc) {
      await fsPatchName(
        accessToken,
        storeDoc.name,
        {
          approved: { booleanValue: false },
          productCount: { integerValue: '0' },
          updatedAt: { timestampValue: nowIso },
        },
        ['approved', 'productCount', 'updatedAt']
      );
    }
    if (targetFarmerDoc) {
      await fsDeleteName(accessToken, targetFarmerDoc.name);
    }
  }

  // 7. Delete delivery partner profile (clears fcmTokens)
  if (targetPartnerDoc) {
    await fsDeleteName(accessToken, targetPartnerDoc.name);
  }

  // 8. Delete personal transient collections (preserves orders, invoices, payments, payouts)
  const [addresses, notifications] = await Promise.all([
    fsQueryEquals(base, accessToken, 'addresses', 'userId', targetUid),
    fsQueryEquals(base, accessToken, 'notifications', 'userId', targetUid),
  ]);
  await Promise.all([
    fsDeletePath(base, accessToken, `carts/${encodeURIComponent(targetUid)}`),
    fsDeletePath(base, accessToken, `wishlists/${encodeURIComponent(targetUid)}`),
    ...addresses.map((d) => fsDeleteName(accessToken, d.name)),
    ...notifications.map((d) => fsDeleteName(accessToken, d.name)),
  ]);

  // 9. Delete Firestore user profile
  if (targetUserDoc) {
    await fsDeleteName(accessToken, targetUserDoc.name);
  }

  // 10. Write immutable audit log
  await fsCreateAuditLog(base, accessToken, {
    actorUid: { stringValue: params.callerUid },
    actorEmail: { stringValue: params.callerEmail || 'admin' },
    action: { stringValue: 'delete_user' },
    entityType: { stringValue: 'users' },
    entityId: { stringValue: targetUid },
    summary: {
      stringValue: `Permanently deleted ${targetRole} account "${targetName}" (${targetEmail || targetUid}). Reason: ${reason}. Archived products: ${archivedProducts}. Orders & financial records preserved.`,
    },
    createdAt: { timestampValue: nowIso },
  });

  console.info('[admin-delete] Completed:', { projectId, databaseId, targetUid, targetRole, archivedProducts });

  return {
    ok: true,
    targetUid,
    role: targetRole,
    archivedProducts,
    deletedFromAuth: true,
    deletedFromFirestore: true,
    via: 'server_admin_rest',
  };
}

/**
 * Checks whether the given UID has an admin `delete_user` entry in immutable auditLogs.
 * Returns { configured: false, deletedByAdmin: false } when no service account is set.
 */
export async function wasUidDeletedByAdmin(
  uid: string
): Promise<{ configured: boolean; deletedByAdmin: boolean }> {
  const sa = loadServiceAccount();
  if (!sa) return { configured: false, deletedByAdmin: false };
  const projectId = sa.project_id || process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  const databaseId = process.env.FIREBASE_DATABASE_ID || DEFAULT_DATABASE_ID;
  const base = makeFirestoreBase(projectId, databaseId);
  try {
    const accessToken = await getGoogleAccessToken(sa);
    const logs = await fsQueryEquals(base, accessToken, 'auditLogs', 'entityId', uid);
    const deleted = logs.some((doc) => getStringField(doc, 'action') === 'delete_user');
    return { configured: true, deletedByAdmin: deleted };
  } catch {
    return { configured: true, deletedByAdmin: false };
  }
}
