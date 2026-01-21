// lib/crypto.ts
import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";

/**
 * 🗝️ Generate a new public/secret key pair for a user.
 * The public key is shared and stored in Supabase.
 * The secret key is stored locally (NEVER sent to server).
 */
export function generateKeys() {
  const keyPair = nacl.box.keyPair();
  return {
    publicKey: naclUtil.encodeBase64(keyPair.publicKey),
    secretKey: naclUtil.encodeBase64(keyPair.secretKey),
  };
}

/**
 * 🔒 Encrypt a message using:
 *  - recipient's public key
 *  - sender's secret key
 *
 * Returns: { nonce, message }
 */
export function encryptMessage(
  message: string,
  recipientPublicKey: string,
  senderSecretKey: string
) {
  try {
    const nonce = nacl.randomBytes(nacl.box.nonceLength);
    const messageUint8 = naclUtil.decodeUTF8(message);
    const recipientPublicKeyUint8 = naclUtil.decodeBase64(recipientPublicKey);
    const senderSecretKeyUint8 = naclUtil.decodeBase64(senderSecretKey);

    const encrypted = nacl.box(
      messageUint8,
      nonce,
      recipientPublicKeyUint8,
      senderSecretKeyUint8
    );

    return {
      nonce: naclUtil.encodeBase64(nonce),
      message: naclUtil.encodeBase64(encrypted),
    };
  } catch (err) {
    console.error("Encryption failed:", err);
    throw err;
  }
}

/**
 * 🔓 Decrypt a message using:
 *  - sender's public key
 *  - recipient's secret key
 *
 * Returns: plain text string if successful.
 */
export function decryptMessage(
  encryptedObj: { nonce: string; message: string },
  senderPublicKey: string,
  recipientSecretKey: string
) {
  try {
    const nonce = naclUtil.decodeBase64(encryptedObj.nonce);
    const message = naclUtil.decodeBase64(encryptedObj.message);
    const senderPublicKeyUint8 = naclUtil.decodeBase64(senderPublicKey);
    const recipientSecretKeyUint8 = naclUtil.decodeBase64(recipientSecretKey);

    const decrypted = nacl.box.open(
      message,
      nonce,
      senderPublicKeyUint8,
      recipientSecretKeyUint8
    );

    if (!decrypted) {
      console.warn("Decryption failed for this message.");
      return "[Unable to decrypt message]";
    }

    return naclUtil.encodeUTF8(decrypted);
  } catch (err) {
    console.error("Decryption error:", err);
    return "[Error decrypting message]";
  }
}
