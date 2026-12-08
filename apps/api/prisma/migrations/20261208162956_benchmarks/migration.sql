-- CreateEnum
CREATE TYPE "BenchmarkStatus" AS ENUM ('provisional', 'verified', 'retired');

-- CreateTable
CREATE TABLE "benchmarks" (
    "id" BIGSERIAL NOT NULL,
    "country_code" CHAR(2),
    "farm_type" VARCHAR(50) NOT NULL DEFAULT 'sow_to_weaner',
    "kpi_code" VARCHAR(100) NOT NULL,
    "lower_bound" DECIMAL(14,4),
    "target_value" DECIMAL(14,4),
    "upper_bound" DECIMAL(14,4),
    "unit" VARCHAR(30) NOT NULL,
    "source_name" VARCHAR(200) NOT NULL,
    "source_url" VARCHAR(500),
    "reference_year" INTEGER,
    "valid_from" DATE,
    "valid_to" DATE,
    "validation_status" "BenchmarkStatus" NOT NULL DEFAULT 'provisional',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "benchmarks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "benchmarks_kpi_code_farm_type_idx" ON "benchmarks"("kpi_code", "farm_type");

-- Ranges must be ordered, validity periods consistent, and a 'verified' row must cite its source.
ALTER TABLE "benchmarks"
  ADD CONSTRAINT "benchmarks_bounds_order" CHECK (lower_bound IS NULL OR upper_bound IS NULL OR lower_bound <= upper_bound),
  ADD CONSTRAINT "benchmarks_valid_period" CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_from <= valid_to),
  ADD CONSTRAINT "benchmarks_verified_has_url" CHECK (validation_status <> 'verified' OR source_url IS NOT NULL);
