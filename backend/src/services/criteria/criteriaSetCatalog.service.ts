import { AppError } from '../../errors/AppError';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { CriteriaSetReleaseModel } from '../../models/criteriaSetRelease.model';
import { DEFAULT_INDUSTRIES } from '../contract/contractProfile.data';
import { LEGAL_SOURCE_CATALOG } from '../legal/legalSourceCatalog.data';
import { DOCUMENT_CHECKS } from './documentChecks.data';
import { ANY_INDUSTRY, applicableChecks, ArticleRefStatus, bundleArticleRefs, verifyCriteriaSetArticleRefs } from './criteriaSet.service';
import type { CriteriaSetRegistry } from './criteriaSetRegistry';
import { getCriteriaSetRelease } from './criteriaSetRelease.service';
import { FAILED_CHECK_LABELS, LegalArticleRef, CriteriaSetCheck, RequiredContentItem } from './criteriaSetSchema';

const BASIS_LABELS: Record<string, string> = {
  law: 'Điều luật',
  criterion: 'Tiêu chí rõ ràng',
  practice: 'Thông lệ',
  policy: 'Khuyến nghị của hệ thống',
};

const BINDING_LABELS: Record<RequiredContentItem['binding'], string> = { law: 'Bắt buộc', practice: 'Thông lệ' };

const REVIEW_STATUS_LABELS: Record<string, string> = { draft: 'Nháp', rejected: 'Đã tắt' };

type Profile = { code: string; name: string; parties: { code: string; name: string }[] };

const cell = (value: unknown) =>
  String(value ?? '')
    .replace(/\s*\r?\n\s*/g, ' ')
    .replace(/\|/g, '\\|')
    .trim() || '—';

const row = (values: unknown[]) => `| ${values.map(cell).join(' | ')} |`;

function table(headers: string[], rows: unknown[][]) {
  return [row(headers), `|${headers.map(() => '---').join('|')}|`, ...rows.map(row)].join('\n');
}

const refKey = (ref: LegalArticleRef) => `${ref.sourceCode}:${ref.article}:${ref.clause ?? ''}:${ref.verifyText}`;

function counted<T>(items: T[], keyOf: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
  return [...counts.entries()];
}

export async function renderCriteriaSetCatalog(releaseId: string) {
  const release = await CriteriaSetReleaseModel.findById(releaseId).select('version status publishedAt').lean();
  if (!release) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí.');
  const registry = await getCriteriaSetRelease(releaseId);
  const [profiles, verification] = await Promise.all([
    ContractProfileModel.find().select('code name parties').lean() as Promise<Profile[]>,
    verifyCriteriaSetArticleRefs(bundleArticleRefs(registry.bundle)),
  ]);
  const statusByRef = new Map(verification.map((result) => [refKey(result.ref), result.status]));
  const verifiedCount = verification.filter((result) => result.status === 'verified').length;
  const markdown = buildCatalog(registry, release, profiles, statusByRef, verifiedCount, verification.length);
  return { version: release.version, markdown };
}

function buildCatalog(
  registry: CriteriaSetRegistry,
  release: { version: string; status: string; publishedAt: Date },
  profiles: Profile[],
  statusByRef: Map<string, ArticleRefStatus>,
  verifiedRefs: number,
  totalRefs: number,
) {
  const profileByCode = new Map(profiles.map((profile) => [profile.code, profile]));
  const articleText = (ref: LegalArticleRef & { point?: string }) => {
    const status = statusByRef.get(refKey(ref));
    return [
      ref.point ? `điểm ${ref.point}` : '',
      ref.clause ? `khoản ${ref.clause}` : '',
      `Điều ${ref.article}`,
      LEGAL_SOURCE_CATALOG[ref.sourceCode] ?? ref.sourceCode,
      status === 'verified' ? '(đã xác minh)' : '(chưa xác minh)',
    ]
      .filter(Boolean)
      .join(' ');
  };
  const lawColumn = (check: CriteriaSetCheck, contractType: string) => [
    ...new Set([
      ...(check.basis.kind === 'law' ? check.basis.articles.map(articleText) : []),
      ...(check.basis.kind !== 'law' ? (check.basis.references ?? []).map((ref) => `tham khảo: ${articleText(ref)}`) : []),
      ...(check.fallbackRules ?? [])
        .filter((rule) => rule.contractTypes.includes(contractType))
        .map((rule) => `khi HĐ im lặng: ${articleText(rule.article)}`),
    ]),
  ].join('; ');
  const appliesWhen = (check: CriteriaSetCheck, contractType: string) => {
    const parties = [contractType, ...check.appliesTo.contractTypes].flatMap((code) => profileByCode.get(code)?.parties ?? []);
    return [
      check.appliesTo.industries?.length
        ? `ngành ${check.appliesTo.industries.map((code) => DEFAULT_INDUSTRIES.find((industry) => industry.code === code)?.name ?? code).join(' hoặc ')}`
        : '',
      ...(check.appliesTo.facts ?? []).map((fact) => registry.fact(fact)?.label ?? fact),
      check.appliesTo.partyRoles?.length
        ? `người dùng là ${check.appliesTo.partyRoles.map((role) => parties.find((party) => party.code === role)?.name ?? role).join(' hoặc ')}`
        : '',
      check.appliesTo.requiresUserParty && !check.appliesTo.partyRoles?.length ? 'biết người dùng là bên nào' : '',
    ]
      .filter(Boolean)
      .join('; ');
  };

  const allChecks = registry.checks;
  const approved = allChecks.filter((check) => check.review.status === 'approved');
  const contractTypes = [
    ...new Set([
      ...registry.contractCriteriaSets.map((criteriaSet) => criteriaSet.contractType),
      ...profiles.map((profile) => profile.code),
    ]),
  ].filter((code) => allChecks.some((check) => check.appliesTo.contractTypes.includes(code)));
  const checksFor = (contractType: string) => [
    ...registry.clauseCriteriaSets.flatMap((criteriaSet) => applicableChecks(criteriaSet.checks, contractType, ANY_INDUSTRY)),
    ...applicableChecks(registry.getContractCriteriaSet(contractType)?.checks ?? [], contractType, ANY_INDUSTRY),
  ];

  const lines: string[] = [];
  lines.push(`# Danh mục phép kiểm của bộ tiêu chí ${release.version}`);
  lines.push('');
  lines.push(
    `Tài liệu này được sinh tự động từ phiên bản ${release.version} của bộ tiêu chí (${release.status === 'active' ? 'đang áp dụng' : 'không còn áp dụng'}, áp dụng từ ${release.publishedAt.toISOString().slice(0, 10)}), ngày ${new Date().toISOString().slice(0, 10)}. Không sửa tay; sửa bộ tiêu chí trên trang quản lý rồi xuất lại.`,
  );
  lines.push('');
  lines.push('## Tổng quan');
  lines.push('');
  lines.push(
    `- ${allChecks.length} phép kiểm trong ${registry.clauseCriteriaSets.length + registry.contractCriteriaSets.length} bộ; **${approved.length} đang áp dụng**, ${allChecks.length - approved.length} chưa áp dụng (nháp hoặc đã tắt).`,
  );
  lines.push(`- ${Object.keys(DOCUMENT_CHECKS).length} kiểm tra toàn văn bằng code, áp dụng cho mọi hợp đồng.`);
  lines.push(`- **${verifiedRefs}/${totalRefs} trích dẫn điều luật** đã được xác minh trong kho luật: văn bản còn hiệu lực, đúng điều, đúng câu neo.`);
  lines.push('- Một phép kiểm chỉ kết luận "Vi phạm" khi điều luật và điều kiện áp dụng đều đã xác minh; nếu không thì kết quả là "Chưa xác minh được".');
  lines.push('- Mỗi loại hợp đồng có bảng **nội dung bắt buộc**: từng nội dung mà điều luật yêu cầu (hoặc thông lệ khuyến nghị) và phép kiểm phủ nội dung đó.');
  lines.push('');
  lines.push(table(['Kết quả khi không đạt', 'Số phép kiểm'], counted(approved, (check) => FAILED_CHECK_LABELS[check.group])));
  lines.push('');
  lines.push(table(['Căn cứ', 'Số phép kiểm'], counted(approved, (check) => BASIS_LABELS[check.basis.kind] ?? check.basis.kind)));
  lines.push('');
  lines.push('## Số phép kiểm theo loại hợp đồng');
  lines.push('');
  lines.push(
    table(
      ['Loại hợp đồng', 'Phép kiểm áp dụng', 'Trong đó dựa trên điều luật', 'Nội dung bắt buộc được phủ'],
      contractTypes.map((code) => {
        const checks = checksFor(code);
        const required = registry.getContractCriteriaSet(code)?.requiredContent ?? [];
        return [
          profileByCode.get(code)?.name ?? code,
          checks.length,
          checks.filter((check) => check.basis.kind === 'law').length,
          required.length ? `${required.filter((item) => item.checks.length > 0).length}/${required.length}` : '—',
        ];
      }),
    ),
  );

  for (const code of contractTypes) {
    lines.push('');
    lines.push(`## ${profileByCode.get(code)?.name ?? code}`);
    const required = registry.getContractCriteriaSet(code)?.requiredContent ?? [];
    if (required.length) {
      lines.push('');
      lines.push('### Nội dung bắt buộc');
      lines.push('');
      lines.push(
        table(
          ['Căn cứ', 'Nội dung', 'Mức độ', 'Phép kiểm'],
          required.map((item) => [
            articleText(item.ref),
            item.content,
            BINDING_LABELS[item.binding],
            item.checks.length ? item.checks.join(', ') : `Không kiểm: ${item.notChecked ?? ''}`,
          ]),
        ),
      );
    }
    lines.push('');
    lines.push('### Phép kiểm');
    lines.push('');
    lines.push(
      table(
        ['Mã', 'Phép kiểm', 'Khi không đạt', 'Căn cứ', 'Điều luật', 'Áp dụng khi'],
        checksFor(code).map((check) => [
          check.code,
          check.title,
          FAILED_CHECK_LABELS[check.group],
          BASIS_LABELS[check.basis.kind] ?? check.basis.kind,
          lawColumn(check, code),
          appliesWhen(check, code),
        ]),
      ),
    );
  }

  lines.push('');
  lines.push('## Kiểm tra toàn văn (mọi loại hợp đồng)');
  lines.push('');
  lines.push(
    table(
      ['Mã', 'Kiểm tra', 'Khi không đạt', 'Tiêu chí'],
      Object.values(DOCUMENT_CHECKS).map((check) => [check.code, check.title, FAILED_CHECK_LABELS[check.group], check.basis.statement]),
    ),
  );

  const inactive = allChecks.filter((check) => check.review.status !== 'approved');
  if (inactive.length) {
    lines.push('');
    lines.push('## Phép kiểm chưa áp dụng');
    lines.push('');
    lines.push(
      table(
        ['Mã', 'Phép kiểm', 'Trạng thái', 'Lý do'],
        inactive.map((check) => [check.code, check.title, REVIEW_STATUS_LABELS[check.review.status] ?? check.review.status, check.review.note]),
      ),
    );
  }
  lines.push('');
  return lines.join('\n');
}
