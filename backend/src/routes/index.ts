import { Router } from 'express';
import authRoutes from './auth.routes';
import userManagementRoutes from './userManagement.routes';
import contractRoutes from './contract.routes';
import contractProfileRoutes from './contractProfile.routes';
import legalSourceRoutes from './legalSource.routes';
import organizationRoutes from './organization.routes';
import reviewRoutes from './review.routes';
import invitationRoutes from './invitation.routes';
import profileRoutes from './profile.routes';
import contractDraftRoutes from './contractDraft.routes';
import managedTemplateRoutes from './managedTemplate.routes';
import playbookRoutes from './playbook.routes';
import managerPaymentRoutes from './managerPayment.routes';
import planCatalogRoutes from './planCatalog.routes';
import reportsRoutes from './reports.routes';
import dashboardRoutes from './dashboard.routes';
import { listPlansHandler, listTopUpPacksHandler } from '../controllers/subscription.controller';
import adminOperationsRoutes from './adminOperations.routes';

const router = Router();

router.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));

router.use('/auth', authRoutes);
router.use('/profile', profileRoutes);
router.use('/contract-drafts', contractDraftRoutes);
router.use('/manager/contract-templates', managedTemplateRoutes);
router.use('/manager/playbooks', playbookRoutes);
router.use('/manager/payments', managerPaymentRoutes);
router.use('/manager/plan-catalog', planCatalogRoutes);
router.use('/reports', reportsRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/admin/users', userManagementRoutes);
router.use('/admin', adminOperationsRoutes);
router.use('/organizations', organizationRoutes);
router.use('/invitations', invitationRoutes);
router.get('/plans', listPlansHandler);
router.get('/top-up-packs', listTopUpPacksHandler);
router.use('/contracts', contractRoutes);
router.use('/contract-profiles', contractProfileRoutes);
router.use('/reviews', reviewRoutes);
router.use('/kb/legal-sources', legalSourceRoutes);

export default router;
