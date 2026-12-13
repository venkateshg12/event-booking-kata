-- Names sort and compare ignoring case (E14). The database image compares
-- plain text byte by byte, which puts "gala" after "Zoo". citext compares the
-- lowercased names, and the ICU root collation puts accented letters in their
-- place ("Éclair" under E). Both are written by hand: Prisma's schema has no
-- extensions or collations, so it never proposes to change them.
CREATE EXTENSION IF NOT EXISTS citext;

ALTER TABLE "Event" ALTER COLUMN "name" SET DATA TYPE CITEXT COLLATE "und-x-icu";
