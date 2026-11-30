import { asyncHandler } from '../utils/asyncHandler';
import { paginated } from '../utils/ApiResponse';
import { auditListSchema } from '../validations/adminOperations.validation';
import { listOrganizationActivity } from '../services/audit/activity.service';

const vietnamDayStart = (day: string) => new Date(`${day}T00:00:00+07:00`);
const nextDay = (date: Date) => new Date(date.getTime() + 24 * 60 * 60 * 1000);

/** The activity log of an organization, for its Owner. */
export const listOrganizationActivityHandler = asyncHandler(async (req, res) => {
  const { page, limit, from, to, ...filters } = auditListSchema.parse(req.query);
  const { items, total } = await listOrganizationActivity(req.user!.sub, req.params.id, page, limit, {
    ...filters,
    from: from ? vietnamDayStart(from) : undefined,
    to: to ? nextDay(vietnamDayStart(to)) : undefined,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  paginated(res, items, { page, limit, total });
});
