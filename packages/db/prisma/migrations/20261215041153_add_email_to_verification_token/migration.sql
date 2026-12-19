-- AlterTable
ALTER TABLE "VerificationToken" ADD COLUMN     "email" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "VerificationToken_email_issuedAt_idx" ON "VerificationToken"("email", "issuedAt");
