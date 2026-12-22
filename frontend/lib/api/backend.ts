/** Address of a LawScan backend API path, for server-side route handlers and proxies. */
export function backendApiUrl(path: string) {
  return `${process.env.API_BASE_URL ?? "http://localhost:4000"}/api/v1${path}`;
}

const ipPattern = /^[0-9a-fA-F:.]{2,45}$/;

export function forwardedClientIp(request: Request): Record<string, string> {
  const ip = request.headers.get("x-forwarded-for")?.split(",").map((item) => item.trim()).filter(Boolean).at(-1);
  return ip && ipPattern.test(ip) ? { "X-Forwarded-For": ip } : {};
}
