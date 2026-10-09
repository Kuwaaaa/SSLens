export interface ChallengeSignals {
  title: string;
  bodyText: string;
  iframeUrls?: string[];
}

const TEXT_PATTERNS = [
  /just a moment/i,
  /verify (that )?you are human/i,
  /checking your browser/i,
  /security check/i,
  /complete the captcha/i,
  /unusual traffic/i,
];

const FRAME_PATTERNS = [
  /challenges\.cloudflare\.com/i,
  /hcaptcha\.com/i,
  /recaptcha/i,
  /google\.com\/recaptcha/i,
];

export function detectChallenge(signals: ChallengeSignals): boolean {
  const text = `${signals.title}\n${signals.bodyText.slice(0, 20_000)}`;
  return (
    TEXT_PATTERNS.some((pattern) => pattern.test(text)) ||
    (signals.iframeUrls ?? []).some((url) => FRAME_PATTERNS.some((pattern) => pattern.test(url)))
  );
}
