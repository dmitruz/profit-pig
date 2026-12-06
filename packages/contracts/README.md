# contracts

Planned: shared API/event contracts (TypeScript types + Zod schemas) used by `apps/web`, `apps/api`
and mirrored by Pydantic models in `workers/intelligence`. Example: the KPI result shape
(`code`, `label`, `value`, `unit`, `formula_version`, `data_quality_status`, `source_fields`, ...).
