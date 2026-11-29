# Business App Starter Specs Overview

Last Updated: 2026-11-29

Purpose: Track the status of all planned features, their implementation progress, and next steps.

## Status Legend

| Status                | Meaning                                                                                               | Expected Artifacts                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Planned               | The feature intent is captured, but no clarification work has been recorded yet.                      | `spec.md` only                                                                      |
| Clarified             | The open scope and decision questions have been resolved.                                             | `spec.md` with `## Clarifications` section (or `clarify.md`)                        |
| Analyzed              | The feature has been researched enough to support planning.                                           | `spec.md` + `clarify.md` + `research.md`                                            |
| Tasked                | The feature has a concrete execution plan and task list, but no implementation tasks are checked yet. | `spec.md` + `clarify.md` + `research.md` + `plan.md` + `data-model.md` + `tasks.md` |
| In Progress           | Implementation has started and some tasks are checked.                                                | `tasks.md` exists and some tasks are checked                                        |
| Partially Implemented | Core work appears implemented, but tasks remain unchecked.                                            | Major stories implemented, but tasks remain unchecked                               |
| Fully Implemented     | All tasks are checked and validation/testing is recorded as complete.                                 | All tasks checked and validation/testing noted as complete                          |

## Specs Summary

| #   | Feature                                        | Status                | Depends On                                                                                   | Est. Effort | Next Step                                                |
| --- | ---------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------- |
| 010 | Auth Security Hardening                        | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 011 | API Route Refactor                             | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 012 | OpenAPI Specification & Personal Access Tokens | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 013 | Cross-Platform CLI Client                      | Fully Implemented     | Spec 012 (OpenAPI & Personal Access Tokens) â€” requires PAT auth and CLI browser login flow | Large       | Review, commit, and propagate the finished feature       |
| 014 | Shared Mailbox Notifications                   | Partially Implemented | -                                                                                            | Large       | Continue implementation and complete the remaining tasks |
| 015 | Teams Messaging Skeleton                       | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 016 | Runtime Credential Separation                  | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 017 | DeepSec Remediation                            | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 018 | OpenTofu Azure Infrastructure                  | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 019 | Logging Standardization                        | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 020 | Deploy Smoke Verification                      | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 021 | Ops Health Dashboard                           | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 022 | PostgreSQL-only database support               | Fully Implemented     | -                                                                                            | Small       | Review, commit, and propagate the finished feature       |
| 023 | Mantine UI Migration                           | Fully Implemented     | -                                                                                            | Large       | Review, commit, and propagate the finished feature       |
| 024 | Mantine UI Completion                          | Partially Implemented | Spec 023 (Mantine UI Migration)                                                              | Medium      | Continue implementation and complete the remaining tasks |

## Implementation Roadmap

### Complete

- 010 Auth Security Hardening: fully implemented
- 011 API Route Refactor: fully implemented
- 012 OpenAPI Specification & Personal Access Tokens: fully implemented
- 013 Cross-Platform CLI Client: fully implemented
- 015 Teams Messaging Skeleton: fully implemented
- 016 Runtime Credential Separation: fully implemented
- 017 DeepSec Remediation: fully implemented
- 018 OpenTofu Azure Infrastructure: fully implemented
- 019 Logging Standardization: fully implemented
- 020 Deploy Smoke Verification: fully implemented
- 021 Ops Health Dashboard: fully implemented
- 022 PostgreSQL-only database support: fully implemented
- 023 Mantine UI Migration: fully implemented

### Begin Immediately

- 014 Shared Mailbox Notifications: Continue implementation and complete the remaining tasks
- 024 Mantine UI Completion: Continue implementation and complete the remaining tasks

### Blocked / Prep Needed

- No planned features are blocked on clarify/analyze/planning work
