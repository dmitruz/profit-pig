import { Controller, Get, Query } from '@nestjs/common';
import {
  ListBenchmarksQuerySchema,
  type ListBenchmarksQuery,
} from './benchmarks.schemas.js';
import { BenchmarksService } from './benchmarks.service.js';

/** Reference data, readable by any signed-in user. Rows are managed by seed/migrations for now. */
@Controller('benchmarks')
export class BenchmarksController {
  constructor(private readonly benchmarks: BenchmarksService) {}

  @Get()
  list(@Query({ schema: ListBenchmarksQuerySchema }) q: ListBenchmarksQuery) {
    return this.benchmarks.list(q);
  }
}
