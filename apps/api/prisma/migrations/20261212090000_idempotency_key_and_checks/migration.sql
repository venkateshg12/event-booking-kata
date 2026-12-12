-- The client's Idempotency-Key for a booking, unique per user. Rows without
-- a key (NULL) never clash with each other.
ALTER TABLE "Booking" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "Booking_userId_idempotencyKey_key" ON "Booking"("userId", "idempotencyKey");

-- Written by hand: Prisma's schema has no CHECK constraints. The API checks
-- these rules too; the database keeps them for every other way in (a script,
-- a seed, a bug). The highest price is not checked here, because rows older
-- than that limit may exist; the API refuses a booking whose total overflows.
ALTER TABLE "Event"
  ADD CONSTRAINT "Event_seatsAvailable_check" CHECK ("seatsAvailable" >= 0 AND "seatsAvailable" <= 1000000),
  ADD CONSTRAINT "Event_price_check" CHECK ("price" >= 0);

ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_tickets_check" CHECK ("tickets" >= 1),
  ADD CONSTRAINT "Booking_totalPrice_check" CHECK ("totalPrice" >= 0);
