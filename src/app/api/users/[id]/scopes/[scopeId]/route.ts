import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireApiUserWithRoles } from "@/lib/route-auth";
import { parseJsonBody } from "@/lib/validation";
import { setNotificationScopeAssignment } from "@/services/notifications/service";
import { Role } from "../../../../../../../generated/prisma/enums";

const assignmentBody = z.object({ assigned: z.boolean() }).strict();

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; scopeId: string }> },
) {
  const auth = await requireApiUserWithRoles([Role.PLATFORM_ADMIN], request);
  if ("error" in auth) return auth.error;
  const parsed = await parseJsonBody(
    request,
    assignmentBody,
    "Invalid scope assignment",
  );
  if ("error" in parsed) return parsed.error;
  const { id, scopeId } = await params;
  const result = await setNotificationScopeAssignment({
    actorId: auth.user.id,
    userId: id,
    scopeId,
    assigned: parsed.data.assigned,
  });
  if (!result) return jsonError("User or scope not found", 404);
  return Response.json(result);
}
