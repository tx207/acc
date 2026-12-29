// A static healthcheck for the preview runtime; the app has no database dependency.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ ok: true, storage: "localStorage" });
}