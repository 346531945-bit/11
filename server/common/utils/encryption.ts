import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16;
const KEY_LENGTH = 32;

/**
 * 从环境变量获取加密密钥。
 * 未设置时返回 null，表示降级为明文存储（向后兼容）。
 */
function getEncryptionKey(): Buffer | null {
  const key = process.env.API_KEY_ENCRYPTION_KEY;
  if (!key || !key.trim()) return null;
  // 使用 scrypt 派生 32 字节密钥
  return scryptSync(key.trim(), 'api-config-salt', KEY_LENGTH);
}

/**
 * 判断字符串是否为已加密格式（enc:v1:base64(iv):base64(ciphertext)）。
 */
export function isEncrypted(value: string): boolean {
  if (!value) return false;
  return value.startsWith('enc:v1:');
}

/**
 * AES-256-CBC 加密。
 * 无密钥时返回明文（向后兼容降级）。
 */
export function encrypt(plaintext: string): string {
  if (!plaintext) return plaintext;
  const key = getEncryptionKey();
  if (!key) return plaintext; // 降级：明文

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return `enc:v1:${iv.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * AES-256-CBC 解密。
 * - 未加密（无前缀）：直接返回原文
 * - 已加密但无密钥：抛出异常（无法解密）
 * - 已加密且有密钥：解密后返回明文
 */
export function decrypt(ciphertext: string): string {
  if (!ciphertext) return ciphertext;
  if (!isEncrypted(ciphertext)) return ciphertext; // 明文，直接返回

  const key = getEncryptionKey();
  if (!key) {
    throw new Error('检测到已加密的 API Key，但未配置加密密钥（API_KEY_ENCRYPTION_KEY），无法解密');
  }

  const parts = ciphertext.split(':');
  if (parts.length !== 4) {
    throw new Error('加密数据格式错误');
  }
  const iv = Buffer.from(parts[2], 'base64');
  const encrypted = Buffer.from(parts[3], 'base64');

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * 安全解密：失败时返回空字符串而非抛出，用于列表/批量读取等容错场景。
 */
export function safeDecrypt(ciphertext: string): string {
  try {
    return decrypt(ciphertext);
  } catch {
    return '';
  }
}
