ALTER TABLE "NotificationEvent" ADD COLUMN "scopeIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "NotificationEvent_scopeIds_idx" ON "NotificationEvent" USING GIN ("scopeIds");

CREATE TABLE "NotificationAttempt" (
    "notificationId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "eventType" "NotificationEventType" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "outcome" TEXT NOT NULL CHECK ("outcome" IN ('STARTED', 'ACCEPTED', 'RETRYING', 'FAILED', 'INTERRUPTED')),
    CONSTRAINT "NotificationAttempt_pkey" PRIMARY KEY ("notificationId", "attemptNumber"),
    CONSTRAINT "NotificationAttempt_notificationId_fkey" FOREIGN KEY ("notificationId")
        REFERENCES "Notification"(id) ON DELETE CASCADE ON UPDATE CASCADE
);
