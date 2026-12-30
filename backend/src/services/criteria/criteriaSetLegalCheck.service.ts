import { AppError } from '../../errors/AppError';
import { CriteriaSetReleaseModel } from '../../models/criteriaSetRelease.model';
import { CriteriaSetUnitModel } from '../../models/criteriaSetUnit.model';
import { getActiveReleaseId, getCriteriaSetRelease, recheckActiveRelease } from './criteriaSetRelease.service';
import type { CriteriaSetRegistry } from './criteriaSetRegistry';

const REQUIRED_CONTENT_SUFFIX = ' nội dung bắt buộc';

type UnverifiedRef = {
  checkCode: string;
  sourceCode: string;
  article: number;
  clause?: number | null;
  verifyText: string;
  status: string;
};

export async function unitFinder(registry: CriteriaSetRegistry) {
  const units = await CriteriaSetUnitModel.find({ kind: { $ne: 'facts' } }).select('kind key title').lean();
  const unitOf = (kind: 'clause' | 'contract', matches: (key: string) => boolean) => {
    const unit = units.find((entry) => entry.kind === kind && matches(entry.key));
    return unit ? { id: String(unit._id), title: unit.title } : null;
  };
  return {
    forCheck: (code: string) => {
      const clauseCriteriaSet = registry.clauseCriteriaSetOfCheck(code);
      if (clauseCriteriaSet) return unitOf('clause', (key) => (clauseCriteriaSet.clauseTypes as string[]).includes(key));
      const contractCriteriaSet = registry.contractCriteriaSets.find((criteriaSet) => criteriaSet.checks.some((check) => check.code === code));
      return contractCriteriaSet ? unitOf('contract', (key) => key === contractCriteriaSet.contractType) : null;
    },
    forContractType: (contractType: string) => unitOf('contract', (key) => key === contractType),
  };
}

const refOf = ({ sourceCode, article, clause, verifyText, status }: UnverifiedRef) => ({
  sourceCode,
  article,
  clause: clause ?? null,
  verifyText,
  status,
});

export async function getCriteriaSetLegalCheck() {
  const activeId = await getActiveReleaseId();
  const release = await CriteriaSetReleaseModel.findById(activeId).select('version verification').lean();
  if (!release) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí đang áp dụng.');
  const registry = await getCriteriaSetRelease(activeId);
  const units = await unitFinder(registry);
  const unverified = (release.verification?.unverifiedRefs ?? []) as UnverifiedRef[];

  const checks = new Map<string, { checkCode: string; title: string; group: string; unit: { id: string; title: string } | null; refs: ReturnType<typeof refOf>[] }>();
  const requiredContent = new Map<string, { contractType: string; unit: { id: string; title: string } | null; refs: ReturnType<typeof refOf>[] }>();
  for (const ref of unverified) {
    if (ref.checkCode.endsWith(REQUIRED_CONTENT_SUFFIX)) {
      const contractType = ref.checkCode.slice(0, -REQUIRED_CONTENT_SUFFIX.length);
      const entry = requiredContent.get(contractType) ?? { contractType, unit: units.forContractType(contractType), refs: [] };
      entry.refs.push(refOf(ref));
      requiredContent.set(contractType, entry);
      continue;
    }
    const check = registry.checks.find((item) => item.code === ref.checkCode);
    const entry = checks.get(ref.checkCode) ?? {
      checkCode: ref.checkCode,
      title: check?.title ?? ref.checkCode,
      group: check?.group ?? '',
      unit: units.forCheck(ref.checkCode),
      refs: [],
    };
    entry.refs.push(refOf(ref));
    checks.set(ref.checkCode, entry);
  }

  return {
    releaseId: activeId,
    version: release.version,
    checkedAt: release.verification?.checkedAt ?? null,
    trigger: release.verification?.trigger ?? null,
    legalRefs: release.verification?.legalRefs ?? null,
    verifiedLegalRefs: release.verification?.verifiedLegalRefs ?? null,
    checks: [...checks.values()],
    requiredContent: [...requiredContent.values()],
  };
}

export async function refreshCriteriaSetLegalCheck() {
  await getActiveReleaseId();
  await recheckActiveRelease('manual');
  return getCriteriaSetLegalCheck();
}
