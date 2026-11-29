import { requireApiUserWithRoles } from "@/lib/route-auth";
import {
  listNotificationLog,
  listNotificationLogPage,
  parseNotificationEventType,
  parseNotificationPage,
  parseNotificationStatus,
} from "@/services/notifications/admin";
import { Role } from "../../../../generated/prisma/enums";

export async function GET(request: Request) {
  const auth = await requireApiUserWithRoles([Role.PLATFORM_ADMIN], request);
  if ("error" in auth) {
    return auth.error;
  }

  const url = new URL(request.url);
  const parsedEventType = parseNotificationEventType(
    url.searchParams.get("eventType"),
  );
  if ("error" in parsedEventType) {
    return parsedEventType.error;
  }

  const parsedStatus = parseNotificationStatus(url.searchParams.get("status"));
  if ("error" in parsedStatus) {
    return parsedStatus.error;
  }

  const parsedPage = parseNotificationPage(url.searchParams.getAll("page"));
  if ("error" in parsedPage) return parsedPage.error;

  const filters = {
    eventType: parsedEventType.eventType,
    status: parsedStatus.status,
  };
  if (parsedPage.page !== null) {
    return Response.json(
      await listNotificationLogPage(parsedPage.page, filters),
    );
  }
  return Response.json({ notifications: await listNotificationLog(filters) });
}
