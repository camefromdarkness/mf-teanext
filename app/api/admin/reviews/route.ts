import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;
  const reviews = await prisma.review.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true, rating: true, text: true, authorName: true, createdAt: true,
      tea: { select: { name: true } },
      orderItem: { select: { order: { select: { id: true } } } },
    },
  });
  return NextResponse.json(reviews, { headers: { "Cache-Control": "no-store" } });
}
