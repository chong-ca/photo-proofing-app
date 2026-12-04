import argon2 from 'argon2';

export function hashSecret(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id });
}

export async function verifySecret(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    // Hash hỏng trong DB thì coi như sai mật khẩu, không để lộ lỗi 500.
    return false;
  }
}

// Email không tồn tại vẫn chạy verify với hash giả, để thời gian phản hồi không lộ
// email nào đã đăng ký.
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashSecret('dummy-password-for-timing');
  return dummyHash;
}
