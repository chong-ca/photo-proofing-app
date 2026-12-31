import { Inject, Injectable } from '@nestjs/common';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  NotFound,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import { ENV, type Env } from '../config/env.js';
import { PresignCache } from './presign-cache.js';

const UPLOAD_URL_TTL_SECONDS = 15 * 60;
// Ký theo mốc đầu ngày (UTC) để mọi lần gọi trong cùng ngày trả cùng một URL: trình duyệt dùng lại cache ảnh
// suốt buổi chọn ảnh thay vì tải lại cả album mỗi giờ. Hạn 48 giờ nên URL nhận lúc cuối ngày vẫn còn dùng được ít nhất 24 giờ.
const READ_URL_WINDOW_MS = 24 * 60 * 60 * 1000;
const READ_URL_TTL_SECONDS = 48 * 60 * 60;
// Mỗi key chỉ được ghi một lần (thumbnail theo id ảnh, logo theo uuid) nên nội dung sau một URL không đổi.
// `private`: URL là quyền truy cập của riêng người xem, proxy dùng chung không được giữ lại.
const READ_CACHE_CONTROL = `private, max-age=${READ_URL_WINDOW_MS / 1000}, immutable`;
// Mỗi URL khoảng 700 byte: 30.000 URL chiếm chừng 20MB.
const READ_URL_CACHE_ENTRIES = 30_000;
// Link tải file gốc chỉ cần sống đủ để trình duyệt đi theo lệnh chuyển hướng.
const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly readUrls = new PresignCache(READ_URL_CACHE_ENTRIES);

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      region: env.S3_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT, forcePathStyle: env.S3_URL_STYLE !== 'virtual' } : {}),
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
      // Mặc định SDK nhúng checksum CRC32 của body rỗng vào presigned URL, nên mọi file thật
      // trình duyệt PUT lên đều bị từ chối (BadDigest).
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async checkAvailability(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), { abortSignal: AbortSignal.timeout(3_000) });
  }

  // Chỉ dùng ở dev/test: bucket prod được tạo bằng hạ tầng, không do app tự tạo.
  async ensureBucket(allowedOrigins: string[]): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }
    await this.configureCors(allowedOrigins);
  }

  async configureCors(allowedOrigins: string[]): Promise<void> {
    // Trình duyệt PUT thẳng lên S3 bằng presigned URL nên bucket cần CORS cho origin của web.
    await this.client.send(
      new PutBucketCorsCommand({
        Bucket: this.bucket,
        CORSConfiguration: {
          CORSRules: [
            { AllowedOrigins: allowedOrigins, AllowedMethods: ['PUT', 'GET'], AllowedHeaders: ['*'], MaxAgeSeconds: 3600 },
          ],
        },
      }),
    );
  }

  /** Dung lượng nằm trong chữ ký để kho từ chối file khác mức client đã khai, trước khi file chiếm chỗ. */
  presignPut(key: string, contentType: string, sizeBytes: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: sizeBytes }),
      { expiresIn: UPLOAD_URL_TTL_SECONDS },
    );
  }

  /** URL xem ảnh (thumbnail, logo): ổn định trong ngày và cho trình duyệt cache. Chỉ dùng cho key không bao giờ bị ghi đè. */
  async presignGet(key: string): Promise<string> {
    const window = Math.floor(Date.now() / READ_URL_WINDOW_MS);
    const remembered = this.readUrls.get(window, key);
    if (remembered) return remembered;
    const url = await getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseCacheControl: READ_CACHE_CONTROL }),
      { expiresIn: READ_URL_TTL_SECONDS, signingDate: new Date(window * READ_URL_WINDOW_MS) },
    );
    this.readUrls.set(window, key, url);
    return url;
  }

  /** URL ngắn hạn để trình duyệt tải thẳng file từ kho về máy với tên file cho trước, không đi vòng qua API. */
  presignDownload(key: string, contentDisposition: string, contentType: string): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: contentDisposition,
        ResponseContentType: contentType,
      }),
      { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
    );
  }

  /** null khi object không tồn tại. */
  async headSize(key: string, abortSignal?: AbortSignal): Promise<number | null> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
        abortSignal ? { abortSignal } : undefined,
      );
      return res.ContentLength ?? 0;
    } catch (err) {
      if (err instanceof NotFound || err instanceof NoSuchKey) return null;
      throw err;
    }
  }

  async getBytes(key: string, abortSignal?: AbortSignal): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      abortSignal ? { abortSignal } : undefined,
    );
    if (!res.Body) throw new Error(`Object rỗng: ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async getStream(key: string): Promise<Readable> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!(res.Body instanceof Readable)) throw new Error(`Không đọc được stream: ${key}`);
    return res.Body;
  }

  async put(key: string, body: Buffer, contentType: string, abortSignal?: AbortSignal): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
      abortSignal ? { abortSignal } : undefined,
    );
  }

  async deleteKeys(keys: string[], abortSignal?: AbortSignal): Promise<void> {
    // DeleteObjects nhận tối đa 1000 key mỗi lần.
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000);
      const result = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
        }),
        abortSignal ? { abortSignal } : undefined,
      );
      const errors = result.Errors ?? [];
      if (errors.length > 0) {
        const first = errors[0];
        throw new Error(`S3 không xoá được ${errors.length} object (${first?.Key}: ${first?.Code})`);
      }
    }
  }

  async listObjects(prefix: string, continuationToken?: string) {
    const page = await this.client.send(new ListObjectsV2Command({
      Bucket: this.bucket, Prefix: prefix, ContinuationToken: continuationToken,
    }), { abortSignal: AbortSignal.timeout(30_000) });
    if (page.IsTruncated && !page.NextContinuationToken) {
      throw new Error(`S3 thiếu token phân trang cho ${prefix}`);
    }
    return {
      objects: (page.Contents ?? []).flatMap(({ Key, LastModified }) =>
        Key && LastModified ? [{ key: Key, lastModified: LastModified }] : []),
      nextToken: page.NextContinuationToken,
    };
  }

  async deletePrefix(prefix: string): Promise<void> {
    // Đọc lại từ đầu sau mỗi lượt xoá để xác nhận prefix đã rỗng, kể cả khi hai job cùng dọn.
    for (;;) {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix }),
      );
      const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [o.Key] : []));
      if (keys.length === 0) return;
      await this.deleteKeys(keys);
    }
  }
}
