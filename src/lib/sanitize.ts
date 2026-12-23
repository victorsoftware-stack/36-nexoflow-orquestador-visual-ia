const DANGEROUS_HTML_PATTERNS = [
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  /<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi,
  /<object\b[^>]*>[\s\S]*?<\/object>/gi,
  /<embed\b[^>]*>/gi,
  /\son\w+\s*=\s*["'][^"']*["']/gi,
  /\son\w+\s*=\s*[^\s>]+/gi,
  /javascript\s*:/gi,
  /data\s*:\s*text\/html/gi,
];

export function sanitizeMarkdownOutput(input: string): string {
  let clean = input;
  for (const pattern of DANGEROUS_HTML_PATTERNS) {
    clean = clean.replace(pattern, "");
  }
  return clean;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
