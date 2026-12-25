import { SENSITIVE_DATA_TYPES } from '../../models/contractProfile.model';
import { escapeRegExp } from '../../utils/regex';

export type SensitiveDataType = (typeof SENSITIVE_DATA_TYPES)[number];

export interface SensitiveSpan {
  type: SensitiveDataType;
  start: number;
  end: number;
  value: string;
}

const TOKEN_PREFIX: Record<SensitiveDataType, string> = {
  person_name: 'PERSON',
  national_id: 'ID_NUMBER',
  passport: 'PASSPORT',
  date_of_birth: 'DOB',
  phone: 'PHONE',
  email: 'EMAIL',
  bank_account: 'BANK_ACCOUNT',
  personal_address: 'ADDRESS',
  tax_code: 'TAX_CODE',
  land_certificate: 'LAND_CERT',
  organization_name: 'ORG',
  business_address: 'ORG_ADDRESS',
  contract_number: 'CONTRACT_NO',
  license_plate: 'PLATE',
  money_amount: 'AMOUNT',
};

const LETTER_GROUPS = [
  'aàáảãạăằắẳẵặâầấẩẫậ',
  'eèéẻẽẹêềếểễệ',
  'iìíỉĩị',
  'oòóỏõọôồốổỗộơờớởỡợ',
  'uùúủũụưừứửữự',
  'yỳýỷỹỵ',
  'dđ',
];

interface PhraseOptions {
  anyCase?: boolean;
  loose?: boolean;
}

function phrase(text: string, { anyCase = false, loose = false }: PhraseOptions = {}): string {
  return [...text]
    .map((char) => {
      if (/\s/.test(char)) return '[ \\t]+';
      const lower = char.toLocaleLowerCase('vi');
      const upper = char.toLocaleUpperCase('vi');
      const group = loose ? LETTER_GROUPS.find((letters) => letters.includes(lower)) : undefined;
      if (group) {
        const groupUpper = group.toLocaleUpperCase('vi');
        return `[${anyCase ? group + groupUpper : char === lower ? group : groupUpper}]`;
      }
      if (anyCase && lower !== upper) return `[${lower}${upper}]`;
      return escapeRegExp(char);
    })
    .join('');
}

const LOOSE: PhraseOptions = { anyCase: true, loose: true };
const oneOf = (texts: string[], options?: PhraseOptions) => `(?:${texts.map((text) => phrase(text, options)).join('|')})`;
const label = (texts: string[]) => `(?<![\\p{L}\\p{M}])${oneOf(texts, LOOSE)}(?![\\p{L}\\p{M}])`;
const withUpper = (texts: string[]) => texts.flatMap((text) => [text, text.toLocaleUpperCase('vi')]);

const WORD_END = '(?![\\p{L}\\p{M}])';
const NAME_STOP = `(?!${oneOf(withUpper(['Bên', 'Điều', 'Khoản', 'Hợp', 'Phụ', 'Nội', 'Công', 'Ty', 'Ông', 'Bà']))}${WORD_END})`;
const NAME_WORD = `${NAME_STOP}(?:\\p{Lu}{2,}|\\p{Lu}[\\p{Ll}\\p{M}]*)${WORD_END}`;
const TITLE_WORD = `${NAME_STOP}\\p{Lu}[\\p{Ll}\\p{M}]*${WORD_END}`;
const HONORIFIC = `(?:${oneOf(['Ông', 'Bà'], { anyCase: true })}|Ong|ONG)\\.?[ \\t]+`;
const NAME_LABEL = `(?<![\\p{L}\\p{M}])(?:${oneOf(
  ['Người đại diện theo pháp luật', 'Người đại diện', 'Họ và tên', 'Họ tên', 'Đại diện'],
  LOOSE,
)}|${oneOf(['Ông', 'Bà', 'Anh', 'Chị'], { anyCase: true })}|Ong|ONG)${WORD_END}`;
const NOT_A_PERSON = `(?!${oneOf(
  withUpper([
    'Bên', 'Công ty', 'Tổng công ty', 'Tập đoàn', 'Ngân hàng', 'Chi nhánh', 'Hộ kinh doanh', 'Doanh nghiệp',
    'Hợp tác xã', 'Văn phòng', 'Trung tâm', 'Bệnh viện', 'Ủy ban', 'Uỷ ban', 'UBND', 'Cơ quan', 'Tổ chức', 'Rịa',
    'Ban', 'Hội đồng', 'Phòng', 'Sở', 'Cục', 'Viện', 'Trường', 'Khách hàng',
  ]),
)}${WORD_END})`;
const PLACE_BEFORE = `(?<!(?:${oneOf(
  ['đường', 'phố', 'đại lộ', 'ngõ', 'hẻm', 'kiệt', 'quận', 'huyện', 'phường', 'xã', 'thị trấn', 'tỉnh', 'thành phố', 'TP', 'trường', 'bệnh viện'],
  { anyCase: true },
)}\\.?|\\d[\\p{L}\\d/-]*)[ \\t]+)`;
const SURNAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương',
  'Lý', 'Đinh', 'Đoàn', 'Lâm', 'Trịnh', 'Trương', 'Lương', 'Tạ', 'Châu', 'Đào', 'Kiều', 'Vương', 'Quách', 'Tăng',
  'Lưu', 'Phùng', 'Triệu', 'Mạc', 'Lục', 'Diệp', 'Hứa', 'Đàm', 'Nghiêm', 'Doãn', 'Tôn', 'Thạch', 'Lại', 'Bạch',
  'Khúc', 'Mai', 'Hà', 'Cao', 'Thái', 'Chu',
];
const SURNAME_TITLE = `(?:${SURNAMES.map((name) => phrase(name, { loose: true })).join('|')})`;
const SURNAME_ANY = `(?:${withUpper(SURNAMES).map((name) => phrase(name, { loose: true })).join('|')})`;
const NOT_A_NAME = `(?!${oneOf(
  [
    'Phạm vi', 'Hồ sơ', 'Đào tạo', 'Lý do', 'Lý lịch', 'Chu kỳ', 'Hoàng gia', 'Mai táng', 'Hồ Chí Minh',
    'Thái Bình Dương', 'Lương cơ bản', 'Lương hưu', 'Lương thưởng', 'Lương và', 'Cao su', 'Đỗ xe', 'Võ thuật',
    'Hà Nội', 'Lâm sản', 'Lâm nghiệp', 'Đinh ninh',
  ],
  LOOSE,
)}${WORD_END})`;
const SIGNATURE_CUE = new RegExp(`\\([ \\t]*${phrase('ký', LOOSE)}|${label(['Ký tên', 'Ghi rõ họ tên', 'Đại diện'])}`, 'u');
const PARTY_LABEL =
  '(?<![\\p{L}\\p{M}])(?:Bên|BÊN)(?:[ \\t]+[\\p{L}\\p{M}]+){1,4}(?:[ \\t]*\\([^()\\n]{1,60}\\))?[ \\t]*:';

const ORG_KIND = oneOf(
  ['Tổng công ty', 'Công ty', 'Tập đoàn', 'Doanh nghiệp tư nhân', 'DNTN', 'Hộ kinh doanh', 'Hợp tác xã', 'Ngân hàng'],
  LOOSE,
);
const LEGAL_FORM = `${oneOf(
  ['Trách nhiệm hữu hạn', 'TNHH', 'Thương mại cổ phần', 'TMCP', 'Cổ phần', 'CP', 'Hợp danh'],
  LOOSE,
)}(?:[ \\t]+${oneOf(['Một thành viên', 'MTV', 'Hai thành viên trở lên', '2 thành viên trở lên'], LOOSE)})?${WORD_END}`;
const ORG_TOKEN = `(?!${oneOf(withUpper(['Bên', 'Điều', 'Khoản']))}${WORD_END})[\\p{Lu}\\d][\\p{L}\\p{M}\\d&'-]*`;
const ORG_NAME = `${ORG_TOKEN}(?:[ \\t]+(?:(?:và|&)[ \\t]+)?${ORG_TOKEN}){0,7}`;
const ORG_STOP = `(?:[ \\t]+[-–—][ \\t]|[ \\t]+${oneOf(
  ['có', 'do', 'đại diện', 'địa chỉ', 'trụ sở', 'mã số', 'sau đây', 'theo', 'là', 'được', 'tại', 'với', 'thành lập'],
)}${WORD_END})`;
const ORG_SIGNAL = new RegExp(
  `${ORG_KIND}|${label(['Mã số doanh nghiệp', 'Giấy chứng nhận đăng ký doanh nghiệp', 'Trụ sở'])}`,
  'u',
);
const GENERIC_ORG_VALUE = new RegExp(
  '^' + oneOf(['Việt Nam', 'Hà Nội', 'Hồ Chí Minh', 'Nhà nước Việt Nam', 'Nhà nước', 'TNHH', 'TMCP', 'CP', 'MTV', 'Cổ phần'], LOOSE) + '$',
  'u',
);

const CONTACT_LABEL = `${label([
  'Số điện thoại', 'Điện thoại', 'SĐT', 'ĐT', 'Tel', 'Fax', 'Email', 'E-mail', 'Mã số thuế', 'MST',
  'Mã số doanh nghiệp', 'Số tài khoản', 'STK', 'Người đại diện', 'Đại diện', 'Website',
])}[ \\t]*[:.]`;
const NEXT_FIELD = '\\.[ \\t]+\\p{Lu}[\\p{L}\\p{M}]*(?:[ \\t][\\p{L}\\p{M}]+){0,4}[ \\t]*:';
const ADDRESS_VALUE = `([^\\n;]{5,200}?)(?=[ \\t]*(?:[\\n;]|$)|[ \\t,.]+${CONTACT_LABEL}|[ \\t]*${NEXT_FIELD})`;

const NUMBER_SO = `(?:[ \\t]*${oneOf(['số', 'No'], LOOSE)}\\.?)?`;
const CURRENCY = `(?:${phrase('đồng', LOOSE)}${WORD_END}(?![ \\t]+${oneOf(
  ['ý', 'thời', 'bộ', 'sở hữu', 'thuận', 'loạt', 'đều'],
  { anyCase: true },
)}${WORD_END})|${oneOf(['VNĐ', 'VND', 'USD', 'EUR', 'Euro'], LOOSE)}${WORD_END}|[đĐ]${WORD_END})`;
const MULTIPLIER = `${oneOf(['nghìn', 'ngàn', 'triệu', 'tỷ', 'tỉ'], LOOSE)}${WORD_END}`;
const BIG_NUMBER = '\\d{1,3}(?:[.,][ \\t]?\\d{3})+(?:[.,]\\d{1,2})?|\\d{4,}(?:[.,]\\d{1,2})?';

interface Detector {
  type: SensitiveDataType;
  pattern: RegExp;
  accept?: (value: string) => boolean;
  context?: (text: string, start: number, value: string) => boolean;
  typeAt?: (text: string, start: number) => SensitiveDataType;
  ocrDigits?: boolean;
}

const OCR_DIGIT = '(?:\\d|[OoIl|](?=[OoIl|]*(?![\\p{L}\\p{M}])))';
const digitsOf = (value: string) => value.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/\D/g, '');
const fewOcrSlips = (value: string) => {
  const slips = value.match(/[OoIl|]/g)?.length ?? 0;
  return slips <= 4 && slips < (value.match(/\d/g)?.length ?? 0);
};
const PARTY_HEADER = new RegExp(PARTY_LABEL, 'gu');

function addressTypeAt(text: string, start: number): SensitiveDataType {
  const before = text.slice(Math.max(0, start - 1000), start);
  let headerAt = -1;
  for (const match of before.matchAll(PARTY_HEADER)) headerAt = match.index ?? headerAt;
  return headerAt >= 0 && ORG_SIGNAL.test(before.slice(headerAt)) ? 'business_address' : 'personal_address';
}

const looksLikeAddress = (text: string, start: number, value: string) =>
  /\d/.test(value) || /:[ \t]*$/.test(text.slice(Math.max(0, start - 8), start));
const isOrgValue = (value: string) =>
  value.length >= 3 && /[\p{Lu}\d]/u.test(value) && !GENERIC_ORG_VALUE.test(value);
const looksLikeOrgName = (value: string) =>
  isOrgValue(value) && (value.split(/\s+/).length >= 2 || /\p{Lu}{2,}|\d/u.test(value));
const looksLikeCode = (value: string) => /\d/.test(value) && (value.length >= 4 || /[/-]/.test(value));

const DETECTOR_SPECS: Detector[] = [
  {
    type: 'person_name',
    pattern: new RegExp(
      `${PLACE_BEFORE}${NAME_LABEL}[ \\t]*[:.]?[ \\t]*(?:${HONORIFIC})?${NOT_A_PERSON}(${NAME_WORD}(?:[ \\t]${NAME_WORD}){1,5})`,
      'gu',
    ),
  },
  {
    type: 'person_name',
    pattern: new RegExp(
      `${PARTY_LABEL}[ \\t]*(?:${HONORIFIC})?${NOT_A_PERSON}(${NAME_WORD}(?:[ \\t]${NAME_WORD}){1,5})`,
      'gu',
    ),
  },
  {
    type: 'person_name',
    pattern: new RegExp(
      `(?:^|(?<=\\n|[ \\t]{2}|\\t))[ \\t]*(?:${HONORIFIC})?${NOT_A_NAME}(${SURNAME_ANY}(?:[ \\t]${NAME_WORD}){1,4})(?=[ \\t]*(?:\\n|$)|[ \\t]{2,}|\\t)`,
      'gu',
    ),
    context: (text, start) => SIGNATURE_CUE.test(text.slice(Math.max(0, start - 400), start)),
  },
  {
    type: 'person_name',
    pattern: new RegExp(
      `${PLACE_BEFORE}(?<!\\p{Lu}[\\p{L}\\p{M}]*[ \\t]+)(?<![\\p{L}\\p{M}])${NOT_A_NAME}(${SURNAME_TITLE}(?:[ \\t]${TITLE_WORD}){2,4})`,
      'gu',
    ),
  },
  {
    type: 'organization_name',
    pattern: new RegExp(
      `${PARTY_LABEL}[ \\t]*${ORG_KIND}(?:[ \\t]+${LEGAL_FORM})?[ \\t]+([^\\n,;()]{2,120}?)(?=[ \\t]*(?:[\\n,;()]|$)|${ORG_STOP})`,
      'gu',
    ),
    accept: isOrgValue,
  },
  {
    type: 'organization_name',
    pattern: new RegExp(
      `${label(['Tên doanh nghiệp', 'Tên tổ chức', 'Tên công ty', 'Tên đơn vị', 'Tên giao dịch', 'Tên viết tắt', 'Tên tiếng Anh', 'Tên nước ngoài'])}[ \\t]*[:.][ \\t]*(?:${ORG_KIND}[ \\t]+)?(?:${LEGAL_FORM}[ \\t]+)?([^\\n,;()]{2,120}?)(?=[ \\t]*(?:[\\n,;()]|$)|${ORG_STOP})`,
      'gu',
    ),
    accept: isOrgValue,
  },
  {
    type: 'organization_name',
    pattern: new RegExp(`(?<![\\p{L}\\p{M}])${ORG_KIND}(?:[ \\t]+${LEGAL_FORM})?[ \\t]+(${ORG_NAME})`, 'gu'),
    accept: looksLikeOrgName,
  },
  {
    type: 'national_id',
    pattern: new RegExp(
      `${label(['Căn cước công dân', 'Căn cước', 'CCCD', 'CMND', 'CMT', 'Chứng minh nhân dân', 'Chứng minh thư', 'Số định danh cá nhân', 'Số định danh'])}${NUMBER_SO}\\s*[:.]?\\s*(${OCR_DIGIT}(?:[ .]?${OCR_DIGIT}){11}|${OCR_DIGIT}(?:[ .]?${OCR_DIGIT}){8})(?![ .]?${OCR_DIGIT})`,
      'gu',
    ),
    ocrDigits: true,
  },
  {
    type: 'passport',
    pattern: new RegExp(`${label(['Hộ chiếu', 'Passport'])}${NUMBER_SO}\\s*[:.]?\\s*([A-Za-z]${OCR_DIGIT}{7,8})(?!${OCR_DIGIT})`, 'gu'),
    ocrDigits: true,
  },
  {
    type: 'date_of_birth',
    pattern: new RegExp(
      `${label(['Ngày, tháng, năm sinh', 'Sinh ngày', 'Ngày sinh'])}\\s*[:.]?\\s*(${OCR_DIGIT}{1,2}[ \\t]*[/.-][ \\t]*${OCR_DIGIT}{1,2}[ \\t]*[/.-][ \\t]*${OCR_DIGIT}{4}|${OCR_DIGIT}{1,2}\\s+${phrase('tháng', LOOSE)}\\s+${OCR_DIGIT}{1,2}\\s+${phrase('năm', LOOSE)}\\s+${OCR_DIGIT}{4})`,
      'gu',
    ),
    ocrDigits: true,
  },
  {
    type: 'email',
    pattern: /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/gu,
  },
  {
    type: 'bank_account',
    pattern: new RegExp(
      `${label(['Số tài khoản', 'Tài khoản số', 'Tài khoản nhận tiền', 'Tài khoản thụ hưởng', 'Tài khoản', 'Số TK', 'TK số', 'STK'])}\\s*[:.]?\\s*(${OCR_DIGIT}(?:[\\s.-]?${OCR_DIGIT}){5,18})(?!${OCR_DIGIT})`,
      'gu',
    ),
    ocrDigits: true,
  },
  {
    type: 'tax_code',
    pattern: new RegExp(
      `${label(['Mã số thuế', 'MST', 'Mã số doanh nghiệp', 'MSDN'])}(?:[ \\t]+${phrase('cá nhân', LOOSE)})?\\s*[:.]?\\s*(${OCR_DIGIT}(?:[ .]?${OCR_DIGIT}){11}|${OCR_DIGIT}(?:[ .]?${OCR_DIGIT}){9}(?:[ \\t]*-[ \\t]*${OCR_DIGIT}{3})?)(?![ .]?${OCR_DIGIT})`,
      'gu',
    ),
    ocrDigits: true,
  },
  {
    type: 'business_address',
    pattern: new RegExp(
      `(?:${phrase('có', LOOSE)}[ \\t]+)?${label(['Địa chỉ trụ sở chính', 'Địa chỉ trụ sở', 'Trụ sở chính', 'Trụ sở', 'Địa chỉ đăng ký kinh doanh', 'Địa chỉ kinh doanh', 'Địa chỉ văn phòng', 'Văn phòng giao dịch', 'Địa điểm kinh doanh'])}(?:[ \\t]+${phrase('tại', LOOSE)})?[ \\t]*[:.]?[ \\t]*${ADDRESS_VALUE}`,
      'gu',
    ),
    context: looksLikeAddress,
  },
  {
    type: 'personal_address',
    pattern: new RegExp(
      `${label(['Địa chỉ thường trú', 'Nơi thường trú', 'Thường trú tại', 'Hộ khẩu thường trú', 'Chỗ ở hiện tại', 'Chỗ ở hiện nay', 'Nơi cư trú', 'Địa chỉ liên hệ', 'Địa chỉ liên lạc'])}[ \\t]*[:.]?[ \\t]*${ADDRESS_VALUE}`,
      'gu',
    ),
    context: looksLikeAddress,
  },
  {
    type: 'personal_address',
    pattern: new RegExp(`${label(['Địa chỉ', 'Nơi ở', 'Chỗ ở'])}[ \\t]*:[ \\t]*${ADDRESS_VALUE}`, 'gu'),
    typeAt: addressTypeAt,
  },
  {
    type: 'land_certificate',
    pattern:
      /(?:giấy chứng nhận[^\n]{0,100}?\bsố|GCN(?:QSDĐ)?\s*số|sổ (?:đỏ|hồng) số)\s*[:.]?\s*([A-Z]{1,2}\s?\d{5,8})(?!\d)/giu,
  },
  {
    type: 'contract_number',
    pattern: new RegExp(
      `${label(['Phụ lục hợp đồng', 'Hợp đồng', 'HĐ'])}[ \\t]*${oneOf(['số', 'No'], LOOSE)}\\.?[ \\t]*[:.]?[ \\t]*([\\p{L}\\d][\\p{L}\\p{M}\\d/._-]*)`,
      'gu',
    ),
    accept: looksLikeCode,
  },
  {
    type: 'contract_number',
    pattern: new RegExp(
      `${label(['Số hợp đồng bảo hiểm', 'Số hợp đồng', 'Mã hợp đồng', 'Số HĐ'])}[ \\t]*[:.]?[ \\t]*([\\p{L}\\d][\\p{L}\\p{M}\\d/._-]*)`,
      'gu',
    ),
    accept: looksLikeCode,
  },
  {
    type: 'contract_number',
    pattern: new RegExp(
      `(?:^|(?<=\\n))[ \\t]*${oneOf(['Số', 'No'], LOOSE)}\\.?[ \\t]*:[ \\t]*([\\p{L}\\d][\\p{L}\\p{M}\\d/._-]*)`,
      'gu',
    ),
    accept: looksLikeCode,
  },
  {
    type: 'license_plate',
    pattern: new RegExp(
      `${label(['Biển kiểm soát', 'Biển số xe', 'Biển số', 'BKS'])}${NUMBER_SO}[ \\t]*[:.]?[ \\t]*(\\d{2}[ \\t]*[A-Za-z][A-Za-z0-9]?[ \\t]*[-–.]?[ \\t]*\\d{3}[.,]?\\d{1,2})(?![\\p{L}\\p{M}\\d])`,
      'gu',
    ),
  },
  {
    type: 'license_plate',
    pattern: /(?<![\p{L}\p{M}\d])(\d{2}[A-Z][A-Z0-9]?[ \t]*[-–.][ \t]*\d{3}[.,]?\d{2})(?![\p{L}\p{M}\d])/gu,
  },
  {
    type: 'phone',
    pattern: /(?<![\d+])((?:\+84|84|0)(?:[\s.-]?\d){8,10})(?!\d)/gu,
    accept: (value) => {
      const digits = digitsOf(value).replace(/^84/, '0');
      return (digits.length === 10 && /^0[35789]/.test(digits)) || (digits.length === 11 && digits.startsWith('02'));
    },
  },
  {
    type: 'phone',
    pattern: new RegExp(
      `${label(['Số điện thoại', 'Điện thoại di động', 'Điện thoại', 'Di động', 'SĐT', 'ĐT', 'Tel', 'Mobile', 'Hotline', 'Fax'])}[ \\t]*[:.]?[ \\t]*(\\+?${OCR_DIGIT}(?:[ .()-]{0,2}${OCR_DIGIT}){7,12})(?![ .]?${OCR_DIGIT})`,
      'gu',
    ),
    accept: (value) => digitsOf(value).length >= 8 && digitsOf(value).length <= 12,
    ocrDigits: true,
  },
  {
    type: 'national_id',
    pattern: /(?<!\d|\d[.,])(0(?:0[1-9]|[1-8]\d|9[0-6])\d{9})(?!\d|[.,]\d)/gu,
  },
  {
    type: 'money_amount',
    pattern: new RegExp(`(?<![\\d.,])(${BIG_NUMBER})(?=[ \\t]*(?:${CURRENCY}|${MULTIPLIER}))`, 'gu'),
  },
  {
    type: 'money_amount',
    pattern: new RegExp(
      `(?<![\\d.,])(\\d{1,3}(?:[.,]\\d{1,2})?[ \\t]*(?:${MULTIPLIER}(?:[ \\t]+${CURRENCY})?|${CURRENCY}))`,
      'gu',
    ),
  },
  {
    type: 'money_amount',
    pattern: new RegExp(`((?:US)?\\$[ \\t]?(?:${BIG_NUMBER}|\\d+(?:[.,]\\d{1,2})?))(?!\\d)`, 'gu'),
  },
  {
    type: 'money_amount',
    pattern: /(?<![\d.,])(\d{1,3}(?:[.,]\d{3}){2,})(?![.,]?\d)/gu,
  },
  {
    type: 'money_amount',
    pattern: new RegExp(
      `${label(['Viết bằng chữ', 'Bằng chữ'])}[ \\t]*[:.]?[ \\t]*([^)\\]\\n]{3,200}?)(?=[ \\t]*\\.?[ \\t]*(?:[)\\]\\n]|$))`,
      'gu',
    ),
    accept: (value) => /\p{L}/u.test(value),
  },
];

const DETECTORS: Detector[] = DETECTOR_SPECS.map((detector) => ({ ...detector, pattern: new RegExp(detector.pattern.source, `${detector.pattern.flags}d`) }));

const STARTS_WITH_SURNAME = new RegExp(`^${SURNAME_ANY}${WORD_END}`, 'u');

function nextPersonAt(original: string): number | undefined {
  for (let index = original.indexOf('\n'); index !== -1; index = original.indexOf('\n', index + 1)) {
    const before = original.slice(0, index).trim();
    if (before.split(/\s+/).length >= 2 && STARTS_WITH_SURNAME.test(original.slice(index + 1))) return index;
  }
  return undefined;
}

export function detectSensitiveData(
  text: string,
  types: ReadonlySet<SensitiveDataType>,
): SensitiveSpan[] {
  const spans: SensitiveSpan[] = [];
  const scanned = text.includes('\n\n') ? text.replace(/(?<!\n)\n(?!\n)/g, ' ') : text;
  for (const detector of DETECTORS) {
    const pattern = new RegExp(detector.pattern);
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(scanned))) {
      if (match[0].length === 0) pattern.lastIndex += 1;
      const raw = match[1];
      const range = match.indices?.[1];
      if (!raw || !range) continue;
      const leading = raw.length - raw.trimStart().length;
      const start = range[0] + leading;
      let value = raw.trim().replace(/[\s,.;:]+$/u, '');
      if (detector.type === 'person_name') {
        const cut = nextPersonAt(text.slice(start, start + value.length));
        if (cut !== undefined) {
          value = value.slice(0, cut).trimEnd();
          pattern.lastIndex = start + cut + 1;
        }
      }
      if (!value || (detector.accept && !detector.accept(value))) continue;
      if (detector.ocrDigits && !fewOcrSlips(value)) continue;
      if (detector.context && !detector.context(scanned, start, value)) continue;
      const type = detector.typeAt?.(scanned, start) ?? detector.type;
      if (!types.has(type)) continue;
      spans.push({ type, start, end: start + value.length, value: text.slice(start, start + value.length) });
    }
  }

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: SensitiveSpan[] = [];
  for (const span of spans) {
    const previous = kept.at(-1);
    if (previous && span.start < previous.end) continue;
    kept.push(span);
  }
  return kept;
}

export function summarizeSensitiveData(spans: SensitiveSpan[]) {
  const counts: Partial<Record<SensitiveDataType, number>> = {};
  for (const span of spans) counts[span.type] = (counts[span.type] ?? 0) + 1;
  return { total: spans.length, counts };
}

function boundedPattern(value: string, anyCase = false): string {
  const escaped = anyCase
    ? phrase(value.replace(/\s+/g, ' ').trim(), { anyCase: true }).split('[ \\t]+').join('\\s+')
    : escapeRegExp(value).replace(/\s+/g, '\\s+');
  const before = /^\d/.test(value) ? '(?<!\\d)' : /^[\p{L}\p{M}]/u.test(value) ? '(?<![\\p{L}\\p{M}])' : '';
  const after = /\d$/.test(value) ? '(?!\\d)' : /[\p{L}\p{M}]$/u.test(value) ? '(?![\\p{L}\\p{M}])' : '';
  return `${before}${escaped}${after}`;
}

const TOKEN_PATTERN = new RegExp(`\\[(?:${Object.values(TOKEN_PREFIX).join('|')})_\\d+\\]`, 'g');
const MAX_TOKEN_LENGTH = 24;

interface Replacement {
  originalStart: number;
  originalEnd: number;
  maskedStart: number;
  maskedEnd: number;
}

export interface MaskedText {
  masked: string;
  toOriginalOffset(maskedOffset: number): number;
}

export interface StreamUnmasker {
  push(chunk: string): string;
  flush(): string;
}

export interface Redactor {
  readonly size: number;
  readonly spans: SensitiveSpan[];
  mask(text: string): string;
  maskForDisplay(text: string): DisplayMaskedText;
  maskWithOffsets(text: string): MaskedText;
  unmask(text: string): string;
  createStreamUnmasker(): StreamUnmasker;
}

export interface DisplayMaskedText {
  text: string;
  /** start/end are offsets in the masked text; sourceStart/sourceEnd in the input text. */
  spans: { type: SensitiveDataType; start: number; end: number; sourceStart: number; sourceEnd: number }[];
}

function displayValue(type: SensitiveDataType, value: string, number: number, ambiguous = false): string {
  const digits = digitsOf(value);
  if (type === 'bank_account') return `${ambiguous ? `Tài khoản ${number} · ` : ''}•••• •••• ${digits.slice(-4)}`;
  if (type === 'phone') return `${ambiguous ? `Điện thoại ${number} · ` : ''}•••• ••• ${digits.slice(-3)}`;
  if (type === 'email') {
    const at = value.lastIndexOf('@');
    return `${value[0]}•••${value.slice(at)}`;
  }
  if (type === 'person_name') return `Cá nhân ${number}`;
  if (type === 'organization_name') return `Tổ chức ${number}`;
  if (type === 'date_of_birth') return '••/••/••••';
  if (type === 'national_id') return '•••• •••• ••••';
  return '••••••••••';
}

const CASE_INSENSITIVE_TYPES: ReadonlySet<SensitiveDataType> = new Set(['person_name', 'organization_name']);
const squash = (value: string) => value.replace(/\s+/g, ' ').trim();
const foldValue = (value: string) => squash(value).toLocaleLowerCase('vi');
const titleCase = (value: string) =>
  value.toLocaleLowerCase('vi').replace(/(^|[\s-])(\p{L})/gu, (_, separator: string, letter: string) => separator + letter.toLocaleUpperCase('vi'));

function valueKey(type: SensitiveDataType, value: string) {
  return CASE_INSENSITIVE_TYPES.has(type) ? `folded:${foldValue(value)}` : `exact:${value}`;
}

const matchesAnyCase = (type: SensitiveDataType, value: string) => CASE_INSENSITIVE_TYPES.has(type) && /\s/.test(value.trim());

function valueVariants({ type, value }: SensitiveSpan): string[] {
  if (!CASE_INSENSITIVE_TYPES.has(type)) return [value];
  const variants = [value, value.toLocaleUpperCase('vi')];
  if (/\s/.test(value.trim())) variants.push(titleCase(value));
  return [...new Set(variants)];
}

function displayIdentity(type: SensitiveDataType, value: string) {
  const normalized = type === 'phone' ? digitsOf(value).replace(/^84/, '0')
    : type === 'bank_account' ? digitsOf(value)
      : CASE_INSENSITIVE_TYPES.has(type) ? foldValue(value) : value.replace(/\s+/g, ' ').trim();
  return `${type}:${normalized}`;
}

export function createRedactor(sourceText: string, types: Iterable<SensitiveDataType>): Redactor {
  const spans = detectSensitiveData(sourceText, new Set(types));
  const tokenByValue = new Map<string, string>();
  const valueByToken = new Map<string, string>();
  const typeByValue = new Map<string, SensitiveDataType>();
  const tokenByKey = new Map<string, string>();
  const typeByKey = new Map<string, SensitiveDataType>();
  const counters: Partial<Record<SensitiveDataType, number>> = {};
  for (const span of spans) {
    const key = valueKey(span.type, squash(span.value));
    let token = tokenByKey.get(key);
    if (!token) {
      if (tokenByValue.has(span.value)) continue;
      const n = (counters[span.type] = (counters[span.type] ?? 0) + 1);
      token = `[${TOKEN_PREFIX[span.type]}_${n}]`;
      tokenByKey.set(key, token);
      typeByKey.set(key, span.type);
      valueByToken.set(token, squash(span.value));
    }
    for (const variant of valueVariants(span)) {
      if (tokenByValue.has(variant)) continue;
      tokenByValue.set(variant, token);
      typeByValue.set(variant, span.type);
    }
  }

  const values = [...tokenByValue.keys()].sort((a, b) => b.length - a.length);
  const valuePattern = values.length > 0
    ? new RegExp(values.map((value) => boundedPattern(value, matchesAnyCase(typeByValue.get(value)!, value))).join('|'), 'gu')
    : null;
  const lookup = <T>(byValue: Map<string, T>, byKey: Map<string, T>, found: string) =>
    byValue.get(found) ?? byKey.get(`exact:${squash(found)}`) ?? byKey.get(`folded:${foldValue(found)}`);
  const sourceSpansByStart = new Map(spans.map((span) => [span.start, span]));
  const displayNumbers = new Map<string, number>();
  const displayCounters: Partial<Record<SensitiveDataType, number>> = {};
  const suffixGroups = new Map<string, Set<string>>();
  for (const { value, type } of spans) {
    const identity = displayIdentity(type, value);
    if (!displayNumbers.has(identity)) displayNumbers.set(identity, displayCounters[type] = (displayCounters[type] ?? 0) + 1);
    if (type !== 'phone' && type !== 'bank_account') continue;
    const group = `${type}:${digitsOf(value).slice(type === 'phone' ? -3 : -4)}`;
    if (!suffixGroups.has(group)) suffixGroups.set(group, new Set());
    suffixGroups.get(group)!.add(identity);
  }

  const maskWithOffsets = (text: string): MaskedText => {
    if (!valuePattern) return { masked: text, toOriginalOffset: (offset) => offset };
    const replacements: Replacement[] = [];
    let masked = '';
    let cursor = 0;
    for (const match of text.matchAll(valuePattern)) {
      const index = match.index ?? 0;
      const token = lookup(tokenByValue, tokenByKey, match[0]) ?? match[0];
      masked += text.slice(cursor, index);
      replacements.push({
        originalStart: index,
        originalEnd: index + match[0].length,
        maskedStart: masked.length,
        maskedEnd: masked.length + token.length,
      });
      masked += token;
      cursor = index + match[0].length;
    }
    masked += text.slice(cursor);

    const toOriginalOffset = (offset: number) => {
      let shift = 0;
      for (const r of replacements) {
        if (offset < r.maskedStart) break;
        if (offset < r.maskedEnd) return offset === r.maskedStart ? r.originalStart : r.originalEnd;
        shift = r.originalEnd - r.maskedEnd;
      }
      return offset + shift;
    };
    return { masked, toOriginalOffset };
  };

  const unmask = (text: string) => text.replace(TOKEN_PATTERN, (token) => valueByToken.get(token) ?? token);

  // This is an internal reading view only. AI prompts keep using mask().
  const maskForDisplay = (text: string): DisplayMaskedText => {
    if (!valuePattern) return { text, spans: [] };
    let shown = '';
    let cursor = 0;
    const positions: DisplayMaskedText['spans'] = [];
    for (const match of text.matchAll(valuePattern)) {
      const index = match.index ?? 0;
      const type = (text === sourceText ? sourceSpansByStart.get(index)?.type : undefined) ?? lookup(typeByValue, typeByKey, match[0])!;
      shown += text.slice(cursor, index);
      const start = shown.length;
      const identity = displayIdentity(type, match[0]);
      const group = `${type}:${digitsOf(match[0]).slice(type === 'phone' ? -3 : -4)}`;
      shown += displayValue(type, match[0], displayNumbers.get(identity)!, (suffixGroups.get(group)?.size ?? 0) > 1);
      positions.push({ type, start, end: shown.length, sourceStart: index, sourceEnd: index + match[0].length });
      cursor = index + match[0].length;
    }
    return { text: shown + text.slice(cursor), spans: positions };
  };

  return {
    size: valueByToken.size,
    spans,
    mask: (text) => maskWithOffsets(text).masked,
    maskForDisplay,
    maskWithOffsets,
    unmask,
    createStreamUnmasker() {
      let pending = '';
      return {
        push(chunk) {
          pending += chunk;
          const open = pending.lastIndexOf('[');
          const hold = open !== -1 && !pending.includes(']', open) && pending.length - open < MAX_TOKEN_LENGTH;
          const ready = hold ? pending.slice(0, open) : pending;
          pending = hold ? pending.slice(open) : '';
          return unmask(ready);
        },
        flush() {
          const rest = unmask(pending);
          pending = '';
          return rest;
        },
      };
    },
  };
}

export const PLACEHOLDER_INSTRUCTION =
  'Personal and business data in the contract has been replaced by placeholders such as [PERSON_1], [ORG_1], [ID_NUMBER_1], [PHONE_1], [CONTRACT_NO_1] or [AMOUNT_1]. Treat each placeholder as the real value it stands for: a hidden amount of money is a real amount the contract states, not a blank or missing figure. Copy placeholders exactly as written whenever you refer to them, never guess or invent the real values, and do not calculate with or compare hidden amounts unless the text itself states the result.';

export function placeholderInstruction(redactor: Redactor): string {
  return redactor.size > 0 ? `\n\n${PLACEHOLDER_INSTRUCTION}` : '';
}
