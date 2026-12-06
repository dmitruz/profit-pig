-- CreateEnum
CREATE TYPE "FarmRole" AS ENUM ('owner', 'manager', 'analyst', 'viewer');

-- CreateEnum
CREATE TYPE "CostType" AS ENUM ('fixed', 'variable', 'mixed', 'unclassified');

-- CreateEnum
CREATE TYPE "SaleCategory" AS ENUM ('piglet', 'sow', 'other');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('uploaded', 'validated', 'committed', 'failed');

-- CreateTable
CREATE TABLE "users" (
    "id" BIGSERIAL NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farms" (
    "id" BIGSERIAL NOT NULL,
    "owner_id" BIGINT NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "country_code" CHAR(2),
    "currency" CHAR(3) NOT NULL DEFAULT 'EUR',
    "sow_capacity" INTEGER,
    "boar_count" INTEGER,
    "farm_type" VARCHAR(50) NOT NULL DEFAULT 'sow_to_weaner',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "farms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_farm_access" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "role" "FarmRole" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_farm_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_production" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "iso_year" SMALLINT NOT NULL,
    "iso_week" SMALLINT NOT NULL,
    "week_start" DATE NOT NULL,
    "farrowings" INTEGER NOT NULL DEFAULT 0,
    "inseminations" INTEGER NOT NULL DEFAULT 0,
    "pregnant_sows" INTEGER,
    "sow_inventory" INTEGER,
    "dead_sows" INTEGER NOT NULL DEFAULT 0,
    "culled_sows_sold" INTEGER NOT NULL DEFAULT 0,
    "piglets_born" INTEGER NOT NULL DEFAULT 0,
    "dead_piglets_0_8" INTEGER NOT NULL DEFAULT 0,
    "piglets_weaned" INTEGER NOT NULL DEFAULT 0,
    "dead_weaners_9_35" INTEGER NOT NULL DEFAULT 0,
    "piglets_sold" INTEGER NOT NULL DEFAULT 0,
    "opening_weaner_inventory" INTEGER,
    "closing_weaner_inventory" INTEGER,
    "source_import_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weekly_production_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "cost_type" "CostType" NOT NULL DEFAULT 'unclassified',
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "category_id" BIGINT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "description" VARCHAR(255),
    "notes" TEXT,
    "source_import_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "sale_date" DATE,
    "period_start" DATE,
    "category" "SaleCategory" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "avg_weight_kg" DECIMAL(10,2),
    "price_per_head" DECIMAL(12,2),
    "total_amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "source_import_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imports" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "uploaded_by" BIGINT NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_type" VARCHAR(20) NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'uploaded',
    "validation_report" JSONB,
    "file_checksum" VARCHAR(128),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committed_at" TIMESTAMPTZ(3),

    CONSTRAINT "imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "farms_owner_id_idx" ON "farms"("owner_id");

-- CreateIndex
CREATE INDEX "user_farm_access_user_id_farm_id_idx" ON "user_farm_access"("user_id", "farm_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_farm_access_farm_id_user_id_key" ON "user_farm_access"("farm_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_production_farm_id_iso_year_iso_week_key" ON "weekly_production"("farm_id", "iso_year", "iso_week");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_code_key" ON "expense_categories"("code");

-- CreateIndex
CREATE INDEX "expenses_farm_id_period_start_idx" ON "expenses"("farm_id", "period_start");

-- CreateIndex
CREATE INDEX "expenses_farm_id_category_id_period_start_idx" ON "expenses"("farm_id", "category_id", "period_start");

-- CreateIndex
CREATE INDEX "sales_farm_id_sale_date_idx" ON "sales"("farm_id", "sale_date");

-- CreateIndex
CREATE INDEX "imports_farm_id_created_at_idx" ON "imports"("farm_id", "created_at");

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_farm_access" ADD CONSTRAINT "user_farm_access_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_farm_access" ADD CONSTRAINT "user_farm_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_production" ADD CONSTRAINT "weekly_production_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_production" ADD CONSTRAINT "weekly_production_source_import_id_fkey" FOREIGN KEY ("source_import_id") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_source_import_id_fkey" FOREIGN KEY ("source_import_id") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_source_import_id_fkey" FOREIGN KEY ("source_import_id") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain checks (not expressible in Prisma schema)
ALTER TABLE "weekly_production"
  ADD CONSTRAINT "weekly_production_iso_week_check" CHECK ("iso_week" BETWEEN 1 AND 53),
  ADD CONSTRAINT "weekly_production_counts_check" CHECK (
    "farrowings" >= 0 AND "inseminations" >= 0 AND "dead_sows" >= 0 AND "culled_sows_sold" >= 0
    AND "piglets_born" >= 0 AND "dead_piglets_0_8" >= 0 AND "piglets_weaned" >= 0
    AND "dead_weaners_9_35" >= 0 AND "piglets_sold" >= 0);
ALTER TABLE "sales" ADD CONSTRAINT "sales_quantity_check" CHECK ("quantity" >= 0);
ALTER TABLE "farms" ADD CONSTRAINT "farms_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
