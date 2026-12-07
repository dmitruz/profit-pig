import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateExpenseDto,
  ListExpensesQuery,
  UpdateExpenseDto,
} from './finance.schemas.js';

const withCategory = {
  category: { select: { code: true, name: true } },
} as const;
type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof withCategory }>;

export interface ExpenseView {
  id: string;
  categoryCode: string;
  categoryName: string;
  periodStart: string;
  periodEnd: string | null;
  amount: string;
  currency: string;
  description: string | null;
  notes: string | null;
  sourceImportId: string | null;
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  listCategories() {
    return this.prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      select: { code: true, name: true, costType: true },
    });
  }

  async list(farmId: bigint, q: ListExpensesQuery): Promise<ExpenseView[]> {
    const rows = await this.prisma.expense.findMany({
      where: {
        farmId,
        ...(q.category ? { category: { code: q.category } } : {}),
        periodStart: {
          ...(q.from ? { gte: fromIsoDate(q.from) } : {}),
          ...(q.to ? { lte: fromIsoDate(q.to) } : {}),
        },
      },
      include: withCategory,
      orderBy: [{ periodStart: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toView);
  }

  async create(farmId: bigint, dto: CreateExpenseDto): Promise<ExpenseView> {
    const [categoryId, farmCurrency] = await Promise.all([
      this.categoryId(dto.categoryCode),
      this.farmCurrency(farmId),
    ]);
    const row = await this.prisma.expense.create({
      data: {
        farmId,
        categoryId,
        periodStart: fromIsoDate(dto.periodStart),
        periodEnd: dto.periodEnd ? fromIsoDate(dto.periodEnd) : null,
        amount: dto.amount,
        currency: dto.currency ?? farmCurrency,
        description: dto.description ?? null,
        notes: dto.notes ?? null,
      },
      include: withCategory,
    });
    return toView(row);
  }

  async update(
    farmId: bigint,
    id: bigint,
    dto: UpdateExpenseDto,
  ): Promise<ExpenseView> {
    const existing = await this.prisma.expense.findFirst({
      where: { id, farmId },
    });
    if (!existing) throw new NotFoundException('Expense not found');
    const periodStart = dto.periodStart ?? toIsoDate(existing.periodStart)!;
    const periodEnd =
      dto.periodEnd !== undefined
        ? dto.periodEnd
        : toIsoDate(existing.periodEnd);
    if (periodEnd && periodEnd < periodStart)
      throw new BadRequestException('periodEnd must not be before periodStart');

    const row = await this.prisma.expense.update({
      where: { id },
      data: {
        ...(dto.categoryCode
          ? { categoryId: await this.categoryId(dto.categoryCode) }
          : {}),
        ...(dto.periodStart
          ? { periodStart: fromIsoDate(dto.periodStart) }
          : {}),
        ...(dto.periodEnd !== undefined
          ? { periodEnd: dto.periodEnd ? fromIsoDate(dto.periodEnd) : null }
          : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.currency ? { currency: dto.currency } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
      include: withCategory,
    });
    return toView(row);
  }

  async remove(farmId: bigint, id: bigint): Promise<void> {
    const { count } = await this.prisma.expense.deleteMany({
      where: { id, farmId },
    });
    if (count === 0) throw new NotFoundException('Expense not found');
  }

  private async categoryId(code: string): Promise<bigint> {
    const c = await this.prisma.expenseCategory.findUnique({
      where: { code },
      select: { id: true, isActive: true },
    });
    if (!c || !c.isActive)
      throw new BadRequestException(`Unknown expense category '${code}'`);
    return c.id;
  }

  private async farmCurrency(farmId: bigint): Promise<string> {
    const f = await this.prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: { currency: true },
    });
    return f.currency;
  }
}

function toView(r: ExpenseRow): ExpenseView {
  return {
    id: r.id.toString(),
    categoryCode: r.category.code,
    categoryName: r.category.name,
    periodStart: toIsoDate(r.periodStart)!,
    periodEnd: toIsoDate(r.periodEnd),
    amount: r.amount.toFixed(2),
    currency: r.currency,
    description: r.description,
    notes: r.notes,
    sourceImportId: r.sourceImportId?.toString() ?? null,
  };
}
