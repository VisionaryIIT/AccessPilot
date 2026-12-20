**Legacy reference only. Do not deploy this stack for the current release. Use [the EC2 guide](EC2.md).**

**Optional hosting plan.** Use [the current setup](../INTEGRATIONS.md) for Atlas, Gemini and Qdrant settings.

# AWS handoff · ap-south-1

**Preparation only. No stack, image push, cloud build or deployment has run.** Wait for explicit spending approval even after credits arrive. Check eligible services, expiry, taxes and remaining credits in Billing. Set budget notifications before launch. Notifications do not impose a spending cap.

## Topology

Amplify Hosting serves the Vite app at its default HTTPS domain. A regional HTTP API supplies a separate execute-api HTTPS endpoint. API Gateway overwrites the client IP header, then uses a VPC link to an internal HTTP ALB across two private subnets. Only the link security group can reach the ALB. Only the ALB can reach TCP 4000 on the private Fargate task. TLS terminates at the gateway. Private hops use HTTP. Use an ACM certificate and TLS listener plus gateway TLS configuration if private-hop encryption is required.

One Linux x86 Fargate task has 1 vCPU and 2 GiB. One NAT gateway gives Atlas a fixed outgoing IP. This is a single point of failure. Outbound task security group permissions cover HTTPS and Atlas TCP 27017. The app separately limits Chromium document and resource requests to configured public HTTPS hosts, blocks page scripts in production and runs one scan at a time. The allowlist must contain only approved, trusted sites. This is not a platform for arbitrary third-party script execution. Chromium shares the API container. Before broadening access, isolate browser workers and enforce egress independently.

The task has no AWS application role. Its execution role can pull the stack repository, write to its log group and read one specified Secrets Manager secret encrypted with the default service key. Logs expire after 14 days. The stack creates no IAM user or long-lived access keys.

## Local checks before any cloud action

In a root PowerShell terminal, run the following using Node 22 and [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) in Linux container mode. Docker Desktop requires a compatible Windows virtualization backend and may require administrator setup or restart.

```powershell
npm ci
npx.cmd playwright install chromium --only-shell
npm test
npm run qa
npm run aws:prepare
docker version
docker build --platform linux/amd64 --tag accesspilot:qa .
npm run qa:docker
```

The Docker test uses a temporary Docker network, MongoDB 8 and a disposable API container on localhost port 4411. It tests real Chromium and axe on example.com, cookies, database persistence after replacing the API container and a PDF. It needs internet access. Do not use a production database. If Chromium exits, inspect container stderr, verify matching Playwright browser binaries and measure peak memory before changing resource limits.

To repeat offline schema checks, download the [AWS CloudFormation resource spec](https://d1uauaxba7bl26.cloudfront.net/latest/gzip/CloudFormationResourceSpecification.json) locally, then run `node aws/check-stack.mjs PATH_TO_JSON`. The generator checks references and dependencies. Neither operation verifies IAM permission, quotas, network availability or regional deployment.

## Console steps after approval only

1. Use an IAM Identity Center session for the approved account. Select Mumbai. For local ECR uploads install [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html). Obtain the SSO start URL and SSO region from the organization's AWS access portal, then use `aws configure sso`, `aws sso login --profile accesspilot` and `aws sts get-caller-identity --profile accesspilot`. Use an administrator-approved deployment role. Never share access keys. CloudShell is an alternative for console users with Docker and sufficient disk.
2. In CloudFormation choose Create stack, upload **aws/stack.json**, name it accesspilot and leave ImageTag empty. This first pass already incurs charges for networking. Record Registry and AtlasAllowlistIP from Outputs. Check VPC Link support in both selected Mumbai availability zones before creating the stack. Use two supported zones if the account has a different mapping.
3. In MongoDB Atlas choose AWS Mumbai if available. Create a database user with readWrite on accesspilot only. Add the stack IP as a single /32 in Network Access. From Connect → Drivers use the SRV URI with the database name accesspilot and URL-encoded credentials. Use a standard 27017 deployment. Never open all network ranges.
4. In Secrets Manager choose Other type of secret and the default encryption key. Add MONGODB_URI, QDRANT_API_KEY, JWT_SECRET (a password manager-generated random value of at least 48 characters) and GEMINI_API_KEY from [AI Studio](https://aistudio.google.com/apikey). All three JSON keys must exist. For local rules only, use an empty string for the last key. Record the complete secret ARN only. Never place secret values in a template, image, Vite variable, ticket or chat.
5. In Amplify Hosting choose Deploy without Git. Upload a ZIP containing only a temporary static index.html with a maintenance notice to reserve the branch URL, or connect a repository branch with auto-build disabled until configured. Record the exact HTTPS branch origin without a trailing slash. No custom domain is needed. Do not upload the source archive as a static site.
6. Push the locally tested image to the stack repository. Each immutable tag must be new. Run locally after approval, replacing the registry placeholder with the complete repository URI from Outputs.

```powershell
$repo = '<Registry output>'
$registry = $repo.Split('/')[0]
$tag = 'qa-001'
aws ecr get-login-password --region ap-south-1 --profile accesspilot | docker login --username AWS --password-stdin $registry
docker tag accesspilot:qa "${repo}:${tag}"
docker push "${repo}:${tag}"
```

7. In CloudFormation update the same stack using the current template. Enter ImageTag, SecretArn, WebOrigin and ScanHosts. The latter is a comma-separated list of exact hostnames without schemes, paths or wildcards. Include example.com for the smoke test. Check Model against your Gemini account. Keep CrossSite true for AWS default domains. Review IAM changes and resources, acknowledge IAM role creation, then wait for UPDATE_COMPLETE. Read ApiEndpoint and LogGroup from Outputs. Load ApiEndpoint followed by /health and require HTTP 200 with ok true.
8. In Amplify configure Rewrites and redirects with aws/rewrites.json. For Git hosting set only VITE_API_URL to ApiEndpoint followed by /api. Use repository root and amplify.yml. For manual hosting build locally as below and upload the contents ZIP to the same branch.

```powershell
$env:VITE_API_URL = '<ApiEndpoint output>/api'
node aws/check-url.mjs
npm run build
node aws/check-bundle.mjs
Compress-Archive -Path client/dist/* -DestinationPath accesspilot-web.zip -Force
```

9. Use the same VITE_API_URL in the terminal, set `$env:DEMO_URL` to the Amplify HTTPS origin, then run `npm run demo`. This creates a disposable account and two scans. Deployed mode checks HTTPS URLs, health, actual API selection and Gemini output, failing if fallback is used. Check the PDF visually, direct dashboard/report refresh, browser console, cookie acceptance and history after a controlled task replacement. Inspect CloudWatch for failures and accidental secret exposure without exporting credentials. Confirm Atlas has the completed records and Chromium ran in ECS. Do not announce success until these pass.

## Operations

- Gateway errors before ECS receives traffic usually require inspecting VPC Link readiness, subnet support, listener routing and gateway request parameter mappings. ECS stopped reasons and CloudWatch api stream diagnose secret retrieval, image pull, startup or Chromium failures. Check ALB target health and /health before changing timeouts. Requests for scans return 202 and poll, avoiding a long synchronous gateway request.
- Cookies use Secure, HttpOnly, SameSite=None and Partitioned across AWS domains. Strict browser privacy settings may still block sessions. Test target browsers. For custom domains map app and api under the same parent in Amplify and API Gateway, validate DNS, use a regional ACM certificate for the API, update WebOrigin, set CrossSite false, change VITE_API_URL and rebuild. Keep the API gateway header mapping in place.
- Secrets rotation needs a new ECS deployment. JWT key rotation invalidates sessions. Roll back by updating ImageTag to the previous tested immutable tag. Jobs in progress may be interrupted during task replacement. Stale jobs are marked failed after ten minutes.
- For teardown after approval, preserve required reports, remove Amplify hosting, remove stack ECR images, then delete the stack and confirm NAT gateway, EIP, ALB, ECS and log resources are gone. Manage the separate secret and Atlas cluster independently. Removing the stack does not delete Atlas.
- Pricing references include [Fargate](https://aws.amazon.com/fargate/pricing/), [VPC and NAT](https://aws.amazon.com/vpc/pricing/), [ALB](https://aws.amazon.com/elasticloadbalancing/pricing/), [API Gateway](https://aws.amazon.com/api-gateway/pricing/) and [Amplify](https://aws.amazon.com/amplify/pricing/). Recalculate in the [AWS calculator](https://calculator.aws/) with expected traffic and backup costs before approval.
