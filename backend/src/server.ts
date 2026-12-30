import { createApp } from './app';
import { connectDB, disconnectDB } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { assertRedisReachable } from './config/queue';
import { closeRedis } from './config/redis';
import { seedDefaultRoles } from './services/identity/role.service';
import {
  ensureLegalTextIndex,
  ensureLegalVectorIndex,
  reconcileLegalEmbeddingModel,
} from './services/legal/legalKnowledgeIngest.service';
import { seedDefaultContractProfiles } from './services/contract/contractProfile.service';
import { startBackgroundWorkers, stopBackgroundWork } from './services/workers.service';
import { attachExpertChat, closeExpertChat } from './services/review/expertChatRealtime.service';
import { OrganizationInvitationModel } from './models/organizationInvitation.model';
import { initializeSubscriptionModels } from './models/subscription.model';
import { seedPlans } from './services/billing/subscription.service';
import { seedTopUpPacks } from './services/billing/topUp.service';
import { PaymentModel } from './models/payment.model';
import { MembershipModel } from './models/membership.model';
import { checkCriteriaSetsOnStartup, seedCriteriaSetRelease } from './services/criteria/criteriaSetRelease.service';

async function bootstrap() {
  await connectDB();
  await assertRedisReachable();
  await OrganizationInvitationModel.init();
  await PaymentModel.init();
  await MembershipModel.init();
  await initializeSubscriptionModels();
  await seedPlans();
  await seedTopUpPacks();
  await seedDefaultRoles();
  await seedDefaultContractProfiles();
  await ensureLegalVectorIndex();
  await ensureLegalTextIndex();
  await reconcileLegalEmbeddingModel();
  await seedCriteriaSetRelease();
  await checkCriteriaSetsOnStartup();

  if (env.START_WORKERS) {
    startBackgroundWorkers();
    logger.info('Background workers started in the API process');
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Server listening on port ${env.PORT} [${env.NODE_ENV}]`);
    logger.info(`Swagger UI available at http://localhost:${env.PORT}/api-docs`);
  });

  attachExpertChat(server);

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down gracefully`);
    closeExpertChat();
    server.close(async () => {
      await stopBackgroundWork();
      await closeRedis();
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
