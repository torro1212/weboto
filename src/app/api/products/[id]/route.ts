import { NextResponse } from "next/server";

import { getProductDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

/** Feeds the product detail drawer. Read-only, no secrets in the response. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "מזהה מוצר לא תקין" }, { status: 400 });
  }

  const detail = await getProductDetail(id);
  if (!detail.configured) {
    return NextResponse.json({ error: "המערכת אינה מחוברת למסד הנתונים" }, { status: 503 });
  }
  if (!("product" in detail)) {
    return NextResponse.json({ error: "המוצר לא נמצא" }, { status: 404 });
  }

  return NextResponse.json(detail);
}
