import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { makeSafeId, createNotification } from './marketplaceService';
import type { FarmerMessage } from '../types';

export function buildThreadId(customerId: string, farmerId: string, productId?: string): string {
  const scope = productId ? productId.slice(0, 24) : 'general';
  return `msg_${customerId.slice(0, 18)}_${farmerId.slice(0, 18)}_${scope}`.replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
}

export async function sendFarmerMessage(params: {
  threadId: string;
  customerId: string;
  customerName: string;
  farmerId: string;
  farmerName: string;
  productId?: string;
  productName?: string;
  orderId?: string;
  senderId: string;
  senderRole: 'customer' | 'farmer';
  text: string;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, 1200);
  if (!cleanText) throw new Error('Message cannot be empty.');
  const id = makeSafeId('msg');
  const payload: Record<string, unknown> = {
    threadId: params.threadId.slice(0, 128),
    customerId: params.customerId,
    customerName: params.customerName.slice(0, 120),
    farmerId: params.farmerId,
    farmerName: params.farmerName.slice(0, 120),
    senderId: params.senderId,
    senderRole: params.senderRole,
    text: cleanText,
    readByCustomer: params.senderRole === 'customer',
    readByFarmer: params.senderRole === 'farmer',
    createdAt: serverTimestamp(),
  };
  if (params.productId) payload.productId = params.productId.slice(0, 128);
  if (params.productName) payload.productName = params.productName.slice(0, 140);
  if (params.orderId) payload.orderId = params.orderId.slice(0, 128);

  await setDoc(doc(db, 'messages', id), payload);

  const recipientId = params.senderRole === 'customer' ? params.farmerId : params.customerId;
  const senderLabel =
    params.senderRole === 'customer' ? params.customerName : params.farmerName;
  await createNotification(
    recipientId,
    params.senderRole === 'customer' ? 'New customer message' : 'New reply from farmer',
    `${senderLabel}: ${cleanText.slice(0, 120)}`,
    'message'
  );
}

export function subscribeThreadMessages(
  threadId: string,
  onData: (messages: FarmerMessage[]) => void,
  participant?: { field: 'customerId' | 'farmerId'; uid: string }
): Unsubscribe {
  const q = participant
    ? query(
        collection(db, 'messages'),
        where(participant.field, '==', participant.uid),
        where('threadId', '==', threadId)
      )
    : query(collection(db, 'messages'), where('threadId', '==', threadId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FarmerMessage, 'id'>) }))
        .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      console.warn('Thread subscription warning:', err.message);
      onData([]);
    }
  );
}

export function subscribeUserMessages(
  userId: string,
  role: 'customer' | 'farmer',
  onData: (messages: FarmerMessage[]) => void
): Unsubscribe {
  const field = role === 'customer' ? 'customerId' : 'farmerId';
  const q = query(collection(db, 'messages'), where(field, '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FarmerMessage, 'id'>) }))
        .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      console.warn('Messages subscription warning:', err.message);
      onData([]);
    }
  );
}

export async function markThreadMessagesRead(
  messages: FarmerMessage[],
  readerRole: 'customer' | 'farmer'
): Promise<void> {
  const unread = messages.filter((m) =>
    readerRole === 'customer' ? !m.readByCustomer : !m.readByFarmer
  );
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const m of unread.slice(0, 40)) {
      batch.update(
        doc(db, 'messages', m.id),
        readerRole === 'customer' ? { readByCustomer: true } : { readByFarmer: true }
      );
    }
    await batch.commit();
  } catch {
    // Fallback single updates if batch fails
    for (const m of unread.slice(0, 10)) {
      await updateDoc(
        doc(db, 'messages', m.id),
        readerRole === 'customer' ? { readByCustomer: true } : { readByFarmer: true }
      ).catch(() => {});
    }
  }
}
