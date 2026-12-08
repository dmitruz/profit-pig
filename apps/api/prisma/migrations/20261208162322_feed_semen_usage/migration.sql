-- CreateTable
CREATE TABLE "feed_usage" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "animal_group" VARCHAR(50),
    "feed_type" VARCHAR(100) NOT NULL,
    "quantity_kg" DECIMAL(14,3) NOT NULL,
    "total_cost" DECIMAL(14,2),
    "unit_price_per_kg" DECIMAL(12,4),
    "currency" CHAR(3),
    "source_import_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feed_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semen_usage" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "week_start" DATE NOT NULL,
    "semen_type" VARCHAR(100),
    "supplier" VARCHAR(150),
    "doses_ordered" INTEGER NOT NULL DEFAULT 0,
    "doses_used" INTEGER NOT NULL DEFAULT 0,
    "price_per_dose" DECIMAL(12,2),
    "total_amount" DECIMAL(14,2),
    "currency" CHAR(3),
    "source_import_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "semen_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "feed_usage_farm_id_period_start_feed_type_idx" ON "feed_usage"("farm_id", "period_start", "feed_type");

-- CreateIndex
CREATE INDEX "semen_usage_farm_id_week_start_idx" ON "semen_usage"("farm_id", "week_start");

-- AddForeignKey
ALTER TABLE "feed_usage" ADD CONSTRAINT "feed_usage_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_usage" ADD CONSTRAINT "feed_usage_source_import_id_fkey" FOREIGN KEY ("source_import_id") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semen_usage" ADD CONSTRAINT "semen_usage_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semen_usage" ADD CONSTRAINT "semen_usage_source_import_id_fkey" FOREIGN KEY ("source_import_id") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Domain checks
ALTER TABLE "feed_usage"
  ADD CONSTRAINT "feed_usage_quantity_check" CHECK ("quantity_kg" >= 0),
  ADD CONSTRAINT "feed_usage_period_check" CHECK ("period_end" >= "period_start");
ALTER TABLE "semen_usage"
  ADD CONSTRAINT "semen_usage_doses_check" CHECK ("doses_ordered" >= 0 AND "doses_used" >= 0);
