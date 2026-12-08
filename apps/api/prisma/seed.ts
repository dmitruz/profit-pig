// Seeds reference data: expense categories (Schema.md, expense_categories initial codes).
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

try {
  process.loadEnvFile();
} catch {
  // no .env file
}

const categories: Array<{
  code: string;
  name: string;
  costType: 'fixed' | 'variable' | 'mixed' | 'unclassified';
}> = [
  { code: 'feed', name: 'Feed', costType: 'variable' },
  { code: 'labour', name: 'Labour', costType: 'fixed' },
  { code: 'electricity', name: 'Electricity', costType: 'mixed' },
  { code: 'medicine', name: 'Medicine', costType: 'variable' },
  { code: 'vaccination', name: 'Vaccination', costType: 'variable' },
  { code: 'veterinary', name: 'Veterinary', costType: 'mixed' },
  { code: 'insemination', name: 'Insemination', costType: 'variable' },
  { code: 'utilisation', name: 'Carcass utilisation', costType: 'variable' },
  { code: 'bedding', name: 'Bedding', costType: 'variable' },
  { code: 'machinery', name: 'Machinery', costType: 'fixed' },
  { code: 'other', name: 'Other', costType: 'unclassified' },
  { code: 'unclassified', name: 'Unclassified', costType: 'unclassified' },
];

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] }),
});

for (const c of categories) {
  await prisma.expenseCategory.upsert({
    where: { code: c.code },
    update: {},
    create: c,
  });
}
console.log(`Seeded ${categories.length} expense categories`);

// Provisional working ranges from Kpi_definition.md section 5. NOT verified official benchmarks:
// they are only a starting point for comparison until sourced, verified rows are added.
const PROVISIONAL_SOURCE = 'Kpi_definition.md §5 (provisional working range)';
const provisional: Array<[kpiCode: string, lower: string, upper: string, unit: string]> = [
  ['born_per_farrowing', '14', '16', 'piglets'],
  ['weaned_per_farrowing', '12', '13', 'piglets'],
  ['pre_weaning_mortality_pct', '10', '14', '%'],
  ['weaner_mortality_pct', '2', '4', '%'],
  ['farrowings_per_sow_year', '2.3', '2.4', 'farrowings'],
  ['psy', '26', '30', 'piglets'],
  ['farrowings_to_inseminations_pct', '85', '90', '%'],
  ['sow_mortality_pct', '3', '6', '%'],
];
for (const [kpiCode, lowerBound, upperBound, unit] of provisional) {
  const existing = await prisma.benchmark.findFirst({
    where: { kpiCode, countryCode: null, sourceName: PROVISIONAL_SOURCE },
  });
  if (!existing) {
    await prisma.benchmark.create({
      data: { kpiCode, lowerBound, upperBound, unit, sourceName: PROVISIONAL_SOURCE },
    });
  }
}
console.log(`Seeded ${provisional.length} provisional benchmark ranges`);
await prisma.$disconnect();
