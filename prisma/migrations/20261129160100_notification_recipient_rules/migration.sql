ALTER TABLE "NotificationTypeConfiguration"
    ADD COLUMN "notifyAffectedUser" BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN "notifyActingAdmin" BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN "recipientRoles" "Role"[] NOT NULL DEFAULT ARRAY['PLATFORM_ADMIN']::"Role"[];

ALTER TABLE "Notification" ADD COLUMN "deliveryGroupId" TEXT;
CREATE UNIQUE INDEX "Notification_deliveryGroupId_recipientEmail_key"
    ON "Notification" ("deliveryGroupId", "recipientEmail");
