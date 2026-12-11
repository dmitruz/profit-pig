-- CreateTable
CREATE TABLE "farm_invitations" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "role" "FarmRole" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "invited_by" BIGINT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "farm_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "farm_invitations_token_hash_key" ON "farm_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "farm_invitations_farm_id_email_idx" ON "farm_invitations"("farm_id", "email");

-- AddForeignKey
ALTER TABLE "farm_invitations" ADD CONSTRAINT "farm_invitations_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_invitations" ADD CONSTRAINT "farm_invitations_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
