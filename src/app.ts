import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import sharp from "sharp";
import type { S3Event } from "aws-lambda";
import type { Readable } from "node:stream";

const mainBucket = process.env["BUCKET_NAME"];
if (!mainBucket) throw new Error("Main Bucket not set.");

const s3 = new S3Client({ region: "ap-south-1" });

export const lambdaFunction = async (event: S3Event) => {
  const objectKey = decodeURIComponent(
    event.Records[0]?.s3?.object?.key?.replace(/\+/g, " ") || "",
  );
  const tempBucketName = event.Records[0]?.s3.bucket.name;

  // download the uploaded object
  const downloadResponse = await s3.send(
    new GetObjectCommand({
      Bucket: tempBucketName,
      Key: objectKey,
    }),
  );
  if (!downloadResponse.Body) throw new Error("object is empty!");

  if (!downloadResponse.ContentType?.startsWith("image/")) {
    console.log("non image object received, skipping...");
    return;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of downloadResponse.Body as Readable) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const inputBuffer = Buffer.concat(chunks);
  const outputBuffer = await sharp(inputBuffer)
    .jpeg({ quality: 75, mozjpeg: true })
    .toBuffer();

  // upload the compressed image to main bucket
  const uploadObjectName = crypto.randomUUID();
  const upload = new Upload({
    client: s3,
    params: {
      Bucket: mainBucket,
      Key: uploadObjectName,
      Body: outputBuffer,
      ContentType: "image/jpeg",
      ContentLength: outputBuffer.length,
    },
  });
  await upload.done();

  // delete the object from temp bucket
  await s3.send(
    new DeleteObjectCommand({ Bucket: tempBucketName, Key: objectKey }),
  );
};
