import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  IntelligenceClient,
  type WorkerResponse,
} from '../analytics/intelligence.client.js';
import { isoWeekStart } from '../common/iso-week.js';
import { Prisma, type Import } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ExpenseRecord,
  ImportFormat,
  ParseIssue,
  UploadQuery,
  ValidationReport,
  WeeklyRecord,
} from './imports.schemas.js';

export interface UploadedFile {
  fileName: string;
  buffer: Buffer;
  format: ImportFormat;
}

interface ParseResponse extends WorkerResponse {
  records: WeeklyRecord[] | ExpenseRecord[];
  columns: string[];
  issues: ParseIssue[];
  can_commit: boolean;
}

const PREVIEW_ROWS = 20;

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);
  private readonly uploadDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly intelligence: IntelligenceClient,
    config: ConfigService,
  ) {
    this.uploadDir = path.resolve(config.getOrThrow<string>('UPLOAD_DIR'));
  }

  /** Upload → store file → parse & validate in the worker → preview. Nothing is written to farm data yet. */
  async upload(
    farmId: bigint,
    userId: bigint,
    file: UploadedFile,
    q: UploadQuery,
  ) {
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const committed = await this.prisma.import.findFirst({
      where: { farmId, fileChecksum: checksum, status: 'committed' },
      select: { id: true },
    });
    if (committed) {
      throw new ConflictException(
        `This file was already imported (import ${committed.id.toString()})`,
      );
    }

    // Stored under a server-chosen name; the client file name is only kept as metadata.
    const dir = path.join(this.uploadDir, farmId.toString());
    await mkdir(dir, { recursive: true });
    const storedPath = path.join(dir, `${checksum}.${file.format}`);
    await writeFile(storedPath, file.buffer);

    const imp = await this.prisma.import.create({
      data: {
        farmId,
        uploadedBy: userId,
        fileName: file.fileName,
        fileType: file.format,
        fileChecksum: checksum,
      },
    });

    try {
      const res = await this.intelligence.run<ParseResponse>({
        command: 'parse',
        kind: q.kind,
        format: file.format,
        path: storedPath,
        ...(q.year !== undefined ? { year: q.year } : {}),
        currency: (
          await this.prisma.farm.findUniqueOrThrow({ where: { id: farmId } })
        ).currency,
      });
      const report: ValidationReport = {
        kind: q.kind,
        format: file.format,
        ...(q.year !== undefined ? { year: q.year } : {}),
        columns: res.columns,
        issues: res.issues,
        records: res.records,
        summary: {
          records: res.records.length,
          errors: res.issues.filter((i) => i.severity === 'error').length,
          warnings: res.issues.filter((i) => i.severity === 'warning').length,
        },
      };
      const updated = await this.prisma.import.update({
        where: { id: imp.id },
        data: {
          status:
            res.can_commit && res.records.length > 0 ? 'validated' : 'failed',
          validationReport: report as unknown as Prisma.InputJsonValue,
        },
      });
      return toView(updated);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Parsing failed';
      await this.prisma.import.update({
        where: { id: imp.id },
        data: { status: 'failed', validationReport: { error: message } },
      });
      throw e;
    }
  }

  async list(farmId: bigint) {
    const rows = await this.prisma.import.findMany({
      where: { farmId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => toView(r, { withRecords: false }));
  }

  async get(farmId: bigint, id: bigint) {
    return toView(await this.find(farmId, id));
  }

  /** Writes validated records in one transaction, each linked to the import (source traceability). */
  async commit(farmId: bigint, id: bigint) {
    const imp = await this.find(farmId, id);
    if (imp.status !== 'validated') {
      throw new ConflictException(
        `Import is ${imp.status}; only validated imports can be committed`,
      );
    }
    const report = imp.validationReport as unknown as ValidationReport;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Lock the row so two concurrent commits cannot both pass the status check.
      const locked = await tx.import.updateMany({
        where: { id, status: 'validated' },
        data: { status: 'committed' },
      });
      if (locked.count === 0)
        throw new ConflictException('Import was committed concurrently');

      if (report.kind === 'weekly_production') {
        for (const r of report.records as WeeklyRecord[]) {
          const data = weeklyData(r);
          await tx.weeklyProduction.upsert({
            where: {
              farmId_isoYear_isoWeek: {
                farmId,
                isoYear: r.iso_year,
                isoWeek: r.iso_week,
              },
            },
            create: {
              farmId,
              isoYear: r.iso_year,
              isoWeek: r.iso_week,
              weekStart: isoWeekStart(r.iso_year, r.iso_week),
              ...data,
              sourceImportId: id,
            },
            update: { ...data, sourceImportId: id }, // columns missing from the file keep their stored values
          });
        }
      } else {
        const categories = new Map(
          (
            await tx.expenseCategory.findMany({
              select: { id: true, code: true },
            })
          ).map((c) => [c.code, c.id]),
        );
        await tx.expense.createMany({
          data: (report.records as ExpenseRecord[]).map((r) => {
            const categoryId = categories.get(r.category_code);
            if (categoryId === undefined)
              throw new ConflictException(
                `Unknown category ${r.category_code}`,
              );
            return {
              farmId,
              categoryId,
              periodStart: new Date(Date.UTC(r.year, r.month - 1, 1)),
              periodEnd: new Date(Date.UTC(r.year, r.month, 0)),
              amount: r.amount,
              currency: r.currency,
              description: r.source_label,
              notes: `Imported from row ${r.source_row}`,
              sourceImportId: id,
            };
          }),
        });
      }
      return tx.import.update({
        where: { id },
        data: { committedAt: new Date() },
      });
    });
    this.logger.log(
      `Import ${id} committed for farm ${farmId}: ${report.summary.records} ${report.kind} records`,
    );
    return toView(updated);
  }

  private async find(farmId: bigint, id: bigint): Promise<Import> {
    const imp = await this.prisma.import.findFirst({ where: { id, farmId } });
    if (!imp) throw new NotFoundException('Import not found');
    return imp;
  }
}

/** Only fields present in the file (non-null) are written. */
function weeklyData(r: WeeklyRecord) {
  const pick = <T>(v: T | null) => (v === null ? undefined : v);
  return {
    farrowings: pick(r.farrowings),
    inseminations: pick(r.inseminations),
    pregnantSows: pick(r.pregnant_sows),
    deadSows: pick(r.dead_sows),
    culledSowsSold: pick(r.culled_sows_sold),
    pigletsBorn: pick(r.piglets_born),
    pigletsWeaned: pick(r.piglets_weaned),
    pigletsSold: pick(r.piglets_sold),
    closingWeanerInventory: pick(r.weaner_inventory), // "weaners on farm" at week end
    deadPiglets0To8: pick(r.dead_piglets_0_8 ?? null),
    deadWeaners9To35: pick(r.dead_weaners_9_35 ?? null),
    sowInventory: pick(r.sow_inventory ?? null),
    openingWeanerInventory: pick(r.opening_weaner_inventory ?? null),
  };
}

function toView(imp: Import, { withRecords = true } = {}) {
  const report = imp.validationReport as unknown as
    (ValidationReport & { error?: string }) | null;
  return {
    id: imp.id.toString(),
    status: imp.status,
    fileName: imp.fileName,
    fileType: imp.fileType,
    createdAt: imp.createdAt.toISOString(),
    committedAt: imp.committedAt?.toISOString() ?? null,
    kind: report?.kind ?? null,
    summary: report?.summary ?? null,
    error: report?.error ?? null,
    ...(withRecords && report?.records
      ? {
          columns: report.columns,
          issues: report.issues,
          preview: report.records.slice(0, PREVIEW_ROWS),
        }
      : {}),
  };
}
