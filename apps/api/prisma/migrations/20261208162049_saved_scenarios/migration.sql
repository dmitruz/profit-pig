-- CreateTable
CREATE TABLE "scenarios" (
    "id" BIGSERIAL NOT NULL,
    "farm_id" BIGINT NOT NULL,
    "created_by" BIGINT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "input_parameters" JSONB NOT NULL,
    "baseline_inputs" JSONB NOT NULL,
    "result_snapshot" JSONB NOT NULL,
    "formula_version" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scenarios_farm_id_created_at_idx" ON "scenarios"("farm_id", "created_at");

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
