# AccessPilot · AWS Console deployment

**Hold for explicit spending approval.** This guide creates billable infrastructure. No service has been launched by preparing it. Use Mumbai (ap-south-1). The older stack.json, template.mjs and aws:prepare command describe a different, more expensive architecture. Do not launch them for this deployment.

## Free Tier only

1. Open Billing and Cost Management → Free Tier. Check the account plan, expiration, remaining allowances and existing usage. An empty usage list does not establish eligibility.
2. In Mumbai, open EC2 and Amplify without launching anything. If either redirects to account setup, stop. Do not upgrade the plan.
3. Verify independent coverage for compute hours, CPU credits, storage, public IPv4, traffic, builds and hosting. Check the [EC2 Free Tier terms](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) and [Amplify plan limits](https://aws.amazon.com/amplify/pricing/). A credit-funded discount does not satisfy a zero-spend, zero-credit requirement.
4. If coverage is uncertain or overages could be billed, keep the demo local. With the local environment configured, run `npm start` and `npm run dev` in separate terminals. Skip the paid walkthrough below, including IP allocation and budget creation. Budget alerts cannot cap spend.

## 1. Paid scenario only — check costs before launch

In Billing and Cost Management → Credits, confirm the account, available and remaining amounts, expiration and Applicable products for every credit. The last check showed zero active credits. Verify eligibility separately for EC2, EBS, public IPv4 and Amplify. Treat all rates as out-of-pocket until confirmed. Atlas, Qdrant Cloud and Gemini bill outside AWS. Rotate any credentials previously shared in chat before going public.

Planning estimate at 730 hours/month, excluding tax, excess CPU, data transfer, snapshots, provider bills and traffic spikes:

| Item | Assumption | USD/month |
|---|---|---:|
| Linux on-demand t3.small | 2 vCPU, 2 GiB, about $0.0224/hour | 16.35 |
| Encrypted gp3 | 20 GiB at about $0.0912 per GB-month, baseline IOPS | 1.82 |
| One Elastic IP | $0.005/hour including idle allocation | 3.65 |
| Amplify static hosting | Small builds and low traffic, planning allowance | 1–3 |
| Estimated total | Round up for a planning margin | 23–25 |

Recheck [Mumbai compute rates](https://cloud-credits.org/prices/ec2/t3-small/ap-south-1), [EBS](https://aws.amazon.com/ebs/pricing/), [IPv4](https://aws.amazon.com/vpc/pricing/) and [Amplify](https://aws.amazon.com/amplify/pricing/) using the [AWS calculator](https://calculator.aws/) before approval. The single VM avoids a NAT gateway and load balancer. This is a demo-scale deployment with no high availability.

In Billing → Budgets, check for existing alerts. After approval create a custom monthly cost budget at $75, excluding credits and refunds so gross usage stays visible. Add actual alerts at $25, $50 and $75 and forecast alerts at $50 and $75 using absolute USD thresholds. Choose an authorized email and verify receipt. See budget-plan.json for values. Budget data can lag and alerts cannot stop spending. Keep the separate $25 reserve only if the $100 is confirmed. Track cumulative usage across monthly resets.

## 2. Launch EC2 after approval

1. Open EC2 → Instances → Launch instances. Name it accesspilot-api. Choose Amazon Linux 2023, 64-bit x86, on-demand t3.small. Choose Standard CPU credits to avoid surplus-credit charges. Keep detailed monitoring off. Require IMDSv2, hop limit 1, and attach no instance role. The API does not need AWS keys.
2. Choose Create key pair → ED25519 → PEM for OpenSSH. Store the private file outside this repository and restrict it to your account. Never put credentials in instance user data.
3. Use a public subnet with a route to an internet gateway. Disable automatic public IPv4 assignment if you will associate an Elastic IP immediately. Add security group inbound TCP 22 only from your current public IP /32, TCP 80 for certificate validation, TCP 443 for HTTPS. Do not open 4000, 5173 or database ports. No public IPv6 is needed. Outbound must support DNS, OS updates, Docker, HTTPS, the Qdrant REST endpoint and Atlas connections. Keep the database off this host.
4. Choose a 20 GiB encrypted gp3 root disk, delete on termination. Review the estimated charges, then launch. Under Network & Security → Elastic IPs allocate one address and associate it with the instance. Save this IPv4. In Atlas → Network Access allow that address only as a /32. Check your Atlas user has readWrite on accesspilot. Update any Qdrant IP restrictions with the same address.
5. Open the EC2 Connect → SSH client tab for the host address. From the key's directory run `ssh -i accesspilot.pem ec2-user@PUBLIC_IP`. Check the host fingerprint through a trusted channel. The remaining shell commands run on EC2 unless stated otherwise.

## 3. Install Docker and prepare the release

```bash
sudo dnf upgrade -y
sudo dnf install -y docker nginx git
sudo systemctl enable --now docker nginx
git clone --branch main https://github.com/VisionaryIIT/AccessPilot.git
cd AccessPilot
git log -1 --oneline
TAG=$(git rev-parse --short HEAD)
sudo docker build --platform linux/amd64 -t "accesspilot:$TAG" .
```

Match the commit with GitHub before deploying. The image installs the locked Node packages, Playwright Chromium and Linux libraries, runs as node under tini, and probes /health. If building exhausts host memory or storage, build the same linux/amd64 image locally and transfer it using docker save, scp and docker load. Avoid sizing the production instance for compilation alone.

## 4. HTTPS without purchasing a domain

Use a stable public Elastic IP and a [Let's Encrypt short-lived IP certificate](https://letsencrypt.org/2026/03/11/shorter-certs-certbot). The certificate has no purchase fee. It is valid for about six days, so automated renewal and monitoring are essential. In the same SSH session replace PUBLIC_IP below with the numeric address.

```bash
IP=PUBLIC_IP
sudo mkdir -p /var/lib/accesspilot-acme/.well-known/acme-challenge /etc/letsencrypt
echo "server { listen 80; server_name $IP; location ^~ /.well-known/acme-challenge/ { root /var/lib/accesspilot-acme; } location / { return 404; } }" | sudo tee /etc/nginx/conf.d/accesspilot.conf
sudo nginx -t && sudo systemctl reload nginx
sudo docker pull certbot/certbot
sudo docker run --rm certbot/certbot --version
```

Confirm Certbot 5.4 or newer. Test that a harmless probe file placed in the challenge directory can be fetched from the public HTTP URL, then remove the probe. Use a dry run before requesting the trusted certificate. Review the CA terms yourself when prompted and supply an email you monitor.

```bash
cert() {
  sudo docker run --rm -it -v /etc/letsencrypt:/etc/letsencrypt -v /var/lib/accesspilot-acme:/webroot certbot/certbot certonly --webroot --webroot-path /webroot --cert-name accesspilot --preferred-profile shortlived --ip-address "$IP" "$@"
}
cert --dry-run
cert
sed "s/API_ADDRESS/$IP/g" aws/accesspilot.conf | sudo tee /etc/nginx/conf.d/accesspilot.conf
sudo nginx -t && sudo systemctl reload nginx
sudo install -m 644 aws/accesspilot-renew.service aws/accesspilot-renew.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now accesspilot-renew.timer
sudo systemctl start accesspilot-renew.service
sudo systemctl list-timers accesspilot-renew.timer
```

Verify the service log with `sudo journalctl -u accesspilot-renew.service -n 30`. Check the certificate in a browser and monitor expiry daily. A stopped instance cannot renew. Never bypass certificate warnings. Nginx may show 502 until the API starts. If SELinux is enforcing and the log confirms proxy access is denied, apply an approved policy for Nginx outbound loopback connections rather than disabling SELinux.

Alternative: use an existing subdomain pointing to the IP or register a domain after approval. Registration is generally an annual charge that varies by registrar and TLD. DNS hosting can add fees. Use the DNS name in the Nginx template and Certbot -d instead of the IP flags. No domain purchase is needed for the initial path.

## 5. Connect Amplify Hosting

In AWS Amplify → Create new app → GitHub, authorize only VisionaryIIT/AccessPilot and select main. Use the repository root. Keep automatic deployment enabled. Use the checked-in amplify.yml with Node 22, npm ci, npm run build and client/dist as the artifact directory. In environment variables add only VITE_API_URL set to https://PUBLIC_IP/api using the real IP without a final slash. Build checks reject HTTP and scan for backend config markers. Review pricing before Save and deploy.

Under Hosting → Rewrites and redirects use aws/rewrites.json with 200 rewrites for /account, /login, /dashboard and /audit/<*>. Keep assets intact. Copy the exact published HTTPS origin (for example the main branch amplifyapp.com origin) without a trailing slash. The frontend has managed TLS. The API still needs its own certificate.

## 6. Configure and run the backend

Use `sudo install -d -m 700 /etc/accesspilot` followed by `sudoedit /etc/accesspilot/api.env` and `sudo chmod 600 /etc/accesspilot/api.env`. Keep this file outside Git. Use plain KEY=value lines without quotes. Never place secret values on the command line or in Amplify. The placeholders below must be replaced.

```dotenv
NODE_ENV=production
PORT=4000
TRUST_PROXY=true
API_GATEWAY=false
CROSS_SITE_COOKIE=true
ORIGIN=https://YOUR-BRANCH.amplifyapp.com
SCAN_HOSTS=example.com,www.w3.org
MONGODB_URI=ATLAS_DRIVER_URI_WITH_DATABASE
JWT_SECRET=INDEPENDENT_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
GEMINI_API_KEY=SERVER_ONLY
GEMINI_MODEL=gemini-3.5-flash-lite
QDRANT_URL=https://CLUSTER_HOST:6333
QDRANT_API_KEY=READ_ONLY_DATABASE_KEY
QDRANT_COLLECTION=accesspilot_knowledge
QDRANT_VECTOR_SIZE=1536
QDRANT_DISTANCE=Cosine
```

The existing collection is seeded. Ingestion uses a separate write-capable key and is not a startup step. Leave NODE_DNS_SERVERS unset with working VPC DNS. Restrict access to the Docker socket. Docker administrators can see runtime environment values. TRUST_PROXY trusts exactly one header-replacing proxy. Never bind the container port to a public host address.

```bash
TAG=$(git rev-parse --short HEAD)
sudo docker run -d --name accesspilot --restart unless-stopped --stop-timeout 120 \
  --memory=1250m --cpus=1 --shm-size=256m --pids-limit 256 \
  --log-driver json-file --log-opt max-size=10m --log-opt max-file=3 \
  --env-file /etc/accesspilot/api.env -p 127.0.0.1:4000:4000 "accesspilot:$TAG"
sudo docker ps
sudo docker logs --tail 30 accesspilot
curl -fsS http://127.0.0.1:4000/health
curl -fsS "https://$IP/health"
```

Check the public health URL from a separate machine too. Expect HTTP 200 and ok true. A 503 indicates MongoDB is unavailable. On 502 inspect container status, local health and Nginx error logs. On 403 check the exact ORIGIN. On failed sessions check credentialed CORS and cookie acceptance. Production permits one concurrent audit, exact approved HTTPS hosts and static content only. Use trusted sites. Dynamic content and third-party CSS can be absent. The browser shares the API container. Do not open unrestricted scanning without isolation.

## 7. Production acceptance and maintenance

From your development machine with the real addresses in PowerShell:

```powershell
$env:DEMO_URL = 'https://YOUR-BRANCH.amplifyapp.com'
$env:VITE_API_URL = 'https://PUBLIC_IP/api'
node aws/ui-check.mjs
npm.cmd run demo
```

The browser test creates a test user and two scans. Verify HTTPS certificates without exceptions, API origin and preflight, direct report refresh, sign-up, login, logout, guest isolation, and a PDF download. Confirm Qdrant + Gemini appears with real fixes. Check the copied code, rescan comparison and the same scan IDs in Atlas. During a quiet window restart the API and verify saved history. Check the built assets and logs for secrets without printing keys. Test keyboard navigation and screen-reader output. Monitor docker stats, EBS space and EC2 CPUCreditBalance. This is one host with no failover.

For backend releases run git pull --ff-only, build a new commit-tagged image, note the existing image tag, wait for scans to finish, then stop and remove only the accesspilot container and repeat the run command. Reuse the previous tag for rollback. Frontend pushes rebuild automatically. Backend updates are manual.

To pause, stop EC2. EBS and the allocated IPv4 continue billing. To end costs, delete the Amplify app, terminate the instance, check for retained volumes/snapshots and disassociate and release the Elastic IP. Remove its Atlas and Qdrant allowlist entries and revoke dedicated credentials. Clean up unused key pairs, security groups and budget alerts. External services remain separate. Do not delete shared data.
