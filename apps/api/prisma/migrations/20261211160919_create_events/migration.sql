-- CreateEnum
CREATE TYPE "Category" AS ENUM ('concert', 'conference', 'sports', 'theatre');

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "price" INTEGER NOT NULL,
    "seatsAvailable" INTEGER NOT NULL,
    "deletedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Event_code_key" ON "Event"("code");

-- CreateIndex
CREATE INDEX "Event_startsAt_idx" ON "Event"("startsAt");
