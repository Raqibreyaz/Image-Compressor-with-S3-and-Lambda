# 🖼️ Image Compressor — Event-Driven Serverless Pipeline with AWS Lambda + S3

> *What if compressing every image your app receives cost you virtually nothing — no server, no cron job, no babysitting?*

<!-- IMAGE PLACEHOLDER -->
<!-- Add architecture diagram or demo screenshot here -->
<!-- ![Pipeline Demo](./assets/demo.png) -->

---

## ⚡ The Result That'll Make You Look Twice

| Metric | Value |
|---|---|
| 📥 Input image size | ~4 MB |
| 📤 Output image size | ~4 KB |
| 📉 Compression ratio | **~99.8%** |
| 🖥️ Servers managed | **0** |
| 💰 Cost when idle | **$0.00** |

A **4MB image compressed to 4KB** — automatically, serverlessly, the moment it's uploaded.

---

## 🤔 The Problem This Solves

Most apps that handle image uploads do one of the following:

- 🐌 Compress images **synchronously** on the web server — blocking the request, wasting compute
- 🕐 Run a **cron job** that sweeps and compresses — adding latency and idle cost
- 💸 Pay for a **third-party image CDN** — works, but adds cost and a vendor dependency

**What if the cloud itself handled it — instantly, automatically, for free at idle?**

That's the question this PoC answers.

---

## 🏗️ How It Works

The entire pipeline is **reactive**. There's no polling, no scheduler, no persistent process.

```
User uploads image
      │
      ▼
┌─────────────┐
│  Temp S3    │  ← Raw, uncompressed image lands here
│  Bucket     │
└──────┬──────┘
       │  S3 Event Notification fires automatically
       ▼
┌─────────────┐
│  AWS Lambda │  ← Wakes up, does the job, goes back to sleep
│  Function   │
└──────┬──────┘
       │
       ├── 1. Downloads image from temp bucket
       ├── 2. Compresses via Sharp (MozJPEG, quality: 75)
       ├── 3. Uploads compressed image to main bucket
       └── 4. Deletes original from temp bucket
              │
              ▼
       ┌─────────────┐
       │  Main S3    │  ← Clean, compressed image ready to serve
       │  Bucket     │
       └─────────────┘
```

**Lambda only runs when there's work to do.** When no images are being uploaded, your cost is exactly zero.

---

## 🧠 Why Event-Driven?

Traditional architectures are **request-driven** — something asks for work to be done. Event-driven architectures flip this: **the work announces itself**.

When an object lands in S3, AWS fires an `S3Event` to any subscribed Lambda. The Lambda receives a structured payload describing *exactly* what was uploaded — bucket name, object key, size, content type — and acts on it.

This pattern is powerful because:

- **Decoupled** — the uploader doesn't know or care about compression
- **Scalable** — 1 upload or 1000 concurrent uploads, Lambda handles it the same way
- **Cost-efficient** — you pay only for execution time (measured in milliseconds)
- **Resilient** — failed executions can be retried automatically

---

## 🛠️ Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Compute | AWS Lambda | Serverless, event-triggered, zero idle cost |
| Storage | AWS S3 (×2 buckets) | Durable, cheap, native event notifications |
| Compression | [Sharp](https://sharp.pixelplumbing.com/) + MozJPEG | Industry-best JPEG compression quality |
| SDK | AWS SDK v3 (`@aws-sdk/client-s3`) | Modular, tree-shakeable, modern |
| Language | TypeScript | Type-safe Lambda handler with `S3Event` types |

---

## 📂 Project Structure

```
Image-Compressor-with-S3-and-Lambda/
├── src/
│   └── app.ts          # Lambda handler — the entire pipeline in ~60 lines
├── dist/               # Compiled output (deploy this to Lambda)
├── tsconfig.json
├── package.json
└── dev-logs.yaml       # Bugs hit during development + how they were fixed
```

---

## 🔬 The Code (Core Logic)

The Lambda handler is intentionally minimal. Here's the essence of what happens:

```typescript
export const lambdaFunction = async (event: S3Event) => {
  // 1. Extract the uploaded object's details from the event
  const objectKey = decodeURIComponent(event.Records[0]?.s3?.object?.key);
  const tempBucketName = event.Records[0]?.s3.bucket.name;

  // 2. Download the raw image from the temp bucket
  const downloadResponse = await s3.send(new GetObjectCommand({ ... }));

  // 3. Skip non-images gracefully
  if (!downloadResponse.ContentType?.startsWith("image/")) return;

  // 4. Compress using Sharp — MozJPEG encoder, 75% quality
  const outputBuffer = await sharp(inputBuffer)
    .jpeg({ quality: 75, mozjpeg: true })
    .toBuffer();

  // 5. Upload compressed image to the main bucket
  await new Upload({ client: s3, params: { Bucket: mainBucket, ... } }).done();

  // 6. Clean up — delete original from temp bucket
  await s3.send(new DeleteObjectCommand({ ... }));
};
```

**~60 lines of TypeScript. No frameworks. No boilerplate. Just the pipeline.**

---

## 🐛 Real Bugs I Hit (and Fixed)

Building this wasn't seamless — here's what broke and why:

### 1. IAM Permission Denied — Lambda Couldn't Touch the Buckets

**Symptom:** Lambda execution succeeded but S3 operations threw `AccessDenied`.

**Root cause:** Lambda has its own IAM execution role. By default, it has no S3 access — you have to explicitly grant it.

**Fix:** Created a custom IAM policy granting `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` on both buckets and attached it to the Lambda's execution role.

> **Lesson:** In AWS, *no access* is the default. Every resource boundary requires explicit permission.

---

### 2. Lambda Dying Mid-Execution on Larger Files

**Symptom:** Small images compressed fine. Slightly larger files caused silent failures.

**Root cause:** Default Lambda timeout is **3 seconds**. Downloading a few-MB file over the network + running Sharp compression pushed execution past the limit. Lambda just... stopped.

**Fix:** Increased the timeout to a sensible value (e.g., 30 seconds) in the Lambda configuration.

> **Lesson:** Always size your timeout to your *actual* workload, not the default. Serverless doesn't mean unlimited time.

---

## 🚀 Setup & Deployment

### Prerequisites
- AWS account with access to Lambda and S3
- Node.js 18+
- AWS CLI configured

### Steps

**1. Clone the repo**
```bash
git clone https://github.com/Raqibreyaz/Image-Compressor-with-S3-and-Lambda.git
cd Image-Compressor-with-S3-and-Lambda
```

**2. Install dependencies**
```bash
npm install
```

**3. Compile TypeScript**
```bash
npx tsc
```

**4. Create two S3 buckets**
- `your-temp-bucket` — where raw uploads land
- `your-main-bucket` — where compressed images are stored

**5. Create the Lambda function**
- Runtime: Node.js 18.x
- Handler: `dist/app.lambdaFunction`
- Timeout: 30 seconds (minimum recommended)
- Memory: 512 MB (Sharp benefits from extra memory)
- Environment variable: `BUCKET_NAME=your-main-bucket`

**6. Attach IAM policy to Lambda's execution role**
```json
{
  "Effect": "Allow",
  "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
  "Resource": [
    "arn:aws:s3:::your-temp-bucket/*",
    "arn:aws:s3:::your-main-bucket/*"
  ]
}
```

**7. Add S3 Event Notification on the temp bucket**
- Event type: `s3:ObjectCreated:*`
- Destination: your Lambda function

**8. Test it**
Upload any image to `your-temp-bucket` and watch the compressed version appear in `your-main-bucket`.

---

## 💡 What This Proves

This PoC demonstrates a pattern that scales far beyond image compression:

- **Video transcoding** — trigger FFmpeg Lambda on video upload
- **PDF generation** — trigger on form submission, store result in S3
- **Virus scanning** — scan every upload automatically before serving
- **ETL pipelines** — process CSV/JSON files the moment they arrive

The pattern is the same. **Event → Lambda → Action.** The workload just changes.

---

## 📌 What's Next

- [ ] Hook into a real frontend upload flow
- [ ] Add support for PNG and WebP output formats
- [ ] Emit a webhook/SNS notification when compression completes
- [ ] Add CloudWatch metrics to track compression ratios over time

---

## 📄 License

MIT — use it, fork it, break it, learn from it.
