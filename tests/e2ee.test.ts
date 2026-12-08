import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeKeyFingerprint,
  computeSharedSafetyNumber,
  decryptE2eeMessage,
  encryptE2eeMessage,
  getOrCreateLocalKeyBundle,
  rotateLocalKeyBundle,
} from '../src/lib/e2ee';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    },
  });
}

describe('Web Crypto E2EE Engine (ECDH P-256 + AES-GCM-256)', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('generates, persists, and rotates local key bundles cleanly', async () => {
    const bundle1 = await getOrCreateLocalKeyBundle(101);
    const bundle1Again = await getOrCreateLocalKeyBundle(101);
    expect(bundle1.fingerprint).toBe(bundle1Again.fingerprint);
    expect(bundle1.fingerprint.split(' ').length).toBe(8);

    const rotated = await rotateLocalKeyBundle(101);
    expect(rotated.ecdhPublicJwk).not.toBe(bundle1.ecdhPublicJwk);
    expect(rotated.fingerprint).not.toBe(bundle1.fingerprint);
  });

  it('computes symmetric shared safety numbers regardless of participant order', async () => {
    const fpA = await computeKeyFingerprint('public-jwk-alice');
    const fpB = await computeKeyFingerprint('public-jwk-bob');
    const safetyAB = await computeSharedSafetyNumber(fpA, fpB);
    const safetyBA = await computeSharedSafetyNumber(fpB, fpA);
    expect(safetyAB).toBe(safetyBA);
  });

  it('encrypts and decrypts E2EE envelopes between Alice and Bob while failing for Eve', async () => {
    const alice = await rotateLocalKeyBundle(1);
    const bob = await rotateLocalKeyBundle(2);
    const eve = await rotateLocalKeyBundle(3);

    const secretText = 'Maxfiy xabar: UzMessenger E2EE sinovi #42';
    const envelope = await encryptE2eeMessage(secretText, alice, bob.ecdhPublicJwk);

    expect(envelope).not.toContain('Maxfiy xabar');
    const parsed = JSON.parse(envelope);
    expect(parsed.v).toBe(1);
    expect(parsed.alg).toBe('ECDH-P256-AES-GCM-256');

    const bobResult = await decryptE2eeMessage(envelope, bob, alice.ecdhPublicJwk);
    expect(bobResult.decrypted).toBe(true);
    expect(bobResult.text).toBe(secretText);

    // Sender can also read own encrypted message when peer key is passed as fallback
    const aliceResult = await decryptE2eeMessage(envelope, alice, bob.ecdhPublicJwk);
    expect(aliceResult.decrypted).toBe(true);
    expect(aliceResult.text).toBe(secretText);

    // Eve cannot decrypt without Alice or Bob private ECDH keys
    const eveResult = await decryptE2eeMessage(envelope, eve, alice.ecdhPublicJwk);
    expect(eveResult.decrypted).toBe(false);
    expect(eveResult.text).not.toBe(secretText);
  });
});
