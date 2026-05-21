/**
 * LINE Messaging API HTTP client. Replies are free; pushes count against quota,
 * so prefer reply tokens whenever the bot is responding to a webhook event.
 */

const LINE_API = 'https://api.line.me/v2/bot';

export type LineMessage =
  | { type: 'text'; text: string }
  | {
      type: 'flex';
      altText: string;
      contents: unknown;
    };

export async function replyMessage(
  accessToken: string,
  replyToken: string,
  messages: LineMessage[],
): Promise<void> {
  const res = await fetch(`${LINE_API}/message/reply`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.warn('LINE reply failed', res.status, body);
  }
}

export async function pushMessage(
  accessToken: string,
  to: string,
  messages: LineMessage[],
): Promise<void> {
  const res = await fetch(`${LINE_API}/message/push`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ to, messages }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.warn('LINE push failed', res.status, body);
  }
}

export async function getLineProfile(
  accessToken: string,
  lineUserId: string,
): Promise<{ displayName: string; pictureUrl?: string } | null> {
  const res = await fetch(`${LINE_API}/profile/${lineUserId}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return (await res.json()) as { displayName: string; pictureUrl?: string };
}
