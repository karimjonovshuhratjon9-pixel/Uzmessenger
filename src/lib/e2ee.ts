// Browser Web Crypto E2EE Engine (ECDH P-256 + ECDSA P-256 + AES-GCM-256)
// Private keys stay in browser IndexedDB/localStorage and NEVER leave the client.

export interface LocalKeyBundle {
  identityPublicJwk: string;
  identityPrivateJwk: string;
  ecdhPublicJwk: string;
  ecdhPrivateJwk: string;
  fingerprint: string;
  createdAt: string;
}

const STORAGE_KEY_PREFIX = 'uzm_e2ee_bundle_v1_';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function computeKeyFingerprint(publicJwkString: string): Promise<string> {
  const data = new TextEncoder().encode(publicJwkString);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = toHex(digest).toUpperCase();
  return hex.match(/.{1,4}/g)?.slice(0, 8).join(' ') || hex.slice(0, 32);
}

export async function getOrCreateLocalKeyBundle(userId: number): Promise<LocalKeyBundle> {
  const key = `${STORAGE_KEY_PREFIX}${userId}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalKeyBundle;
      if (parsed.ecdhPrivateJwk && parsed.ecdhPublicJwk && parsed.fingerprint) {
        return parsed;
      }
    }
  } catch {
    // Regenerate on corrupt local store
  }
  return rotateLocalKeyBundle(userId);
}

export async function rotateLocalKeyBundle(userId: number): Promise<LocalKeyBundle> {
  const identityPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const ecdhPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits'],
  );

  const identityPublicJwk = JSON.stringify(
    await crypto.subtle.exportKey('jwk', identityPair.publicKey),
  );
  const identityPrivateJwk = JSON.stringify(
    await crypto.subtle.exportKey('jwk', identityPair.privateKey),
  );
  const ecdhPublicJwk = JSON.stringify(
    await crypto.subtle.exportKey('jwk', ecdhPair.publicKey),
  );
  const ecdhPrivateJwk = JSON.stringify(
    await crypto.subtle.exportKey('jwk', ecdhPair.privateKey),
  );
  const fingerprint = await computeKeyFingerprint(ecdhPublicJwk);

  const bundle: LocalKeyBundle = {
    identityPublicJwk,
    identityPrivateJwk,
    ecdhPublicJwk,
    ecdhPrivateJwk,
    fingerprint,
    createdAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, JSON.stringify(bundle));
  } catch {
    // Ignore quota failures
  }
  return bundle;
}

async function deriveSharedAesKey(
  myPrivateJwkString: string,
  peerPublicJwkString: string,
): Promise<CryptoKey> {
  const myPriv = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(myPrivateJwkString),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey'],
  );
  const peerPub = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(peerPublicJwkString),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPub },
    myPriv,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptE2eeMessage(
  plaintext: string,
  myBundle: LocalKeyBundle,
  peerPublicJwkString: string,
): Promise<string> {
  const aesKey = await deriveSharedAesKey(myBundle.ecdhPrivateJwk, peerPublicJwkString);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);

  return JSON.stringify({
    v: 1,
    alg: 'ECDH-P256-AES-GCM-256',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipher)),
    senderPub: myBundle.ecdhPublicJwk,
  });
}

export async function decryptE2eeMessage(
  envelopeText: string,
  myBundle: LocalKeyBundle,
  fallbackPeerPublicJwk?: string,
): Promise<{ text: string; decrypted: boolean }> {
  try {
    const parsed = JSON.parse(envelopeText);
    if (!parsed || parsed.v !== 1 || !parsed.iv || !parsed.ct) {
      return { text: envelopeText, decrypted: false };
    }
    const pubToUse =
      parsed.senderPub && parsed.senderPub !== myBundle.ecdhPublicJwk
        ? parsed.senderPub
        : fallbackPeerPublicJwk || parsed.senderPub;

    if (!pubToUse) {
      return { text: 'Shifrlangan xabar (kalit kutilmoqda)', decrypted: false };
    }

    const aesKey = await deriveSharedAesKey(myBundle.ecdhPrivateJwk, pubToUse);
    const iv = base64ToBytes(parsed.iv);
    const ct = base64ToBytes(parsed.ct);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
    return { text: new TextDecoder().decode(plain), decrypted: true };
  } catch {
    return { text: 'Shifrlangan xabar (ushbu qurilmada kalit mos emas)', decrypted: false };
  }
}

export async function computeSharedSafetyNumber(
  fpA: string,
  fpB: string,
): Promise<string> {
  const sorted = [fpA, fpB].sort().join(':');
  return computeKeyFingerprint(sorted);
}
