# blueticks — Node/TypeScript client for the Blueticks API

Official Node.js SDK for [Blueticks](https://blueticks.co).

## Install

```bash
npm install blueticks
```

## Quickstart

```ts
import { Blueticks } from "blueticks";

const client = new Blueticks({ apiKey: "BLUETICKS_API_KEY" });
const ping = await client.ping();
const account = await client.account.retrieve();
console.log(account.name);
```

See https://docs.blueticks.co for full documentation.

## Pricing

The API runs on a cloud WhatsApp number that stays connected 24/7, linked to your own WhatsApp. Plans start at $15 a month for 1 number ($39 for 3 numbers, $99 for 10; yearly is 20% off). The 7-day free trial is for new accounts only, needs no card, and covers 1 number and up to 3 chats. Details: https://dev.blueticks.co/pricing

## Verify webhooks

```ts
import { verifyWebhook, WebhookVerificationError } from "blueticks";

// rawBody must be the raw request body (string or Buffer), not re-serialized JSON.
try {
  const event = verifyWebhook(rawBody, req.headers, process.env.BLUETICKS_WEBHOOK_SECRET!);
  console.log(event.type, event.data);
} catch (err) {
  if (err instanceof WebhookVerificationError) return res.sendStatus(400);
  throw err;
}
```

Pass `{ tolerance: 600 }` as a fourth argument to change the 300 second
timestamp window. The event keeps the wire field names (`created_at`).

## Supported runtimes

Node.js 18, 20, and 22. ESM and CommonJS.
