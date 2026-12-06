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
await prisma.$disconnect();
