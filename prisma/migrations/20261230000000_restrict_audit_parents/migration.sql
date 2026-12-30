-- Keep nullable links, but never change historical attribution through a parent.
ALTER TABLE "AuditEntry"
  DROP CONSTRAINT "AuditEntry_actorId_fkey",
  DROP CONSTRAINT "AuditEntry_scopeId_fkey",
  ADD CONSTRAINT "AuditEntry_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "AuditEntry_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "Scope"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
