// Tests R2/S3 credentials directly against the bucket, bypassing Pocketbase
// entirely. Useful for telling apart "the credentials/bucket/permissions are
// wrong" from "something about Pocketbase or the network is the problem" —
// Pocketbase's own "Failed to establish S3 connection" message doesn't say
// which, and its underlying error can be a generic AccessDenied either way.
//
// Usage:
//   cd scripts
//   npm install
//   cp .env.example .env   # fill in R2_* vars
//   npm run check-r2
import 'dotenv/config'
import {
  S3Client,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'

const REQUIRED_VARS = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']
const missing = REQUIRED_VARS.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(`Missing required env vars: ${missing.join(', ')} (see .env.example)`)
  process.exit(1)
}

const bucket = process.env.R2_BUCKET
const testKey = `cms-scripts-connection-check-${Date.now()}.txt`

const client = new S3Client({
  region: process.env.R2_REGION || 'auto',
  endpoint: process.env.R2_ENDPOINT,
  forcePathStyle: process.env.R2_FORCE_PATH_STYLE !== 'false',
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
})

async function tryOp(label, fn) {
  try {
    const result = await fn()
    console.log(`✅ ${label}${result?.$metadata?.httpStatusCode ? ` (HTTP ${result.$metadata.httpStatusCode})` : ''}`)
    return true
  } catch (err) {
    console.log(`❌ ${label}`)
    console.log(`   name: ${err.name}`)
    console.log(`   message: ${err.message}`)
    if (err.$metadata?.httpStatusCode) console.log(`   httpStatusCode: ${err.$metadata.httpStatusCode}`)
    if (err.Code) console.log(`   Code: ${err.Code}`)
    return false
  }
}

console.log(`Testing R2/S3 connection to bucket "${bucket}" at ${process.env.R2_ENDPOINT} ...\n`)

const headOk = await tryOp('HeadBucket (bucket exists & reachable)', () =>
  client.send(new HeadBucketCommand({ Bucket: bucket }))
)
const listOk = await tryOp('ListObjectsV2 (read permission)', () =>
  client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }))
)
const putOk = await tryOp('PutObject (write permission)', () =>
  client.send(new PutObjectCommand({ Bucket: bucket, Key: testKey, Body: 'connection check' }))
)
if (putOk) {
  await tryOp('DeleteObject (cleanup of test file)', () =>
    client.send(new DeleteObjectCommand({ Bucket: bucket, Key: testKey }))
  )
}

console.log()
if (headOk && listOk && putOk) {
  console.log('All checks passed — these credentials are valid and fully working for this bucket.')
  process.exit(0)
} else {
  console.log('One or more checks failed — see errors above. Common causes:')
  console.log('  - AccessDenied on PutObject specifically: R2 API token permission propagation delay')
  console.log('    (freshly created/rotated tokens can take a minute or two to become active), or a')
  console.log('    bucket-scoped "Object Read & Write" token bug — try "Admin Read & Write" instead.')
  console.log('  - AccessDenied on all operations: wrong Access Key ID/Secret, or token not scoped to this bucket.')
  console.log('  - HeadBucket fails with 404/NoSuchBucket: bucket name typo, or wrong R2_ENDPOINT/jurisdiction.')
  process.exit(1)
}
