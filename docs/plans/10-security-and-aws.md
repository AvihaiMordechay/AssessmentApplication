# Phase 11 — AWS infrastructure, security, and deployment

The file is numbered 10 because that is the planning-set name. The phase is the production infrastructure phase. Application security controls that cannot wait for production are listed in section 4 and are implemented in earlier phases.

## 1. Objective and scope

Put the working application on AWS in the shape the specification requires, with private data stores, managed secrets, logs, backups, and a repeatable deploy.

This phase includes:

- Cognito production pool
- private S3 bucket for clinical files and a separate bucket for the frontend
- CloudFront in front of the frontend
- App Runner for the NestJS container
- RDS PostgreSQL in private subnets
- Secrets Manager
- CloudWatch logs and a small set of alarms
- IAM, HTTPS, backups, and a restore drill
- CI that runs tests and deploys

This phase excludes new clinical features. It also excludes a multi-region design.

## 2. Specification requirements

- Spec §9.1 reasonable screen changes. Long work shows progress. No numeric latency SLO is given.
- Spec §9.2 reliable saves, clear errors, backups and recovery.
- Spec §9.3 authorized users only, HTTPS, no plaintext passwords, secrets out of source and away from users.
- Spec §9.4 pseudonymous cases and minimal AI payloads.
- Spec §11.3: S3 + CloudFront, App Runner, private RDS, private file bucket, Cognito, Secrets Manager, CloudWatch.
- Spec §3.2.7 backup copies of deleted patients are an open policy.
- Master plan sections 5 and 12.

## 3. Prerequisites and dependencies

- Phases 1 through 9 implemented and passing their tests in CI.
- The UI pass can happen before or after the first staging deploy. Production deploy waits for the release checklist in [11-testing-and-release.md](11-testing-and-release.md).
- A clinic-owned AWS account and a domain name. Those are external prerequisites, not code.

Earlier phases already implemented the controls in section 4. This phase turns them on in AWS. Do not move secret handling or auth to this phase.

## 4. Architecture and design decisions

### Controls that belong to earlier phases

| Control | Phase |
| --- | --- |
| Secrets only in env files, none in git, none in the client bundle | 1 and 3 |
| Session cookie, no tokens in the browser, CSRF header | 3 |
| Cognito self-registration off, generic login errors | 3 |
| Private file access through the API, magic-byte and size checks | 5 |
| Edit locks and delete confirmation | 4 |
| Claude key and context allow-lists | 8 |
| HTML sanitizing and PDF watermark | 5 and 9 |
| Log redaction rules | Every phase, enforced again here |

### Production shape

**Decision.** Two environments: `staging` and `production`. Staging uses smaller instances and a separate Cognito pool, bucket, and database. It must not share a bucket with production.

**Decision.** VPC with private subnets for RDS and for the App Runner VPC connector. RDS has no public address. The file bucket has Block Public Access on. CloudFront origin access control reads the frontend bucket. The file bucket has no CloudFront distribution.

**Decision.** App Runner reaches RDS through the VPC connector and reaches S3, Textract, Secrets Manager, Cognito, and Anthropic over HTTPS egress. Anthropic is an external API. The egress path is required. Do not pretend the AI call stays inside AWS.

**Decision.** Secrets Manager holds `DATABASE_URL`, `ANTHROPIC_API_KEY`, `SESSION_ENCRYPTION_KEY`, and, if used, `COGNITO_CLIENT_SECRET`. The task role can read only that secret. Non-secrets (`COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `ANTHROPIC_MODEL`, bucket name, `CLIENT_ORIGIN`) are plain environment variables on the service.

**Decision.** The database user used by the app is not the RDS master user. Migrations run as a migration user from CI, not from the running task on every boot. The app user has `SELECT`, `INSERT`, `UPDATE`, `DELETE` on the application tables and no permission to drop them. Recommendation: run migrations as a pipeline step before the App Runner deployment shifts traffic.

**Decision.** RDS automated backups retained for 7 days in staging and 30 days in production. Point-in-time recovery on. This is a recommendation, because spec §3.2.7 left retention open. Do not treat 30 days as a clinical-records law. Confirm with the clinic before production.

**Decision.** Deletion of a live patient does not wipe backups. Document that a restore can bring a deleted case back until the backup expires. If the clinic requires faster expiry of deleted clinical data, that is the open policy and it may force a different backup design. Do not implement a custom backup scrubber in this phase.

**Decision.** CloudWatch log group retention is 30 days. Application logs stay on the redaction rules. Add metric filters or alarms for 5xx rate, RDS CPU, RDS free storage, and App Runner unhealthy instances. No alarm on clinical content.

**Decision.** HTTPS only. CloudFront redirects HTTP to HTTPS. App Runner HTTPS is the API origin. CORS allows only the CloudFront hostname. Cookie domain is the parent of the site and the API host.

**Recommendation.** Infrastructure as code with AWS CDK in `Infra/`, TypeScript, so it matches the rest of the repo. Terraform is acceptable if the team already uses it. Pick one before writing modules. Default: CDK.

**Recommendation.** CI is GitHub Actions if the git host is GitHub. The repository remote was not inspected as a product decision. Use the host the project actually uses. The pipeline steps are the same: install, lint, typecheck, test, build the container, push to ECR, run migrations, update App Runner.

**Recommendation.** App Runner instance size starts at 1 vCPU and 2 GB because Chromium needs it. If PDF export is moved to a separate worker later, the web service can shrink. Do not run two copies of an in-memory rate limiter and expect them to agree. Replace the phase 3 in-memory login limiter with a small DynamoDB or Redis counter, or accept per-instance limits and document that. Default for production: a DynamoDB table with a short TTL for login attempts, in this phase.

## 5. Implementation tasks

1. Choose the IaC tool and add `Infra/` with staging and production stacks. No clinical resources in the stack names beyond the product name.
2. Network: VPC, private subnets, VPC connector.
3. RDS PostgreSQL 16, private, encrypted, backups as above, deletion protection on in production.
4. File bucket, block public access, SSE-S3, lifecycle rule to delete incomplete multipart uploads. Frontend bucket, private, CloudFront with OAC.
5. Cognito pools, self-registration off, recovery on, password policy from phase 3.
6. Secrets and IAM roles. App role cannot read the migration secret if they differ. Migration role is used only by CI.
7. App Runner service from an ECR image, health check `GET /api/v1/health`, environment from section 4.
8. CloudWatch alarms to an email the clinic chooses.
9. Pipeline: test, image build, migrate, deploy staging on the main branch. Production deploy is a manual approval step.
10. Write `docs/operations/backup-restore.md`: how to restore RDS to a new instance, how to point a staging app at it, and the fact that S3 is not covered by the RDS snapshot. S3 versioning is on for the file bucket so an accidental delete can be recovered within the version lifetime. Recommendation: versioning with noncurrent versions expired after 30 days. Same open policy as database backups.
11. Perform one restore drill in staging and record the time and the result in that operations note. Do not paste connection strings into the note.
12. Review the IAM policies for wildcards. Bucket ARNs and the secret ARN should be explicit.

## 6. Expected files and modules

```text
Infra/bin/app.ts
Infra/lib/network-stack.ts
Infra/lib/data-stack.ts
Infra/lib/service-stack.ts
Infra/lib/frontend-stack.ts
Dockerfile
.github/workflows/ci.yml
docs/operations/backup-restore.md
docs/operations/environments.md
```

The Dockerfile builds `Server/` and the Chromium dependencies. The client build is uploaded to the frontend bucket by the pipeline, not served by NestJS.

Adjust the workflow path if the git host is not GitHub. Say which host was used in `environments.md`.

## 7. API contracts

No new clinical routes. Operational endpoints already exist:

- `GET /api/v1/health` remains public and is the App Runner health check. It still returns no secrets and no version banner beyond `status` and `database`.
- All other routes stay on HTTPS behind the session.

Add `GET /api/v1/health/ready` only if App Runner needs a separate liveness and readiness split. Default: one health route is enough. Readiness includes the database `SELECT 1`. It does not call Claude or Textract.

## 8. Data model

No new clinical tables. DynamoDB login-throttle keys are operational: partition key is a hash of the IP, TTL 15 minutes. Do not store the raw IP longer than the TTL. Hashing with a salt from Secrets Manager is enough.

S3 versioning is a bucket setting, not a Prisma model.

## 9. UI behavior

None, except the production site is the same Hebrew UI on the CloudFront URL. After deploy, log in through the production Cognito pool on staging first and open one synthetic case. Do not upload a real patient file during the drill.

## 10. Security and privacy

- Public access is limited to CloudFront and the App Runner HTTPS endpoint.
- RDS security group allows the App Runner connector only.
- File bucket policy allows the app role only.
- Textract permissions match phase 5, scoped to the file bucket.
- Secrets are not in the task definition as literals. The console should show references.
- A dependency audit (`npm audit`) runs in CI. Critical advisories fail the pipeline or get a written exception in the release checklist.
- Account root is not used for deploys. A deploy role with the minimum it needs is.
- Staging data is synthetic. Do not copy a production snapshot into a developer laptop. The restore drill stays in the staging account.
- Logging: enable RDS slow query logs if they can be turned on without logging statement parameters that contain clinical text. If parameter logging cannot be disabled, leave statement logging off. Application logs remain the place for request ids.
- Deleted-patient retention is documented as "remains in backups until the retention window ends," and the window is the open clinical decision.

## 11. Testing strategy

- `cdk synth` or the Terraform plan equivalent runs in CI.
- A staging deploy of a build that passed unit and integration tests.
- Health check goes green.
- Login with a staging user, create a synthetic case, upload a synthetic PDF, delete the case, and confirm the live row is gone.
- Restore drill: restore RDS to a new staging instance, run the app against it, read the synthetic case that existed before the delete if it was inside the backup, then destroy the restored instance.
- S3: delete a test object and recover it from the version, or document that versioning recovery was tested once.
- Confirm the file bucket website endpoint does not serve the object.
- Confirm the client bundle search from phase 7c still shows no API key and no norm tables.
- IAM access analyzer or a manual review of the policies, recorded in `environments.md`.

Security tests of authorization belong to the feature phases and to [11-testing-and-release.md](11-testing-and-release.md). This phase checks the infrastructure around them.

## 12. Definition of done

- Staging is deployed from the pipeline and serves the Hebrew app over HTTPS.
- Production stack exists and is not deployed until the release checklist says so, or it is deployed only after that checklist. The stack can be synthesized before the clinic is ready.
- RDS is private and encrypted. The file bucket is private. The frontend is available only through CloudFront.
- Secrets used by the running task resolve from Secrets Manager.
- Backups are on, and one staging restore was completed and written up.
- Alarms exist for 5xx, unhealthy service, and low database storage.
- The backup limitation for deleted patients is written in the operations note, not only in this plan.
- No clinical feature was added.

## 13. Risks and open decisions

- Backup retention of 7 and 30 days is a recommendation waiting on the clinic. Change the stack numbers when they decide. Do not launch production on an unreviewed number if they have a legal obligation that differs.
- S3 versioning plus RDS backups means delete is not immediate destruction. Say that to the clinic in the operations note.
- App Runner cold starts and Chromium memory can make the first PDF slow. Measure once on staging and raise the task size if export fails.
- The in-memory rate limiter is replaced here because more than one instance will run.
- A region outage is accepted. Multi-region is out of scope.
- Textract and Anthropic process clinical text outside the database. Both are required by the architecture. The clinic should know Anthropic receives the allow-listed context. Put that sentence in `environments.md`.
