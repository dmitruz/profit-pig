import { z } from 'zod';
import { SimulationSchema } from '../analytics/analytics.schemas.js';
import { idParam } from '../common/schemas.js';

export const CreateScenarioSchema = SimulationSchema.and(
  z.object({ name: z.string().trim().min(1).max(150) }),
);
export type CreateScenarioDto = z.infer<typeof CreateScenarioSchema>;

export const ScenarioParamsSchema = z.object({ scenarioId: idParam });
export type ScenarioParams = z.infer<typeof ScenarioParamsSchema>;
