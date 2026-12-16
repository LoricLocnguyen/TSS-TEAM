import { Module } from '@nestjs/common';
import { HarnessController } from './harness.controller';
import { HarnessPolicyService } from './harness-policy.service';
import { ModelClientService } from './model-client.service';
import { VerificationService } from './verification.service';
import { BudgetService } from './budget.service';
import { TraceService } from './trace.service';
import { MemoryService } from './memory.service';
import { ChangeSetService } from './change-set.service';
import { RunEngineService } from './run-engine.service';
import { HarnessDirectorGuard, HarnessMemberGuard } from './harness.guards';
import { HealthModule } from '../health/health.module';

@Module({
  imports: [HealthModule],
  controllers: [HarnessController],
  providers: [
    HarnessPolicyService,
    ModelClientService,
    VerificationService,
    BudgetService,
    TraceService,
    MemoryService,
    ChangeSetService,
    RunEngineService,
    HarnessMemberGuard,
    HarnessDirectorGuard,
  ],
  exports: [
    RunEngineService,
    ChangeSetService,
    MemoryService,
    HarnessPolicyService,
    VerificationService,
    ModelClientService,
    BudgetService,
    TraceService,
  ],
})
export class HarnessModule {}
